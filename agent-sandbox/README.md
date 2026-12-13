# agent-sandbox

Lanza un prompt a Claude Code u OpenCode para que trabaje solo, con todos los
permisos, en una VM de sbx que protege el ordenador, y deja en una carpeta de
resultados las métricas, la conversación completa y lo que cambió. Python 3.10+,
solo biblioteca estándar.

Cómo se usa, para quien usa el kit, está en [`AGENT-SANDBOX.md`](../AGENT-SANDBOX.md). Cómo está
hecho por dentro, lo medido de sbx, Claude y OpenCode y el porqué de cada decisión, en
`agents_wiki/agent-sandbox/` (el formato de la carpeta de resultados, en `contrato.md`).

Todo funciona: las órdenes `run` (con Claude y con OpenCode: progreso, conversación, `changes.patch`,
preguntas, `result.json`), `answer`, `status`, `stop`, `list` y `setup`. La instalación va por el
instalador del kit: `agent-kit-install.sh --con-agent-sandbox` enlaza `agent-sandbox.sh` en `~/.local/bin`
(solo Linux x86_64; no se guarda en `agents.config.json`).

Cada `run` se apunta en un registro de la máquina (`${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/`) y,
si ya hay otro en el mismo proyecto, sale con 6 (`busy`). Salida de `run`: 0 `completed`, 1 `failed`,
2 error de uso, 3 `timeout`, 4 `stopped`, 5 `infra_error`, 6 `busy`, 7 `quota_exhausted`.

## Cómo se lanza (desde el kit)

```bash
<kit>/agent-sandbox/agent-sandbox.sh --help
<kit>/agent-sandbox/agent-sandbox.sh run --output <dir> --prompt "..."
```

`agent-sandbox.sh` busca `python3` o `python` con versión 3.10 o posterior
(si no, error y código 5) y lanza `python -m agent_sandbox` con `lib/` en
`PYTHONPATH`. Se puede lanzar desde un enlace.

## La plantilla

`agent-sandbox.sh setup` deja la máquina lista en siete pasos, cada uno con su línea ✓ o ✗ y lo que hay que hacer si falla:

1. los requisitos (Linux x86_64, `/dev/kvm` con lectura y escritura, `docker` sin sudo, `sbx` con su versión y `git`);
2. el daemon de sbx (si pide reiniciarse, lo dice y da la orden `sbx daemon restart`, sin lanzarla);
3. que sbx no tenga el secreto `github` (si lo tiene, `run` no funciona; dice cómo quitarlo);
4. el login de Claude (el secreto `anthropic` de sbx): si falta y hay terminal, lanza `sbx run claude --name
   agent-sandbox-login --rm` sobre una carpeta vacía para hacer `/login`, y vuelve a comprobarlo;
5. OpenCode: los secretos de proveedor que tiene sbx y cómo añadir uno (`sbx secret set <proveedor>`);
6. los restos (sandboxes `agent-sandbox-*` sin ejecución): con terminal pregunta y los borra, sin ella los lista;
7. la plantilla de la VM, `agent-sandbox:latest`: la construye a partir de `lib/template/Dockerfile` si falta
   (`docker build --pull --no-cache`, `docker image save` a un tar temporal en
   `${XDG_CACHE_HOME:-~/.cache}/agent-sandbox/`, que se borra siempre, y `sbx template load`) y, con terminal,
   pregunta si se reconstruye para tener las últimas versiones.

Sale con 0 si al final todo está listo y con 1 si falta algo.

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
                       status.py: status.json y los estados con sus códigos de salida;
                       collect.py: trae la conversación de la VM con extracción segura del tar;
                       snapshot.py: la foto inicial y changes.patch; transcript.py: transcript.jsonl
                       desde la conversación de Claude; questions.py: ficheros de preguntas y respuestas;
                       asking.py: la espera de la respuesta (answerer, terminal, ficheros, --wait);
                       human.py: contestar una pregunta en la terminal; answering.py: la orden answer;
                       reporting.py: la orden status; stopping.py: la orden stop;
                       listing.py: la orden list y los restos de sandboxes;
                       result.py: estado final y result.json; execution.py: una ejecución de
                       punta a punta (foto, VM, agente, recogida, transcript, patch, estado y resumen);
                       registry.py: el registro de ejecuciones de la máquina, busy y huérfanas)
lib/template/          Dockerfile: la plantilla de la VM
```
