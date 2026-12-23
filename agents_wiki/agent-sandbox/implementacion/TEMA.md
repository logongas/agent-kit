---
description: Qué es agent-sandbox y cómo está hecho hoy, con su estructura de módulos y el flujo de un run con Claude, con OpenCode o con --terminal (validación, registro, foto inicial, VM, agente, recogida, transcript y patch, result.json), y las páginas del tema - la VM y el cliente de sbx, la orden exec, la plantilla, la orden setup, el instalador, Claude en modo SDK, run --terminal (el TUI de Claude o de OpenCode en la terminal, con sus vigilantes), OpenCode (opencode serve y su API, sus preguntas, su conversación y su resultado), los ficheros de las preguntas, quién las contesta (el answerer, la terminal, answer y los ficheros), la clase Execution con sus estados y señales, la foto y changes.patch, el transcript normalizado, el registro de ejecuciones (busy y huérfanas), las órdenes status, stop y list, y las pruebas.
---

# agent-sandbox por dentro

agent-sandbox lanza un prompt a Claude Code o a OpenCode para que trabaje solo, con todos los permisos, dentro de una VM
de sbx (Docker Sandboxes) que protege el ordenador, y deja en una carpeta de resultados el estado, el progreso, la
conversación original y normalizada, lo que cambió en el proyecto y las métricas. Es una pieza independiente
([ADR-01](../ADR.md#adr-01--agent-sandbox-es-una-pieza-independiente)).
También ejecuta una orden sin agente en una VM igual (`exec`).
Está en [`/agent-sandbox/`](/agent-sandbox/README.md): Python 3.10+, solo biblioteca estándar, y un lanzador
bash. Solo Linux x86_64, con `/dev/kvm`, Docker Engine sin `sudo` y sbx.

Las órdenes son `run` (con Claude o con OpenCode, o con `--terminal`, el TUI del agente en la terminal de la persona; con `changes.patch`, `transcript.jsonl`, las preguntas del agente y el
registro de ejecuciones que da `busy`), `exec` (una orden sin agente), `answer` (contesta una pregunta pendiente), `status`, `stop` y `list` (miran y
paran las ejecuciones desde otra terminal) y `setup` (deja la máquina lista en siete pasos: requisitos, daemon, secreto
`github`, login de Claude, proveedores de OpenCode, restos y plantilla; con `--check` solo comprueba que lo está). El instalador del kit deja el comando con
`--con-agent-sandbox`. La documentación de uso para quien usa el kit está en [`/docs/AGENT-SANDBOX.md`](/docs/AGENT-SANDBOX.md).

Qué se escribe en la carpeta de resultados, en [contrato](../contrato.md); lo medido de sbx y de los agentes, en
[comportamiento](../comportamiento.md); por qué es así, en [las decisiones](../ADR.md).

## Páginas del tema

- [La VM y el cliente de sbx](vm.md): cómo se lanza sbx, y la VM de una ejecución (montajes, red, `CLAUDE.md`,
  `GH_TOKEN`, borrado).
- [La orden `exec`](exec.md): una orden sin agente en una VM limpia, qué comparte con `run`, cómo se lanza, sus
  señales y su estado.
- [La plantilla](plantilla.md): qué lleva la imagen `agent-sandbox:latest` y cómo se construye.
- [La orden `setup`](setup.md): los siete pasos (requisitos, daemon, secreto `github`, login de Claude, OpenCode, restos y
  plantilla), qué cuenta para el código de salida, qué cambia con y sin terminal, `--check` y qué se ha comprobado en real.
- [El instalador y agent-sandbox](instalador.md): `--con-agent-sandbox`, el enlace de `agent-sandbox.sh`, cuándo se instala y
  por qué nunca se guarda en `agents.config.json`.
- [Claude en modo SDK](claude.md): la orden de Claude y el `Runner` que lo vigila, y lo que el `Runner` deja redefinir a otro
  agente.
- [`run --terminal`](terminal.md): el TUI de Claude o de OpenCode en la terminal de la persona, el `TerminalRunner` y el
  `OpenCodeTerminalRunner`, la orden que lanzan, las señales, el `RunOutcome` y cómo se clasifica el estado.
- [OpenCode: cómo se lanza y se vigila](opencode.md): `opencode serve` en primer plano, su API por `sbx exec curl`, los
  eventos, el arranque, cómo se sabe que acabó y `shutdown()`.
- [Las preguntas de OpenCode](opencode-preguntas.md): los forms, su traducción, cómo se contestan (también `wait_expired`) y
  qué pasa si la API de forms no existe.
- [OpenCode: la conversación y el resultado](opencode-resultado.md): la recogida por la API, la lectura de `native/`, de dónde
  salen los números de `result.json` y cómo se clasifica el estado, con la cuota por reglas.
- [Las preguntas y sus ficheros](preguntas.md): `questions.py`, la numeración, la validación, publicar una respuesta
  sin pisar, qué se hace con un fichero no válido y lo que recibe Claude.
- [Quién contesta una pregunta](contestar.md): el `Asker` del `Runner` (el answerer, la terminal y los ficheros,
  `--wait`, varias preguntas a la vez y parar esperando, y lo que es de cada agente), cómo se enseña y se lee una pregunta y la
  orden `answer`.
- [La clase `Execution`](execution.md): el flujo de estados de una ejecución, qué cambia con OpenCode, la clasificación del
  estado final, la recogida de la conversación (con la extracción segura del tar) y las fases ante Ctrl+C.
- [La foto y `changes.patch`](foto.md): cómo se saca la foto inicial del proyecto en un repositorio aparte y cómo
  se saca el patch.
- [El transcript normalizado](transcript.md): cómo se pasa la conversación nativa de Claude y la de OpenCode a
  `transcript.jsonl` y de dónde salen `tool_calls` y `subagents`.
- [El registro de ejecuciones](registro.md): `registry.py`, el cerrojo, la entrada de cada `run`, `busy`, las
  ejecuciones huérfanas y cómo se limpian.
- [`status`, `stop` y `list`](gestion.md): las tres órdenes que miran y paran las ejecuciones desde otra terminal,
  sus códigos de salida y los restos de sandboxes.
- [Cómo se prueba](pruebas.md): unitarios con sbx, docker y OpenCode falsos, git real, `setup`, el instalador, datos de ejemplo e
  integración, con lo que tarda cada suite.

## Estructura del código

```
/agent-sandbox/
├── agent-sandbox.sh         lanzador bash
├── README.md
├── tests/                   unittest, con sbx y docker falsos; tests/it/ con sbx de verdad
└── lib/
    ├── agent_sandbox/       el paquete
    └── template/Dockerfile  la plantilla de la VM
```

Fuera de la carpeta, el instalador del kit (`/lib/agent-kit-install.py`) enlaza `agent-sandbox.sh` en
`~/.local/bin` ([el instalador](instalador.md)).

`agent-sandbox.sh` busca `python3` o `python` con versión 3.10 o posterior (si no, sale con 5), pone
`agent-sandbox/lib/` en `PYTHONPATH` y hace `exec python -m agent_sandbox "$@"`. Resuelve su ruta con
`readlink -f`, así que se puede lanzar desde un enlace.

Los módulos de `lib/agent_sandbox/`:

| Módulo | Qué hace |
|---|---|
| `cli.py` | Subórdenes y opciones (argparse), códigos de salida y qué órdenes están hechas (`COMANDOS`: `run`, `exec`, `answer`, `status`, `stop`, `list` y `setup`). Convierte un `UsageError` en un mensaje y el código 2, un `BusyError` en el 6 y un Ctrl+C fuera de una ejecución en 4. `cmd_run` encadena `validate_run`, `registry.claim`, `create_run` y `Execution` |
| `exec_cmd.py` | La orden `exec`: `validate_exec`, `ExecContext`, `ExecRun` y `cmd_exec` ([exec](exec.md)) |
| `prepare.py` | Valida `run` entero antes de tocar nada (`validate_run`) y crea la carpeta de resultados con `request.json` y `prompt.md` (`create_run`). Devuelve el `RunContext` |
| `output.py` | Escritura atómica de ficheros y del JSON del contrato, `AppendLog`, nombres de los ficheros y comprobación de `--output` |
| `sbx.py` | El cliente de sbx: toda orden como `sbx --no-input …`, y `SbxError`. `exec_terminal` y `TerminalProcess` lanzan un `sbx exec -it` con la terminal heredada |
| `vm.py` | La VM de una ejecución (`Vm`): nombre, montajes (también los de `--git rw`, `--mount` y `--skills`), red, el paso que quita los hooks de sbx, identidad de git, `CLAUDE.md` (o el `AGENTS.md` de OpenCode), el agente de `sbx create` y borrado garantizado |
| `template.py` | Construye la plantilla con docker y la carga en sbx |
| `setup.py` | La orden `setup`: los siete pasos (requisitos, daemon, secreto `github`, login de Claude, OpenCode, restos y plantilla), también sin cambiar nada (`--check`) |
| `terminal_runner.py` | El vigilante de `run --terminal` (`TerminalRunner` y `OpenCodeTerminalRunner`): abre el TUI del agente con `sbx.exec_terminal`, espera a que salga o a que se pida parar y devuelve el `RunOutcome` ([terminal](terminal.md)) |
| `claude.py` | Cómo se lanza Claude en modo SDK, los mensajes que se le mandan, cómo se lee su salida y la línea de progreso |
| `runner.py` | El vigilante de Claude (`Runner`): lanza el agente, lee su salida, contesta a `control_request` (las preguntas se las pasa al `Asker`), vigila el límite y la parada. Es la base de `OpenCodeRunner` |
| `opencode.py` | OpenCode: el cliente de su API (`Api`, un `sbx exec curl` por petición), las órdenes de `serve`, de `curl` y de los eventos, `parse_form` y `form_answer`, las reglas de cuota y el progreso. No lanza procesos |
| `opencode_runner.py` | El vigilante de OpenCode (`OpenCodeRunner`): el servidor en primer plano, los eventos, la sesión, cómo se sabe que acabó, las preguntas y `shutdown()` |
| `opencode_native.py` | La conversación de OpenCode: recogerla por la API a `native/`, leerla (`load_conversation`) y los números de la sesión |
| `questions.py` | Los ficheros de `questions/`: escribir la pregunta, leer y validar la respuesta, publicarla sin pisar y armar lo que recibe Claude |
| `asking.py` | El `Asker` del `Runner`: espera la respuesta de una pregunta (el answerer, la terminal y los ficheros), vence `--wait` y se la da al agente a través del runner. No sabe de qué agente es |
| `human.py` | Cómo se enseña una pregunta en la terminal y cómo se lee la respuesta (`StdinReader`) |
| `answering.py` | La orden `answer <dir>` |
| `status.py` | `status.json`, los estados (con `waiting_answer`) y su código de salida, el `watcher`, y `load_status`, la validación común de `<dir>` en `answer`, `status` y `stop` |
| `registry.py` | El registro de ejecuciones de la máquina: el cerrojo, las entradas, `busy` y las huérfanas con su limpieza |
| `reporting.py` | La orden `status <dir>` |
| `stopping.py` | La orden `stop <dir>` |
| `listing.py` | La orden `list` y los restos de sandboxes |
| `claude_metrics.py` | Las métricas de `run --terminal` desde la conversación de Claude (`cost-state` o `message.usage`) |
| `collect.py` | Trae la conversación de Claude de la VM con extracción segura del tar (y el `CollectInfo` que usa también OpenCode) |
| `snapshot.py` | La foto inicial del proyecto en un repositorio aparte, `changes.patch` y `git_info` (rama y commit) |
| `transcript.py` | Pasa la conversación nativa de Claude (sesión y subagentes) o la de OpenCode (export y sesiones hijas) a `transcript.jsonl` y cuenta herramientas y subagentes |
| `result.py` | Clasifica el estado final (también el de una sesión de OpenCode), construye y escribe `result.json` y el resumen para la persona |
| `execution.py` | `SignalGuard` (las señales y el borrado de la VM, que comparte con `exec`) y `Execution`: una ejecución de punta a punta (foto, VM, agente, recogida, transcript, patch, resultado), con las señales y la entrada del registro, para Claude y para OpenCode |
| `errors.py` | `UsageError` y `BusyError` |

## Cómo se lanza un `run`

1. **Validación** (`prepare.validate_run`). Se comprueba todo antes de crear nada y un problema es un `UsageError`
   (código 2, sin ejecución): `--output` obligatoria y vacía o inexistente; exactamente uno de `--prompt` y
   `--prompt-file` (que exista, sea UTF-8 y no esté vacío; con `--terminal` el prompt es opcional); `--agent` `claude` u `opencode`;
   `--model`, `--answerer` no vacíos (con `opencode`, `--model` tiene que ser `proveedor/modelo`); `--timeout` y `--wait` enteros mayores que 0 (se validan a mano porque
   argparse los recibe como texto); `--project` que exista. Sin `--project`, el proyecto es la raíz git de la
   carpeta actual (`git rev-parse --show-toplevel`; en un worktree, la raíz del worktree) o, si no es git, la
   carpeta actual. `--answerer` y `--wait` los usa el vigilante si el agente pregunta ([contestar](contestar.md)), y
   no van con `--no-ask`. Además, `--git` es `ro` o `rw` y con `rw` el proyecto no puede ser una subcarpeta de un
   repositorio; el fichero de `--json-schema` tiene que ser JSON y es solo para `claude`; `--skills` exige
   `--no-user-config`, carpetas que existan, sin `:` y sin entradas repetidas entre ellas; y las de `--mount` tienen
   que existir, sin `:`, y no pueden ser el proyecto ni contenerlo. Con `--terminal` no van
   `--answerer`, `--wait`, `--no-ask`, `--json-schema` ni `--timeout`, y stdin y stdout tienen que ser una terminal
   ([terminal](terminal.md#validación)).
2. **Registro** (`registry.claim`, [registro](registro.md)). Bajo el cerrojo de la máquina se limpian las huérfanas y,
   si otra ejecución ocupa el proyecto (la misma carpeta, una que la contiene o una dentro de ella), el `run` sale con
   6 (`busy`) sin haber tocado `--output`. Si no, se apunta y se quita al acabar en cualquier estado.
3. **Carpeta de resultados** (`prepare.create_run`): se crea `--output` y se escriben `prompt.md` (solo si hay prompt) y `request.json`.
4. **Ejecución** (`execution.Execution.execute`): saca la foto inicial del proyecto, crea la VM, lanza el agente (Claude u
   OpenCode, o su TUI con `--terminal`), lo vigila hasta que acaba (si el agente pregunta, se queda esperando la respuesta sin dejar de vigilar), trae la
   conversación, borra la VM, escribe `transcript.jsonl` y `changes.patch`, y por último `result.json` y
   `status.json`, y enseña la respuesta final y el resumen. Sale con el código del estado final (tabla en
   [contrato](../contrato.md#resultjson)). El detalle, en [`Execution`](execution.md).

Con `--terminal`, el vigilante es el `TerminalRunner` (u `OpenCodeTerminalRunner`) y la persona trabaja con el TUI del agente, sin progreso ni preguntas de
agent-sandbox, y las métricas y la respuesta final salen de las conversaciones recogidas, no de un `result`
([terminal](terminal.md)).

Por la terminal, el progreso va por stdout (y también a `progress.log`), con las preguntas que se enseñan a la
persona, y los avisos y errores de agent-sandbox por stderr.

`--timeout` es un límite de reloj desde que empieza la ejecución, antes de la foto y de crear la VM; también cuenta
el tiempo que se pasa esperando respuestas. Dentro de la
VM lo pone `timeout <segundos que quedan>` delante de `claude` (matar `sbx exec` en el host no mata lo de
dentro); en el host se vigila `--timeout` + 60 s (`HOST_MARGIN_S`) y, si se pasa, se mata al agente y el estado
es `timeout`. Con OpenCode, el límite lo vigila el host: se interrumpe la sesión (`interrupt`) y se recoge lo que haya; el
`timeout` de dentro de la VM va delante del servidor y es solo un colchón de 15 minutos más
([opencode](opencode.md#el-servidor)).
