# agent-sandbox

Lanza un prompt a Claude Code u OpenCode para que trabaje solo, con todos los
permisos, en una VM de sbx que protege el ordenador, y deja en una carpeta de
resultados el estado, la respuesta final y el gasto (lo que cambió se queda en el proyecto). Python 3.10+, solo biblioteca estándar. También ejecuta una orden sin agente en una VM igual (`exec`) y, con
`run --terminal`, abre el TUI de Claude o de OpenCode en tu terminal para trabajar con él dentro de la VM.

Lo usa `/do-plan-aplicar` para aplicar un plan en una VM (`skills/global/do-plan-aplicar/sandbox.py`).

Cómo se usa, para quien usa el kit, está en [`AGENT-SANDBOX.md`](../docs/AGENT-SANDBOX.md). Cómo está
hecho por dentro, lo medido de sbx, Claude y OpenCode y el porqué de cada decisión, en
`agents_wiki/agent-sandbox/` (el formato de la carpeta de resultados, en `contrato.md`).

Todo funciona: las órdenes `run` (con Claude y con OpenCode: progreso, preguntas y
`result.json` con el gasto), `exec`, `answer`, `status`, `stop`, `list` y `setup`. La instalación va por el
instalador del kit: `agent-kit-install.sh --agent-sandbox` instala lo que falte (docker, `sbx` y los grupos `kvm` y
`docker`), enlaza `agent-sandbox.sh` en `~/.local/bin` y ofrece lanzar su `setup` si hace falta (solo Linux x86_64; no se guarda
en `agents.config.json`).

Cada `run` y cada `exec` se apunta en un registro de la máquina (`${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/`)
y, si ya hay otro en el mismo proyecto, sale con 6 (`busy`). Salida de `run`: 0 `completed`, 1 `failed`,
2 error de uso, 3 `timeout`, 4 `stopped`, 5 `infra_error`, 6 `busy`, 7 `quota_exhausted`. La de `exec` es la misma
sin el 7: 0 si la orden acaba con 0 y 1 si acaba con otro código.

## Cómo se lanza (desde el kit)

```bash
<kit>/agent-sandbox/agent-sandbox.sh --help
<kit>/agent-sandbox/agent-sandbox.sh run --output <dir> --prompt "..."
<kit>/agent-sandbox/agent-sandbox.sh exec --output <dir> -- <orden> [<arg>...]
```

`agent-sandbox.sh` busca `python3` o `python` con versión 3.10 o posterior
(si no, error y código 5) y lanza `python -m agent_sandbox` con `lib/` en
`PYTHONPATH`. Se puede lanzar desde un enlace.

## Las opciones de `run` para quien lo llama desde un programa

Sin ellas, `run` monta el `.git` de solo lectura y lo que la persona tiene en `~/.claude`. El detalle de cada una
está en [`AGENT-SANDBOX.md`](../docs/AGENT-SANDBOX.md) y en `run --help`.

| Opción | Qué hace |
|---|---|
| `--then-prompt <texto>` | Un segundo prompt en la misma VM, con el contexto limpio, si el primero acaba en `completed`. `result.json` da el gasto de cada uno en `prompts` y la suma arriba. Solo Claude; no va con `--terminal` ni `--json-schema`. |
| `--git ro\|rw` | Con `rw` el agente hace commits, con la identidad de git de la persona. `result.json` gana `git_commit_end` y `commits`. |
| `--json-schema <fichero>` | Salida estructurada en `structured_output` (solo Claude; no se valida). |
| `--no-ask` | Toda pregunta se rechaza y decide el agente. No va con `--answerer` ni `--wait`. |
| `--no-user-config` | No monta nada de la persona (skills, agentes, `CLAUDE.md`) ni los enlaces de `.claude/` que apunten fuera del proyecto. |
| `--skills <dir>` | Repetible; exige `--no-user-config`. Copia las entradas en `~/.claude/skills` de la VM: nombres repetidos, también de ficheros sueltos, son un error. |
| `--mount <dir>` | Repetible. Monta la carpeta de solo lectura en la misma ruta. |

`exec --output <dir> [--project <dir>] [--timeout <s>] [--git ro|rw] [--mount <dir>]... -- <orden>` ejecuta la
orden en la carpeta del proyecto, sin skills de la persona, y deja `request.json`, `status.json`, `exec.log` y
`result.json`. El `--` es obligatorio.

El agente ve `AGENT_KIT_SITIO=sandbox` en su entorno, para que un skill sepa dónde corre. La orden de `exec` no.

> **Cuidado con `--git rw`:** el agente puede cambiar la historia (cambiar de rama, reescribir o borrar commits y
> ramas), no solo añadir commits.
>
> **El solo lectura no siempre lo impone la máquina.** Un montaje `:ro` dentro de una carpeta con escritura (el
> `.git` del proyecto, sus `hooks` y `config` con `--git rw`, `--output` o `--mount` dentro del proyecto) solo lo
> impone la VM, y el agente tiene `sudo` en ella: puede quitarlo y escribir en el host. Además, sin `sudo`, los
> ficheros `.git` de los submódulos en el árbol de trabajo no se protegen (con y sin `--git rw`) y sirven para
> redirigir el git del host; y con `--git rw` un `.git/config` reescrito por el host durante la ejecución vuelve a
> ser escribible y un `.git/commondir` nuevo no se puede proteger. Es una barrera contra accidentes, no contra un
> agente que quiera saltársela. Lo que está fuera de toda carpeta con escritura sí lo impone el host.

## La plantilla

`agent-sandbox.sh setup` deja la máquina lista en siete pasos, cada uno con su línea ✓ o ✗ y lo que hay que hacer si falla:

1. los requisitos (Linux x86_64, `/dev/kvm` con lectura y escritura, `docker` sin sudo, `sbx` con su versión y `git`);
2. el daemon de sbx (si pide reiniciarse, lo dice y da la orden `sbx daemon restart`, sin lanzarla);
3. que sbx no tenga el secreto `github` (si lo tiene, `run` no funciona; dice cómo quitarlo);
4. el login de Claude (el secreto `anthropic` de sbx): si falta y hay terminal, lanza `sbx run claude --name
   agent-sandbox-login --rm` sobre una carpeta vacía para hacer `/login`, y vuelve a comprobarlo. Si está, le
   pregunta «hola» a Claude en un sandbox de usar y tirar (unos 10 segundos): si lo rechaza, porque ha caducado, es como
   si faltara; si no se puede saber (sin red, sin plantilla), solo avisa;
5. OpenCode: los secretos de proveedor que tiene sbx y cómo añadir uno (`sbx secret set <proveedor>`);
6. los restos (sandboxes `agent-sandbox-*` sin ejecución): con terminal pregunta y los borra, sin ella los lista;
7. la plantilla de la VM, `agent-sandbox:latest`: la construye a partir de `lib/template/Dockerfile` si falta
   (`docker build --pull --no-cache`, `docker image save` a un tar temporal en
   `${XDG_CACHE_HOME:-~/.cache}/agent-sandbox/`, que se borra siempre, y `sbx template load`) y, con terminal,
   pregunta si se reconstruye para tener las últimas versiones.

Sale con 0 si al final todo está listo y con 1 si falta algo.

`agent-sandbox.sh setup --check` hace las mismas comprobaciones (también el «hola» a Claude) sin cambiar ni preguntar nada,
para quien lo llama desde un programa: no lanza el login ni `sbx secret set`, no borra restos ni cierra huérfanas (solo avisa) y no construye la
plantilla. Sale con los mismos códigos, y cada cosa que falta va a stderr en una línea con lo que hay que hacer.

## Cómo se prueba

Desde la raíz del kit:

```bash
python3 -m unittest discover -s agent-sandbox/tests
```

Los tests usan solo `unittest`. `tests/_path.py` pone `agent-sandbox/lib/` en
`sys.path`; cada test lo importa primero (`import _path`).

Los de integración, en `tests/it/`, usan sbx y los agentes de verdad (cuestan unos céntimos) y solo corren con
`AGENT_SANDBOX_IT=1`:

```bash
AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it
```

## Estructura

```
agent-sandbox.sh       lanzador bash
tests/                 unittest (ver tests/README.md: sbx y docker falsos en tests/fakes/ y tests/fakesbx.py)
lib/agent_sandbox/     paquete Python (cli.py: subórdenes y opciones; sbx.py: cliente de sbx;
                       template.py: construye y carga la plantilla; setup.py: la orden setup;
                       prepare.py: validación de run y carpeta de resultados inicial;
                       output.py: JSON atómico del contrato y carpeta de resultados;
                       vm.py: la VM de una ejecución; claude.py: Claude en modo SDK (orden, mensajes,
                       línea de progreso); runner.py: el vigilante que lanza y lee al agente;
                       opencode.py: el servidor de OpenCode, su API y su línea de progreso;
                       opencode_runner.py: el vigilante de OpenCode; opencode_native.py: recoge y lee
                       sus conversaciones;
                       terminal_runner.py: el de run --terminal, que abre el TUI de Claude o de OpenCode;
                       claude_sessions.py: las sesiones de Claude de un run --terminal y su respuesta final;
                       claude_metrics.py: tokens, coste y turnos de run --terminal con Claude, desde la conversación;
                       console.py: escribir en la terminal sin fallar si ya no está;
                       status.py: status.json y los estados con sus códigos de salida;
                       collect.py: trae la conversación de la VM con extracción segura del tar;
                       project_git.py: la rama y los commits del proyecto, leídos desde el host;
                       questions.py: ficheros de preguntas y respuestas;
                       asking.py: la espera de la respuesta (answerer, terminal, ficheros, --wait);
                       human.py: contestar una pregunta en la terminal; answering.py: la orden answer;
                       reporting.py: la orden status; stopping.py: la orden stop;
                       listing.py: la orden list y los restos de sandboxes;
                       result.py: estado final y result.json; execution.py: una ejecución de
                       punta a punta (VM, agente, recogida, estado y resumen);
                       registry.py: el registro de ejecuciones de la máquina, busy y huérfanas;
                       exec_cmd.py: la orden exec)
lib/template/          Dockerfile: la plantilla de la VM
```
