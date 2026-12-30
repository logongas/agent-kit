---
description: Cómo se lanza OpenCode (opencode.py y opencode_runner.py) - la VM con sbx create opencode, opencode serve en primer plano en un sbx exec largo con OPENCODE_CONFIG_CONTENT y una contraseña generada, cada petición de la API como un sbx exec curl (Api, curl_argv y sus límites), el flujo de eventos SSE con reconexión, el arranque paso a paso, cómo se decide que la sesión ha acabado (con subagentes y el título), la parada y el límite del host con interrupt, el servidor que sigue vivo hasta shutdown() y qué de esto comparte run --terminal.
---

# OpenCode: cómo se lanza y se vigila

Con `--agent opencode` el agente es OpenCode. No se lanza por stdin y stdout como Claude, sino que se levanta su servidor
dentro de la VM (`opencode serve`) y el host le habla por su API HTTP. El porqué, en
[ADR-12](../ADR.md#adr-12--opencode-se-lanza-con-opencode-serve-y-se-le-habla-por-su-api-http); lo medido de la API (rutas,
formas JSON, eventos), en [comportamiento](../comportamiento.md#opencode).

Todo lo demás de una ejecución es igual que con Claude ([`Execution`](execution.md)): la VM, el registro,
`status.json`, `progress.log`, las paradas y `result.json`. Lo que cambia está en:

- `/agent-sandbox/lib/agent_sandbox/opencode.py`: el cliente de la API (`Api`), las órdenes que se lanzan (`build_serve_argv`,
  `curl_argv`, `sse_argv`), los cuerpos de las peticiones, cómo se leen las respuestas y el `ProgressFormatter`. **No lanza
  procesos propios**.
- `/agent-sandbox/lib/agent_sandbox/opencode_runner.py`: `OpenCodeRunner`, el vigilante. Es un `Runner` ([claude](claude.md))
  con otro agente: mismas paradas (`request_stop`), mismo límite del host, misma terminal, mismo `progress.log` y mismo
  `RunOutcome`.
- La recogida del gasto y el resultado, en [opencode-resultado](opencode-resultado.md); las preguntas, en
  [opencode-preguntas](opencode-preguntas.md).

Con `--terminal` no hay `OpenCodeRunner`: el TUI de OpenCode se conecta al mismo servidor
([terminal](terminal.md#opencode)). Comparte con él `build_serve_argv`, `Api` y, de `opencode_runner.py`, `read_server_output`
y `wait_server`; no escucha los eventos ni manda el prompt por la API, y el servidor va sin `timeout`.

## La VM

Se crea igual que con Claude, pero con `sbx create … opencode …` ([vm](vm.md)): mismos montajes, red y comprobaciones. Con
`--agent opencode`, `--model` tiene que ser `proveedor/modelo` (`prepare.py` lo comprueba y, si no, es un error de uso, 2).

## El servidor

`opencode.build_serve_argv(password, timeout_s)` da lo que se lanza con `sbx exec -w <proyecto> <n>`:

```
env -u GH_TOKEN AGENT_KIT_SITIO=sandbox OPENCODE_CONFIG_CONTENT={"permission":{"*":"allow"}}
    OPENCODE_SERVER_PASSWORD=<pw> [timeout <s>] opencode serve --hostname 127.0.0.1 --port 4096
```

- **En primer plano, dentro de un `sbx exec` que dura toda la ejecución.** sbx para la VM 30 s después de que se desconecte
  la última sesión `exec` ([comportamiento](../comportamiento.md#la-vm-se-para-sola)), así que un `nohup … &` moriría con
  ella. Ese `exec` lo guarda `Runner.proc`. De su salida (stdout y stderr juntas) se guardan
  en memoria las últimas líneas, que se citan en los errores, sin la contraseña (también se quita de lo que el servidor
  imprima como `server password …`). No se guarda en ningún fichero.
- **`AGENT_KIT_SITIO` va en el servidor**, no en el TUI de `--terminal`: es el servidor quien ejecuta las herramientas.
- **`OPENCODE_CONFIG_CONTENT` con todos los permisos en `allow`.** El kit de sbx solo lo pone en `sbx run`, no en `sbx exec`:
  sin él, un `read` de un `.env` deja la sesión colgada pidiendo un permiso que nadie da. La sesión se crea además con
  `permissions` en `allow` (`opencode.session_body`): las dos vías funcionan y se usan las dos.
- **La contraseña** (`OPENCODE_SERVER_PASSWORD`, usuario `opencode`) la genera `OpenCodeRunner` con
  `secrets.token_urlsafe(24)` en cada ejecución. **No se guarda en ningún fichero ni sale en el progreso** (`Api.scrub` la
  sustituye por `***` en los mensajes de error). Sí va en la línea de órdenes de cada `sbx exec curl`, así que se ve en el
  `ps` del host mientras dura la petición: es la de un servidor de una VM desechable.
- **`timeout` dentro de la VM**: `--timeout` más un colchón de 15 minutos (`SERVER_MARGIN_S`), o nada sin `--timeout`. El
  límite de verdad lo vigila el host (más abajo): si el servidor muriera por su `timeout`, se perdería la API y no se podría
  recoger la conversación, así que el del servidor solo evita uno eterno si el host muere.

## Cómo se habla con él

Cada petición es un `sbx exec <n> curl …` (`Api.request`, sin publicar puertos): `curl -sS --noproxy '*' -u opencode:<pw>
--max-time N -X <método> -w "\n%{http_code}" [-H content-type: application/json --data-binary @-] http://127.0.0.1:4096<ruta>`,
con el cuerpo JSON por stdin. La salida es el cuerpo, un salto de línea y el código HTTP, que `Api` separa. Una petición cuesta
unos 0,45 s.

- Límite: 60 s (`REQUEST_TIMEOUT_S`) y 120 s (`EXPORT_TIMEOUT_S`) para el export, los mensajes y la lista de sesiones, que
  pueden pesar megas. El `sbx exec` del host espera 30 s más que el `--max-time` de `curl`.
- **Un código HTTP de error no lanza**: `Api` devuelve la `Response` y quien llama mira `ok` y `status` (por ejemplo, un 409
  al contestar un form no es un fallo). `Api.expect` convierte un error HTTP en `OpenCodeError` con el `_tag` y el mensaje de
  OpenCode.
- Lo que sí lanza `OpenCodeError`: sbx falla, `curl` sale con un código distinto de 0 o la respuesta no trae código HTTP.
  `ConnectionRefused` (curl 6 o 7) es «el servidor todavía no escucha». `OpenCodeError` es una `SbxError`, así que acaba en
  `infra_error` (5).

## Los eventos

Otro `sbx exec` largo con `timeout 3600 curl -N` a `GET /api/event` (`sse_argv`; el `timeout` va dentro porque matar el `sbx
exec` del host no mata el `curl`). Un hilo (`_read_events`) lee las líneas y las pasa por la cola del bucle. Si la conexión se
corta, **vuelve a conectar** (esperando 1 s, que se duplica hasta 10 s): el SSE no reenvía lo perdido, y lo que importa para
el resultado se relee con la API.

El `opencode.ProgressFormatter` convierte cada evento (la parte de `data:` de cada línea) en líneas de progreso con el mismo formato que Claude
([contrato](../contrato.md#progresslog-y-la-terminal)): `session.tool.called` da `Herramienta: argumento principal` (`shell:
<command>`, `write: <path>`), `session.text.ended`, el texto del agente, y `session.execution.failed` y
`session.retry.scheduled`, `! Error del agente: …` y `! Reintentando…`. El origen es `main`, o `<agente> <4 últimos
caracteres del id>` en una sesión hija (un subagente): los ids de sesión de OpenCode empiezan todos por `ses_`, así que se
toman los últimos. Una línea que no es un evento (un `: heartbeat`) se ignora, y un evento que falla al tratarse no rompe la ejecución (se anota
en el progreso). Los demás eventos (pasos, deltas, uso) no dan línea.

## El arranque

`OpenCodeRunner.run()` lanza el servidor y `_start()` hace, en este orden:

1. Espera a que `GET /api/info` responda 200 con la contraseña (reintenta cada 0,3 s, hasta 60 s). Un 401 es un error («no
   acepta la contraseña») y, si no responde, el error cita las últimas líneas de la salida del servidor. De ahí sale la
   versión de OpenCode.
2. Conecta los eventos y espera hasta 5 s al `server.connected`: va **antes** de crear la sesión para no perder los primeros.
3. Prueba la API de preguntas ([opencode-preguntas](opencode-preguntas.md#si-la-api-de-forms-no-existe)).
4. Dice `OpenCode <versión>, modelo <modelo>` (o «el de OpenCode» sin `--model`).
5. `POST /api/session` con la carpeta del proyecto, los permisos y, si hay `--model`, el modelo partido en `providerID` e `id`
   por el **primer** `/` (`openrouter/openai/gpt-6` es `openrouter` y `openai/gpt-6`). Sin `--model`, lo elige OpenCode, y con 2.6.4 puede elegir uno de
   OpenRouter para el que la VM no tiene clave (401, [lo medido](../comportamiento.md#el-tui-de-opencode-en-la-vm)).
6. `POST /api/session/<id>/prompt`.

Si mientras espera al servidor o a los eventos se pide parar o vence el límite del host, se sale con ese motivo sin seguir.

## Cómo se sabe que ha acabado

Un hilo (`_poll_session`) lee `GET /api/session/<id>` cada 0,5 s. **Que la sesión principal esté inactiva y con `outcome` no
basta**: con subagentes el principal pasa a inactivo varias veces mientras sus hijos trabajan. Por eso, además, tiene que
cumplirse que:

- `GET /api/session/active` esté vacío (ni subagentes con trabajo), y
- no haya forms pendientes (`GET /api/form`),

**dos veces seguidas con 2 s de margen** (`CONFIRM_S`), porque entre que acaba un subagente y el padre rearranca hay un hueco
de milisegundos. Entonces el hilo dice «hecho» al bucle, que **espera además al título**: `session.renamed` (que llega unos
2 s tarde y suma tokens y coste a la sesión) o, como mucho, 3 s (`SETTLE_S`). Después se lee la sesión por última vez, y de
ahí sale el `outcome` del `RunOutcome`.

Cinco fallos seguidos de la API con la sesión en marcha (`API_FAILURES_MAX`) cortan la ejecución con `OpenCodeError`
(`infra_error`).

## Parar y el límite del host

`request_stop` (Ctrl+C, SIGTERM de `stop`, SIGHUP al cerrar la ventana) y el límite del host (`--timeout` + 60 s) hacen lo mismo que con Claude, pero en
lugar de matar un proceso: `POST /api/session/<id>/interrupt`, espera hasta 5 s a que la sesión quede inactiva y vuelve con
`STOPPED` o `HOST_TIMEOUT`. Los eventos que llegan entonces (por ejemplo `session.execution.interrupted`) se tratan antes de
cerrar, para que salgan en el progreso. Después sigue el flujo normal de `Execution`: recoge lo que haya, `stopped` o `timeout`, borra la VM.

## El servidor sigue vivo hasta `shutdown()`

`run()` **no para el servidor**: la conversación se recoge con su API ([opencode-resultado](opencode-resultado.md)) y por eso
tiene que seguir vivo. `Execution` llama a `agent_runner.shutdown()` justo después de `collect()` y antes de borrar la VM
(también si la recogida falla o se interrumpe), y si `run()` falla, lo llama el propio `run()` antes de relanzar el error.
`shutdown()` cierra el `Asker`, mata el `sbx exec` de los eventos y el del servidor (SIGTERM al grupo y, a los 5 s, SIGKILL),
espera a los hilos y cierra `progress.log`; no lanza y se puede llamar varias veces.

El `RunOutcome` lleva lo que dejó la sesión en `opencode` (`outcome`, `error` y la sesión tal como la dio la API),
`agent_session_id` y `agent_version_found`. Su `exit_code` es el del servidor **solo si murió por su cuenta**: mientras vive
y lo para `shutdown()`, es `None`, y por eso `agent_exit_code` de `result.json` es `null` con OpenCode (no hay un proceso del
agente). Si el servidor muere antes de que la sesión acabe (su `timeout` de dentro, un fallo), no hay `outcome` y el estado
sale del código como con Claude sin `result`: 124 es `timeout`, 125 es `infra_error` y otro es `failed`.
