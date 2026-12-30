---
description: Cómo funciona run --terminal - la orden que lanza el TerminalRunner (sbx exec -it con el TUI de Claude, sin timeout ni tareas en segundo plano), cómo hereda la terminal (sbx.exec_terminal y TerminalProcess), las señales (el Ctrl+C de la persona va a Claude por el pty; stop, cerrar la ventana y un SIGINT mandado a mano llaman a request_stop, terminate y kill solo al sbx exec y nunca killpg, restaurar termios), el RunOutcome que devuelve y cómo result.classify_terminal lo convierte en estado, cómo se cierra el claude que siga vivo antes de recoger, cómo claude_sessions.py y claude_metrics.py sacan las métricas y la respuesta final de las conversaciones (cost-state o message.usage), por qué el prompt va tras un -- y el OpenCodeTerminalRunner (el TUI de OpenCode conectado al opencode serve de la VM, cómo se para y qué se hace al salir).
---

# `run --terminal`

Con `--terminal` ([ADR-25](../ADR.md#adr-25--run---terminal-abre-el-tui-del-agente-y-deja-los-mismos-resultados)) la
persona trabaja con el TUI de Claude Code o de OpenCode en su terminal, y la VM, el registro y el borrado son los de
siempre. Cambia solo el vigilante: `execution.Execution._new_runner` elige
`terminal_runner.TerminalRunner` en lugar del `Runner` ([Claude en modo SDK](claude.md)) cuando `ctx.terminal`, y las
señales de la fase `run` le llegan igual ([execution](execution.md#con---terminal)). Con OpenCode es
`OpenCodeTerminalRunner` ([más abajo](#opencode)). Qué se mide de sbx y del TUI, en
[comportamiento](../comportamiento.md#el-tui-de-claude-en-la-vm); qué deja en la carpeta de resultados, en
[contrato](../contrato.md#run---terminal).

## Validación

`prepare.validate_run` con `--terminal` (`_check_terminal`, antes de `busy`, todos `UsageError`, código 2): con los dos agentes no van `--answerer`, `--wait`, `--no-ask`, `--json-schema` ni `--timeout` («`--terminal` no
va con X: hay una persona delante»); y `sys.stdin` y `sys.stdout` tienen que ser una terminal (`isatty()`). El prompt es
opcional (ninguno o uno de `--prompt` y `--prompt-file`; los dos o uno vacío siguen siendo error), así que `ctx.prompt` y
`ctx.prompt_text` pueden ser `None`: sin prompt, `request.json` lleva `prompt_source` y `prompt_file` a `null` y
`create_run` no escribe `prompt.md`. `request.json` lleva siempre `terminal`.

Lo que sigue es el vigilante de Claude; el de OpenCode, [al final](#opencode).

## Cómo se lanza el `sbx exec`

`terminal_runner.build_argv(model, prompt)` da la orden de dentro de la VM, con `vm.agent_argv`:

```
env -u GH_TOKEN AGENT_KIT_SITIO=sandbox claude --dangerously-skip-permissions [--model M] [-- PROMPT]
```

Sin `-p` ni stream-json: es el TUI. **Sin** `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` (ADR-24 es del modo SDK, donde hay un solo
`result` y stdin se cierra; en el TUI la persona ve las tareas y espera) y **sin** `timeout` (no hay `--timeout`). El prompt, si
lo hay, es un único argumento y entra como primer mensaje.

`sbx.exec_terminal(name, argv, workdir=…)` lanza `sbx --no-input exec -it -w <proyecto> <vm> <argv>` y devuelve un
`TerminalProcess`, el envoltorio de su `Popen` (`.popen`). A diferencia del resto del cliente de sbx ([vm](vm.md#el-cliente-de-sbx)):

- hereda stdin, stdout y stderr (`stdin=None`…): el `-t` de sbx reenvía a la VM el pty de la persona, con su tamaño y sus
  cambios de tamaño ([comportamiento](../comportamiento.md#sbx-exec--it-y-el-pty)); nada va por tuberías;
- **no** va en una sesión nueva (`start_new_session` le haría perder la terminal de control), así que comparte grupo de
  procesos con el vigilante;
- no tiene límite de tiempo en el host.

`TerminalProcess` tiene `poll()`, `wait()`, `terminate()`, `kill()` y `returncode`. `poll()` y `wait()` lanzan `SbxError`
ante el 125 de sbx (no pudo lanzar la orden), como `exec`; pero `TerminalRunner` usa `popen.poll()` y el código en bruto, para
que el 125 llegue como `exit_code=125` y `result.classify` lo convierta en `infra_error` sin pasar por una excepción. Un sbx
que no se puede lanzar (no está en el PATH) sí es una `SbxError` al lanzar.

## El `TerminalRunner`

Tiene la interfaz que `Execution` usa del `Runner`: `run()`, `request_stop(name)`, `stop_requested`, `shutdown()` (no hace
nada: `run()` ya lo dejó parado) y `asker = None` (no hay preguntas: lo tecleado va directo a Claude). Acepta y ignora los
argumentos de los otros vigilantes (`host_limit_s`, `exit_grace_s`…) porque sin `--timeout` ni preguntas no hay nada que
vigilar aparte de la parada.

`run()`:

1. abre `progress.log`, guarda los atributos de la terminal (`termios`) y pone `status.json` en `running`;
2. escribe una línea de progreso («Abriendo Claude en la terminal», con « con el prompt» si lo hay) y avisa por la terminal de
   cómo salir (`/exit` o Ctrl+C dos veces seguidas, y `agent-sandbox.sh stop <dir>` desde otra terminal);
3. si ya se pidió parar (una señal llegó antes), no abre el TUI; si no, lanza con `sbx.exec_terminal` y espera cada 0,2 s a
   que `popen.poll()` dé un código o a que se pida parar;
4. escribe la línea del final («Claude ha acabado (código N)» o «Claude parado (motivo)»);
5. en el `finally`, `_kill()` (por si algo falló), restaura `termios` y cierra `progress.log`.

No lee nada de la salida: sin eventos no hay más líneas de progreso ni `init`.

### Las señales

`sbx exec -it` pone la terminal en modo raw: el Ctrl+C de la persona es un byte que va a Claude por el pty y **no genera
SIGINT en el host**. Por eso el `TerminalRunner` **no ignora SIGINT**: no hace falta y, además, ignorarlo lo heredaría `sbx`
y rompería el «SIGINT mandado a mano para». Los manejadores de `Execution` siguen puestos mientras se espera. Un SIGTERM
(el de `stop`), un SIGHUP (se cierra la ventana) o un SIGINT que llegue (mandado a mano, o el Ctrl+C de los instantes en que la terminal aún no está en raw)
llaman a `request_stop`, que solo apunta el motivo y despierta al bucle (en un manejador no se puede esperar).

Al verlo, `run()` para al `sbx exec` con `_kill()`: `terminate()` y, si a los 5 s sigue vivo, `kill()`, **solo a ese
proceso**. Nunca `killpg`: sin sesión nueva comparte grupo con el vigilante y lo mataría también. Dentro de la VM el `claude`
puede seguir vivo (matar el `sbx exec` del host no lo mata): antes de recoger, `Execution._close_claude` le manda SIGTERM
y espera hasta 10 s, porque solo al cerrar escribe el coste. Un `sbx exec` muerto a la fuerza no
deja la terminal en modo raw, así que `run()` restaura con `termios` los atributos que guardó al empezar (si stdin no es una
terminal o no hay `termios`, no hace nada).

**Al cerrar la ventana**, `sbx exec` comparte terminal y grupo con el vigilante y puede acabar antes de que a este le llegue
el SIGHUP. Por eso, si `sbx exec` acaba y la terminal ya no está (`_tty_closed`: `POLLHUP` en su descriptor), también es una
parada con motivo `SIGHUP`, y no el final del agente. Parando, un código negativo de `sbx exec` es que lo mató esa misma señal
y se toma como `None`.

### El `RunOutcome` y el estado

`run()` devuelve el `RunOutcome` de siempre con `result=None`, `init=None` y:

- `stop=FINISHED` y `exit_code` el de `sbx exec` (el de `claude` dentro de la VM; 125 si sbx no pudo lanzarlo), o
- `stop=STOPPED`, con `stop_detail` el motivo de `request_stop`, y `exit_code=None` si lo mató el runner (`killed=True`) o la
  misma señal que lo para todo.

`Execution` lo clasifica con `result.classify(…, terminal=ctx.terminal)`: una excepción es `infra_error` y una parada es
`stopped`, como siempre; si no, `classify_terminal(codigo)`: 0 es `completed`, 125 `infra_error` y cualquier otro código
(también el 124, porque no hay `timeout`) `failed` con «Claude acabó con el código N.» en `error`. Los campos de
`result.json` que salen del evento `result` quedan a `null`, menos las métricas y `final_message`, que salen de la
conversación recogida (`claude_metrics.py`, [contrato](../contrato.md#run---terminal)); `agent_version` sale de
`claude --version` (no hay `init`) y `session_id` de la última conversación ([las métricas](#las-métricas)). `Execution.show_summary` no imprime
`final_message` en este modo, solo el resumen. El registro de ejecuciones guarda `terminal` en el `result.json`
de una ejecución huérfana (`registry._write_orphan_result`, con `request.get("terminal") is True`).

## Las métricas

El TUI no da evento `result`, así que todo sale de la conversación, que se trae a una carpeta temporal antes de borrar la
VM ([la recogida](execution.md#la-recogida)):

1. `claude_sessions.read_conversations(carpeta)` da las conversaciones (una `Conversation` por cada `.jsonl` de primer
   nivel, con los de sus subagentes) con la última al final. De la última salen `session_id` y `final_message`, el último
   texto del agente en su sesión principal (sin contar los `<synthetic>`). La última es la del `assistant` más reciente; no
   vale el `mtime` ni cuál empezó más tarde, porque `/resume` sigue en el fichero reanudado. Una que no se puede abrir va al
   principio, con `readable=False`, y se anota en `error`.
2. `claude_metrics.read_metrics(conversaciones)` vuelve a leer sus `.jsonl` y los de sus subagentes y devuelve un
   `Metrics` (`tokens`, `cost_usd`, `models`, `turns`, `duration_api_ms` y `errors`). No lanza por una conversación rara.
3. `result.build_result(terminal_metrics=…, terminal_final_message=…)` los pone en `result.json` en lugar de lo del
   `result`; `modelUsage` lo traduce `result.models_from_usage`, el mismo que con el modo SDK.

Qué vale en cada campo y cuándo queda a `null`, en [contrato](../contrato.md#run---terminal). Lo que hay detrás:

- De cada conversación cuenta solo la última línea `cost-state`, que es el total de la sesión; las de ficheros distintos
  se suman ([comportamiento](../comportamiento.md#lo-que-queda-al-salir-del-tui-cost-state-y-ficheros-de-sesión)).
- Una conversación con mensajes posteriores a su última `cost-state` (reanudada y sin cerrar) se trata como si no la
  tuviera: el total se quedaría corto.
- Los `message.id` de las conversaciones con `cost-state` se cuentan antes, para que una sin cerrar no vuelva a sumar
  un mensaje que ya está en un total. Los mensajes `<synthetic>` no son peticiones y no cuentan.

## Un prompt que empieza por guion

El prompt va como último argumento con un `--` delante: sin él `claude` toma por una opción uno que empiece por `-` y sale
con código 1 ([lo medido](../comportamiento.md#lo-que-queda-al-salir-del-tui-cost-state-y-ficheros-de-sesión)).

## OpenCode

`terminal_runner.OpenCodeTerminalRunner` hereda del `TerminalRunner` y conecta el TUI al `opencode serve` de la VM
([lo medido](../comportamiento.md#el-tui-de-opencode-en-la-vm)). Antes de abrirlo lanza el servidor como el
[`OpenCodeRunner`](opencode.md#el-servidor), espera a que responda y crea la sesión con el modelo y los permisos. La
orden del TUI (`build_opencode_argv`) es:

```
env -u GH_TOKEN OPENCODE_PASSWORD=<pw> opencode --server http://127.0.0.1:4096 --session <ses_…> [--prompt=<texto>]
```

- **Parar** es `pkill -TERM -f '^opencode --server'` dentro de la VM y esperar a que el `sbx exec -it` salga solo. Si en
  5 s no sale, se mata como el de Claude y se escriben las secuencias que devuelven la terminal a su sitio.
- **Al salir del TUI** se hace `interrupt` a las sesiones de `GET /api/session/active`: salir no para al agente.
- **El servidor sigue vivo** al volver `run()`, para la recogida (`api`, `session_id` y `formatter`); lo para
  `shutdown()`. La recogida trae [todas las sesiones](opencode-resultado.md#con---terminal-todas-las-sesiones), no solo
  `session_id`. Si algo falla antes, lo para el propio `run()`.
- El estado sale del código de salida, como con Claude. Un servidor que muere sin llegar a responder es `infra_error`.

