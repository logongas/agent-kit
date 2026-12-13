---
description: changes.patch con una foto inicial en un repositorio aparte (también sin git), transcript.jsonl normalizado desde la conversación de Claude con sus subagentes, y result.json completo.
---

# Fase 2 · Cambios y conversación normalizada

Al acabar, cada `run` deja también `changes.patch` y `transcript.jsonl`, y
`result.json` tiene todos sus campos (`tool_calls`, `subagents`,
`git_branch`, `git_commit`, `files_changed`).

Lee antes [tareas.md](tareas.md) (la foto en «Lo comprobado al planificar») y
el [contrato](tareas/contrato.md). Las dudas menores se deciden sin parar y se
anotan.

- [✅] **Foto inicial y `changes.patch`** (`snapshot.py`).
  - Antes de crear la VM:
    - `git init --bare -q` en una carpeta temporal propia de la ejecución,
      fuera del proyecto (en `${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/snapshots/<id>/`);
    - si el proyecto es git, `objects/info/alternates` con la ruta de sus
      objetos (`git rev-parse --git-common-dir`/objects) y copia de su
      `info/exclude` en el `info/exclude` del repositorio aparte;
    - `GIT_DIR=<snap> GIT_WORK_TREE=<proyecto> GIT_INDEX_FILE=<snap>/index git add -A -- . ':(exclude)<output relativo>'`
      (el exclude solo si `--output` está dentro) y `git write-tree`. Las
      órdenes de git van sin las variables `GIT_*` heredadas y con `LC_ALL=C`.
  - Al acabar (en cualquier estado), lo mismo para el árbol final y
    `git diff --binary <árbol0> <árbol1>` a `changes.patch`.
    `files_changed` es `git diff --name-only` contado.
  - La carpeta de la foto se borra siempre al acabar.
  - El `.git` del proyecto no se toca: ningún objeto nuevo
    (`git count-objects -v` igual antes y después).
  - `git_branch` (`null` con HEAD separado) y `git_commit` de `HEAD` al
    empezar, o `null` sin git.
  - Tests unitarios con repositorios de juguete:
    - cambios sin commitear al empezar que no salen en el patch;
    - un fichero nuevo, uno cambiado y uno borrado por «el agente», que sí
      salen;
    - `--output` dentro del proyecto, que no sale;
    - un ignorado por `.gitignore`, que no sale;
    - un worktree;
    - una carpeta sin git;
    - el `.git` sin objetos nuevos.

- [✅] **`transcript.jsonl` desde Claude** (`transcript.py`).
  - Se lee `native/claude-projects/*/<session_id>.jsonl` (la sesión principal)
    y `<session_id>/subagents/agent-<id>.jsonl` con su `.meta.json` (tipo y
    descripción del subagente), y se escriben los eventos del contrato en
    orden de fecha, con `seq` seguido:
    - los mensajes de la persona y del agente, el razonamiento, las llamadas
      y sus resultados (`tool_call`/`tool_result` casados por `id`);
    - `subagent_start` y `subagent_end` alrededor de cada subagente, con
      `source: "subagent:<id>"` en sus eventos;
    - `error` con los errores de la API o del agente.
  - Las líneas de la conversación nativa que no se entienden no rompen nada:
    se saltan y se cuentan en un aviso del progreso.
  - Si no hay sesión (por ejemplo, el agente no llegó a arrancar), el
    transcript queda vacío y no es un error.
  - Tests unitarios con conversaciones nativas de ejemplo en `tests/data/`:
    una con subagentes, una con un error y una con una línea rara. Si
    hace falta, se sacan de una ejecución real de la fase 1 y se recortan.

- [✅] **`result.json` completo.** `tool_calls` (por nombre, contando
  subagentes) y `subagents` (número) salen del transcript; `git_branch`,
  `git_commit` y `files_changed`, de la foto. Ningún campo del contrato queda
  sin rellenar si se puede saber. Tests unitarios.

- [✅] **Tests de integración de la fase** (con `AGENT_SANDBOX_IT=1`):
  - un prompt que cambia un fichero, crea otro y borra un tercero en un
    repositorio con cambios sin commitear: `changes.patch` tiene justo esos
    tres, se aplica con `git apply --check` sobre una copia de la foto
    inicial, y `files_changed` es 3;
  - un prompt que lanza un subagente (por ejemplo `Explore`): en
    `transcript.jsonl` hay `subagent_start`, eventos con
    `source: "subagent:…"` y `subagent_end`, y `subagents` es 1.

- [✅] **Comprobar que todo funciona.**
  - `python3 -m unittest discover -s agent-sandbox/tests` y
    `AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it`
    pasan.
  - A mano, un `run` en un proyecto real con un cambio pequeño: revisar
    `changes.patch`, recorrer `transcript.jsonl` (con `jq -c '.type'`, por
    ejemplo) y comprobar que `result.json` no tiene `null` donde se podía
    saber.
