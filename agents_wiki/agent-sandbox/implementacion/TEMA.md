---
description: Qué es agent-sandbox y cómo está hecho hoy, con su estructura de módulos y el flujo de un run con Claude, con OpenCode o con --terminal (validación, registro, VM, agente, recogida del gasto, result.json), y las páginas del tema - la VM y el cliente de sbx, la orden exec, la plantilla, la orden setup, el instalador, Claude en modo SDK, run --terminal (el TUI de Claude o de OpenCode en la terminal, con sus vigilantes), OpenCode (opencode serve y su API, sus preguntas, su gasto y su resultado), los ficheros de las preguntas, quién las contesta (el answerer, la terminal, answer y los ficheros), la clase Execution con sus estados, sus señales y la recogida, el registro de ejecuciones (busy y huérfanas), las órdenes status, stop y list, y las pruebas.
---

# agent-sandbox por dentro

agent-sandbox lanza un prompt a Claude Code o a OpenCode para que trabaje solo, con todos los permisos, dentro de una VM
de sbx (Docker Sandboxes) que protege el ordenador, y deja en una carpeta de resultados el estado, el progreso, las
preguntas, la respuesta final y el gasto. No guarda la conversación ni lo que cambió en el proyecto
([ADR-27](../ADR.md#adr-27--solo-se-guarda-el-gasto-y-lo-que-hace-falta-para-funcionar)). Es una pieza independiente
([ADR-01](../ADR.md#adr-01--agent-sandbox-es-una-pieza-independiente)).
También ejecuta una orden sin agente en una VM igual (`exec`).
Está en `/agent-sandbox/`: Python 3.10+, solo biblioteca estándar, y un lanzador
bash. Solo Linux x86_64, con `/dev/kvm`, Docker Engine sin `sudo` y sbx.

Las órdenes son `run` (con Claude o con OpenCode, o con `--terminal`, el TUI del agente en la terminal de la persona; con las preguntas del agente y el
registro de ejecuciones que da `busy`), `exec` (una orden sin agente), `answer` (contesta una pregunta pendiente), `status`, `stop` y `list` (miran y
paran las ejecuciones desde otra terminal) y `setup` (deja la máquina lista en siete pasos: requisitos, daemon, secreto
`github`, login de Claude, proveedores de OpenCode, restos y plantilla; con `--check` solo comprueba que lo está). El instalador del kit, con
`--agent-sandbox`, instala docker y sbx si faltan, deja el comando y ofrece lanzar `setup` si hace falta. Cómo se usan, con ejemplos, está en [uso](../uso.md).

Qué se escribe en la carpeta de resultados, en [contrato](../contrato.md); lo medido de sbx y de los agentes, en
[comportamiento](../comportamiento.md); qué protege la VM y qué no, en [seguridad](../seguridad.md); por qué es así, en
[las decisiones](../ADR.md).

## Páginas del tema

- [La VM y el cliente de sbx](vm.md): cómo se lanza sbx, y la VM de una ejecución (montajes, red, `CLAUDE.md`,
  `GH_TOKEN`, borrado).
- [La orden `exec`](exec.md): una orden sin agente en una VM limpia, qué comparte con `run`, cómo se lanza, sus
  señales y su estado.
- [La plantilla](plantilla.md): qué lleva la imagen `agent-sandbox:latest` y cómo se construye.
- [La orden `setup`](setup.md): los siete pasos (requisitos, daemon, secreto `github`, login de Claude, OpenCode, restos y
  plantilla), qué cuenta para el código de salida, qué cambia con y sin terminal, `--check` y qué se ha comprobado en real.
- [El instalador y agent-sandbox](instalador.md): `--agent-sandbox`, los programas que instala, el enlace de `agent-sandbox.sh`, cuándo ofrece lanzar `setup`, cómo sabe que está dentro de una VM, cuándo se instala y
  por qué nunca se guarda en `agents.config.json`.
- [Claude en modo SDK](claude.md): la orden de Claude y el `Runner` que lo vigila, y lo que el `Runner` deja redefinir a otro
  agente.
- [`run --terminal`](terminal.md): el TUI de Claude o de OpenCode en la terminal de la persona, el `TerminalRunner` y el
  `OpenCodeTerminalRunner`, la orden que lanzan, las señales, el `RunOutcome` y cómo se clasifica el estado.
- [OpenCode: cómo se lanza y se vigila](opencode.md): `opencode serve` en primer plano, su API por `sbx exec curl`, los
  eventos, el arranque, cómo se sabe que acabó y `shutdown()`.
- [Las preguntas de OpenCode](opencode-preguntas.md): los forms, su traducción, cómo se contestan (también `wait_expired`) y
  qué pasa si la API de forms no existe.
- [OpenCode: el gasto y el resultado](opencode-resultado.md): la recogida de la conversación por la API, su lectura, de dónde
  salen los números de `result.json` y cómo se clasifica el estado, con la cuota por reglas.
- [Las preguntas y sus ficheros](preguntas.md): `questions.py`, la numeración, la validación, publicar una respuesta
  sin pisar, qué se hace con un fichero no válido y lo que recibe Claude.
- [Quién contesta una pregunta](contestar.md): el `Asker` del `Runner` (el answerer, la terminal y los ficheros,
  `--wait`, varias preguntas a la vez y parar esperando, y lo que es de cada agente), cómo se enseña y se lee una pregunta y la
  orden `answer`.
- [La clase `Execution`](execution.md): el flujo de estados de una ejecución, el segundo prompt de `--then-prompt`, qué cambia
  con OpenCode y con `--terminal`, la
  clasificación del estado final, la recogida del gasto en una carpeta temporal (con la extracción segura del tar), lo que se
  lee del git del proyecto y las fases ante Ctrl+C, `stop` y cerrar la ventana.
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
| `vm.py` | La VM de una ejecución (`Vm`): nombre, montajes (también los de `--git rw`, `--mount` y `--skills`), red, el paso que quita los hooks de sbx, identidad de git, `CLAUDE.md` (o el `AGENTS.md` de OpenCode), lo que se pone y se quita del entorno del agente (`agent_argv`), el agente de `sbx create` y borrado garantizado |
| `template.py` | Construye la plantilla con docker y la carga en sbx |
| `setup.py` | La orden `setup`: los siete pasos (requisitos, daemon, secreto `github`, login de Claude, OpenCode, restos y plantilla), también sin cambiar nada (`--check`) |
| `terminal_runner.py` | El vigilante de `run --terminal` (`TerminalRunner` y `OpenCodeTerminalRunner`): abre el TUI del agente con `sbx.exec_terminal`, espera a que salga o a que se pida parar y devuelve el `RunOutcome` ([terminal](terminal.md)) |
| `claude.py` | Cómo se lanza Claude en modo SDK, los mensajes que se le mandan, cómo se lee su salida y la línea de progreso |
| `runner.py` | El vigilante de Claude (`Runner`): lanza el agente, lee su salida, contesta a `control_request` (las preguntas se las pasa al `Asker`), vigila el límite y la parada. Es la base de `OpenCodeRunner` |
| `opencode.py` | OpenCode: el cliente de su API (`Api`, un `sbx exec curl` por petición), las órdenes de `serve`, de `curl` y de los eventos, `parse_form` y `form_answer`, las reglas de cuota y el progreso. No lanza procesos |
| `opencode_runner.py` | El vigilante de OpenCode (`OpenCodeRunner`): el servidor en primer plano, los eventos, la sesión, cómo se sabe que acabó, las preguntas y `shutdown()` |
| `opencode_native.py` | La conversación de OpenCode: recogerla por la API en una carpeta temporal, leerla (`load_conversation`, `load_every_session`) y los números de la sesión |
| `questions.py` | Los ficheros de `questions/`: escribir la pregunta, leer y validar la respuesta, publicarla sin pisar y armar lo que recibe Claude |
| `asking.py` | El `Asker` del `Runner`: espera la respuesta de una pregunta (el answerer, la terminal y los ficheros), vence `--wait` y se la da al agente a través del runner. No sabe de qué agente es |
| `human.py` | Cómo se enseña una pregunta en la terminal y cómo se lee la respuesta (`StdinReader`) |
| `answering.py` | La orden `answer <dir>` |
| `status.py` | `status.json`, los estados (con `waiting_answer`) y su código de salida, el `watcher`, y `load_status`, la validación común de `<dir>` en `answer`, `status` y `stop` |
| `registry.py` | El registro de ejecuciones de la máquina: el cerrojo, las entradas, `busy` y las huérfanas con su limpieza |
| `reporting.py` | La orden `status <dir>` |
| `stopping.py` | La orden `stop <dir>` |
| `listing.py` | La orden `list` y los restos de sandboxes |
| `claude_sessions.py` | Las sesiones de Claude recogidas con `--terminal`: cuáles hay, cuál es la última y su respuesta final |
| `claude_metrics.py` | Las métricas de `run --terminal` desde la conversación de Claude (`cost-state` o `message.usage`) |
| `collect.py` | Con `--terminal`, trae la conversación de Claude de la VM con extracción segura del tar (y el `CollectInfo` que usa también OpenCode) |
| `project_git.py` | Lo que se le pregunta al git del proyecto desde el host: rama, commit y los commits de `--git rw` |
| `console.py` | `say`: escribir para la persona sin lanzar si su terminal ya no está |
| `result.py` | Clasifica el estado final (también el de una sesión de OpenCode), construye y escribe `result.json` y el resumen para la persona |
| `execution.py` | `SignalGuard` (las señales y el borrado de la VM, que comparte con `exec`) y `Execution`: una ejecución de punta a punta (VM, agente, recogida, resultado), con las señales y la entrada del registro, para Claude y para OpenCode |
| `errors.py` | `UsageError` y `BusyError` |

## Cómo se lanza un `run`

```bash
agent-sandbox.sh run --output <dir> --prompt "..."
```

Sin más opciones monta el `.git` de solo lectura y lo que la persona tiene en `~/.claude`. Todas las opciones están en
`run --help`.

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
   que existir, sin `:`, y no pueden ser el proyecto ni contenerlo. `--then-prompt` no puede estar vacío ni ir con
   `opencode`, `--terminal` ni `--json-schema`. Con `--terminal` no van
   `--answerer`, `--wait`, `--no-ask`, `--json-schema` ni `--timeout`, y stdin y stdout tienen que ser una terminal
   ([terminal](terminal.md#validación)).
2. **Registro** (`registry.claim`, [registro](registro.md)). Bajo el cerrojo de la máquina se limpian las huérfanas y,
   si otra ejecución ocupa el proyecto (la misma carpeta, una que la contiene o una dentro de ella), el `run` sale con
   6 (`busy`) sin haber tocado `--output`. Si no, se apunta y se quita al acabar en cualquier estado.
3. **Carpeta de resultados** (`prepare.create_run`): se crea `--output` y se escriben `prompt.md` (solo si hay prompt) y `request.json`.
4. **Ejecución** (`execution.Execution.execute`): lee la rama y el commit del proyecto, crea la VM, lanza el agente (Claude u
   OpenCode, o su TUI con `--terminal`), lo vigila hasta que acaba (si el agente pregunta, se queda esperando la respuesta sin dejar de vigilar), saca
   el gasto (con OpenCode o `--terminal`, de la conversación), borra la VM, escribe `result.json` y
   `status.json`, y enseña la respuesta final y el resumen. Sale con el código del estado final (tabla en
   [contrato](../contrato.md#resultjson)). El detalle, en [`Execution`](execution.md).

Con `--then-prompt`, si el primer prompt acaba bien se lanza otro agente en la misma VM, con el contexto limpio
([dos prompts](execution.md#con-dos-prompts)). Lo usa `/do-plan-aplicar` para aplicar un plan y después reparar los tests.

Con `--terminal`, el vigilante es el `TerminalRunner` (u `OpenCodeTerminalRunner`) y la persona trabaja con el TUI del agente, sin progreso ni preguntas de
agent-sandbox, y las métricas y la respuesta final salen de sus conversaciones, no de un `result`
([terminal](terminal.md)).

Por la terminal, el progreso va por stdout (y también a `progress.log`), con las preguntas que se enseñan a la
persona, y los avisos y errores de agent-sandbox por stderr.

`--timeout` es un límite de reloj desde que empieza la ejecución, antes de crear la VM; también cuenta
el tiempo que se pasa esperando respuestas, y con `--then-prompt` es el total de los dos prompts. Dentro de la
VM lo pone `timeout <segundos que quedan>` delante de `claude` (matar `sbx exec` en el host no mata lo de
dentro); en el host se vigila `--timeout` + 60 s (`HOST_MARGIN_S`) y, si se pasa, se mata al agente y el estado
es `timeout`. Con OpenCode, el límite lo vigila el host: se interrumpe la sesión (`interrupt`) y se recoge lo que haya; el
`timeout` de dentro de la VM va delante del servidor y es solo un colchón de 15 minutos más
([opencode](opencode.md#el-servidor)).
