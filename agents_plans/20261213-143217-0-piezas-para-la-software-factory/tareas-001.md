---
description: Fase 1 - agent-sandbox gana --git rw, --json-schema, --skills con --no-user-config, --mount, --no-ask, campos nuevos en result.json y el subcomando exec, todo aditivo y con sus tests y su documentación.
---

# Fase 1 · agent-sandbox

Al acabar, `agent-sandbox.sh` tiene todo lo que la Software Factory necesita para lanzar sus agentes y su red de
seguridad. Sin las opciones nuevas, se comporta exactamente igual que antes.

Cómo está hecho hoy:
- El código está en `agent-sandbox/lib/agent_sandbox/`:
  - `cli.py`: subcomandos y opciones;
  - `prepare.py`: `RunContext`, `validate_run` y `build_request`;
  - `vm.py`: montajes y red (`plan_workspaces`, `Vm.create` y `Vm.destroy`);
  - `claude.py`: `build_argv` y `ProgressFormatter`;
  - `runner.py`: `_handle_event` y `handle_control_request`;
  - `opencode_runner.py`, `execution.py`, `result.py` (`classify`, `build_result` y `quota_exhausted`), `asking.py`,
    `registry.py` y `status.py`.
- Los tests están en `agent-sandbox/tests/`, con un sbx falso en `tests/fakesbx.py`; los de integración, en
  `tests/it/`, con `AGENT_SANDBOX_IT=1`.
- El contrato está en `agents_wiki/agent-sandbox/contrato.md` y el uso en `AGENT-SANDBOX.md`.
- Hay que respetar sus convenciones: JSON con `schema_version: 1` escrito de forma atómica, y `result.json` siempre
  el último.

- [✅] **Comprobar con una llamada real lo que no se ha medido.** No se toca el repositorio; se trabaja en una
  carpeta temporal (`mktemp -d`), con una copia de un proyecto pequeño, y se borra al acabar. Se mide:
  - (a) con `claude -p --input-format stream-json --output-format stream-json --verbose --json-schema '<esquema
    pequeño>' --model haiku`, si el evento `{"type":"result"}` trae `structured_output`;
  - (b) si un primer mensaje de usuario `/<skill> <fichero>`, con un skill de prueba en `~/.claude/skills` de la
    VM, se expande como con `-p`;
  - (c) cómo cortar `AskUserQuestion` en modo SDK: rechazarla desde `handle_control_request` o
    `--disallowedTools AskUserQuestion`.

  Se apunta lo medido en `agents_wiki/agent-sandbox/comportamiento.md`. Si (a) falla, se para la fase y se avisa:
  `--json-schema` hay que replantearlo. Hecho cuando las tres respuestas están escritas en la wiki.
- [✅] **`run --git rw`.**
  - Opción `--git ro|rw` (por defecto `ro`), en `cli.py`, `RunContext` y `request.json` (campo `git`).
  - En `vm.py`, con `rw` el `.git` del proyecto se monta sin `:ro`; si el proyecto es un worktree, también el
    `.git` común. Lo demás no cambia: la VM sigue sin credenciales.
  - `result.json` gana `git_commit_end` (HEAD al acabar) y `commits` (`[{sha, subject}]` de
    `git log git_commit..git_commit_end`, en orden). Con `ro` valen `null`. Si `git_commit` es `null` (no es un
    repositorio git), también.
  - Tests con el sbx falso: los montajes con `rw` y `ro`, un worktree con `rw`, y los dos campos.
  - Hecho cuando pasan los tests y, sin la opción, los montajes son los de antes.
- [✅] **`run --json-schema FICHERO`.**
  - `prepare.py` lee el fichero, comprueba que es JSON y lo guarda en `RunContext` y en `request.json` (campo
    `json_schema_file`).
  - `claude.build_argv` añade `--json-schema <texto>`.
  - `result.build_result` añade `structured_output` (el del evento `result`, o `null`).
  - Con `--agent opencode` es un error de uso (2), con un mensaje que dice que es solo para Claude.
  - agent-sandbox no valida la salida contra el esquema: eso lo hace quien llama.
  - Tests: el argv, el campo en `result.json` y el error con OpenCode. Hecho cuando pasan.
- [✅] **`run --no-user-config` y `--skills DIR`** (repetible).
  - Con `--no-user-config`, en `vm.py`, no se montan `~/.claude/skills` ni `~/.claude/agents`, ni los destinos de
    los enlaces de `<proyecto>/.claude/{skills,agents}`, ni se añade `~/.claude/CLAUDE.md` (ni su equivalente de
    OpenCode).
  - Con `--skills DIR`, agent-sandbox compone en una carpeta temporal del host, borrada al acabar, enlaces o copias
    de las entradas de cada `DIR`, y la monta en solo lectura como `/home/agent/.claude/skills`.
    - Dos entradas con el mismo nombre en dos `DIR` son un error de uso.
    - `--skills` sin `--no-user-config` es un error de uso (ADR-19 del plan).
    - Una ruta con `:` es un error de uso, como en el resto de montajes.
  - Campos `user_config` y `skills` en `request.json`.
  - Tests de montajes y de errores de uso. Hecho cuando pasan.
- [✅] **`run --mount DIR`** (repetible).
  - El directorio se monta en solo lectura en la misma ruta que en el host.
  - Se valida que existe, se usa su `realpath` y se rechaza si contiene `:` o si es el proyecto o lo contiene.
  - Campo `mounts` en `request.json`.
  - Tests. Hecho cuando pasan.
- [✅] **`run --no-ask`.**
  - Toda pregunta del agente se rechaza al momento con el mismo texto que una pregunta vencida («decide tú») y no
    se escribe en `questions/` ni cuenta en `questions` ni en `waiting_ms`.
  - En Claude, con el método elegido en la primera tarea.
  - En OpenCode, por la ruta `_unsupported_reply` de `opencode_runner.py`.
  - Campo `no_ask` en `request.json`.
  - Tests con los dos agentes falsos. Hecho cuando pasan.
- [✅] **Campos nuevos de Claude en `result.json`**, sacados del evento `result`:
  - `permission_denials`: número de elementos de `permission_denials`;
  - `agent_duration_ms`: el `duration_ms` del propio Claude;
  - `result_subtype`: el `subtype`;
  - `is_error`: el `is_error`;
  - `agent_subagents`: el `subagent_stats.spawned`, sin cambiar el `subagents` que ya hay.

  Con OpenCode o sin evento `result`, valen `null`. Tests. Hecho cuando pasan.
- [✅] **Subcomando `exec`.**
  - Uso: `agent-sandbox.sh exec --output DIR [--project DIR] [--timeout S] [--git ro|rw] [--mount DIR]... -- ORDEN
    [ARG...]`.
  - Va en un módulo nuevo (`exec_cmd.py`) y reutiliza `registry.claim` (`busy`), `Vm.create`/`Vm.destroy` (mismos
    montajes y red que `run`, sin skills de la persona), `sbx.exec`, `status.Status` y las señales.
  - La orden se lanza en la VM con `timeout <s>` y el directorio del proyecto como carpeta de trabajo.
  - stdout y stderr juntos van a `<output>/exec.log` y a la terminal.
  - En `<output>` quedan `request.json` (con `kind: "exec"` y `command`), `status.json`, `exec.log` y `result.json`
    (`status`, `exit_code`, `command_exit_code`, fechas y duración, `project`, `git_branch`, `git_commit`, `host`
    y versiones; sin campos de agente).
  - Códigos de salida:
    - 0 si la orden acaba con 0;
    - 1 si acaba con otro código;
    - 3 si vence el timeout (124);
    - 4 si se para;
    - 5 si falla la infraestructura (125 o sbx);
    - 6 si está `busy`.
  - `status`, `stop` y `list` funcionan con una ejecución de `exec`.
  - Tests con el sbx falso para cada código. Hecho cuando pasan.
- [✅] **Documentación de la orden.**
  - `AGENT-SANDBOX.md` y `agent-sandbox/README.md`: las opciones nuevas de `run`, el subcomando `exec`, y la
    advertencia de que `--git rw` deja que el agente cambie la historia.
  - `--help` de `run` y de `exec`.
- [✅] **Comprobar que todo funciona.**
  - `python3 -m unittest discover -s agent-sandbox/tests` pasa entero.
  - Si la máquina tiene sbx y `/dev/kvm`, `AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it`
    pasa, y una prueba a mano en una carpeta temporal funciona: un `run --git rw --no-user-config --skills
    <dir> --mount <dir> --no-ask --json-schema <f>` que hace un commit, y un `exec -- sh -c 'exit 3'` que sale con 1.
  - `agent-sandbox.sh run --help` y `exec --help` muestran lo nuevo.
