---
description: Formato campo a campo de la carpeta de resultados de agent-sandbox (request.json, status.json, preguntas y respuestas, transcript.jsonl, result.json), del registro de la máquina, de la línea de progreso y de los nombres de los sandboxes.
sources:
  - resource: ../especificacion.md
---

# Contrato de la carpeta de resultados

Concreta los nombres y tipos de lo que la especificación deja al diseño
(«Formato exacto de cada JSON»). Lo que dice la especificación no se repite:
aquí solo va la forma.

Es una **propuesta revisada por el usuario**. Mientras se aplica el plan, lo
menor que no esté aquí (un campo auxiliar, el texto de un mensaje) lo decide
el agente y lo anota en `agents_wiki/agent-sandbox/contrato.md`; cambiar un
campo de los de aquí se pregunta. Al acabar, la página de la wiki es la
referencia y este anexo queda como historia.

## Reglas comunes

- Todos los JSON llevan `"schema_version": 1` (entero) como primer campo.
- Nombres de campo en `snake_case`, salvo dentro de `questions` (preguntas),
  que conserva los nombres exactos de `AskUserQuestion` (`multiSelect`).
- Fechas: texto ISO 8601 en UTC con `Z` y segundos
  (`"2026-12-12T14:40:35Z"`).
- Duraciones: `*_ms` en milisegundos (enteros) en `result.json`; `*_s` en
  segundos enteros en `request.json`.
- Rutas: absolutas y con los enlaces resueltos (`realpath`).
- Lo que no se sabe va a `null`, nunca se omite el campo.
- Los JSON se escriben con `indent=2`, UTF-8 y `ensure_ascii=False`, y siempre
  de forma atómica (temporal en la misma carpeta + `os.replace`), salvo las
  respuestas (ver abajo).

## `request.json`

```json
{
  "schema_version": 1,
  "requested_at": "2026-12-12T14:40:35Z",
  "agent": "claude",
  "model": null,
  "project": "/home/u/proyecto",
  "output": "/home/u/resultados/r1",
  "prompt_source": "argument",
  "prompt_file": null,
  "timeout_s": 3600,
  "answerer": null,
  "wait_s": null,
  "executor_version": "0.1.0"
}
```

- `prompt_source`: `"argument"` (`--prompt`) o `"file"` (`--prompt-file`).
- `prompt_file`: la ruta dada, o `null`. El prompt en sí está en `prompt.md`.

## `status.json`

```json
{
  "schema_version": 1,
  "state": "waiting_answer",
  "updated_at": "2026-12-12T14:52:10Z",
  "started_at": "2026-12-12T14:40:36Z",
  "agent": "claude",
  "project": "/home/u/proyecto",
  "output": "/home/u/resultados/r1",
  "sandbox": "agent-sandbox-proyecto-3fa9c1",
  "watcher": {"pid": 12345, "pid_start": 9876543, "host": "mi-portatil"},
  "pending_question": "001"
}
```

- `state`: uno de la tabla de estados de la especificación.
- `watcher.pid_start`: el campo 22 de `/proc/<pid>/stat` (inicio del proceso
  en ticks). Con `pid` identifica al vigilante aunque el pid se reutilice.
- `pending_question`: el `NNN` de la pregunta pendiente, o `null`.
- Al acabar se escribe por última vez con el estado final y
  `pending_question: null`.

## Preguntas: `questions/NNN.question.json`

```json
{
  "schema_version": 1,
  "id": "001",
  "asked_at": "2026-12-12T14:52:10Z",
  "source": "main",
  "questions": [
    {
      "question": "¿Qué base de datos uso para los tests?",
      "header": "BD tests",
      "multiSelect": false,
      "options": [
        {"label": "H2", "description": "En memoria, sin contenedor."},
        {"label": "PostgreSQL", "description": "En un contenedor, como producción."}
      ]
    }
  ]
}
```

- `questions` tiene la forma de la entrada de `AskUserQuestion`. En OpenCode
  se traduce desde los campos del *form*: `description` → `question`, `title`
  → `header`, `options[].label/description`. `multiSelect` va a `false` si
  OpenCode no lo dice.
- `source`: `"main"` o `"subagent:<id>"`, como en `transcript.jsonl`.

## Respuestas: `questions/NNN.answer.json`

```json
{
  "schema_version": 1,
  "id": "001",
  "answered_at": "2026-12-12T14:53:02Z",
  "answered_by": "human",
  "answers": [
    {"question": "¿Qué base de datos uso para los tests?", "selected": ["H2"], "text": null}
  ]
}
```

- `answers`: una entrada por pregunta, en el mismo orden. `selected`: las
  etiquetas elegidas (lista vacía si se contesta con texto); `text`: el texto
  libre o `null`. Al menos uno de los dos tiene contenido, salvo en
  `wait_expired`, donde `answers` es `[]`.
- `answered_by`: `human` (terminal o `answer`), `answerer`, `file` o
  `wait_expired`. Un programa que escribe el fichero puede omitirlo: se toma
  como `file`.
- **Cómo se escribe (contrato)**: primero en un temporal de `questions/` cuyo
  nombre no acabe en `.answer.json` (por ejemplo `.001.answer.json.tmp-<pid>`)
  y después se publica **sin pisar**: `os.link(tmp, final)` + borrar el
  temporal, o `mv -n`. Si el final ya existe, la pregunta ya estaba contestada:
  se borra el temporal y se dice. Nunca `rename`/`mv` normales, que pisarían
  la primera.
- **La orden de `--answerer`** recibe por stdin el `NNN.question.json` y
  escribe por stdout `{"answers": [...]}`. Lo demás lo pone agent-sandbox, con
  `answered_by: "answerer"`. Un código distinto de 0, un JSON no válido, unas
  `answers` que no casan con las preguntas o pasar de 5 minutos cuentan como
  fallo.
- **Lo que recibe el agente**:
  - Claude: `updatedInput.answers` = `{ "<question>": "<etiquetas separadas por ', '>" | "<texto>" }`.
  - OpenCode: `{"answer": {"q0": "<etiqueta o texto>", ...}}`.
  - Con `wait_expired`: en Claude, `behavior: "deny"` con el mensaje «Nadie ha
    contestado a tiempo: decide tú lo que te parezca mejor, dilo en tu
    respuesta y sigue.»; en OpenCode, el mismo texto como respuesta libre de
    cada campo.

## `transcript.jsonl`

Una línea por evento, en orden:

```json
{"schema_version": 1, "seq": 17, "ts": "2026-12-12T14:41:02Z", "source": "main", "type": "tool_call", "content": {"id": "toolu_01", "name": "Bash", "input": {"command": "npm test"}}}
```

- `seq`: entero desde 1, sin huecos. `ts`: la fecha del evento en la
  conversación nativa (o la de agent-sandbox si no la trae).
- `source`: `"main"` o `"subagent:<id>"` (en Claude, el `agentId` de
  `subagents/agent-<id>.jsonl`).
- `type` y su `content`:

| `type` | `content` |
|---|---|
| `user_message` | `{"text"}` |
| `assistant_message` | `{"text", "model"}` |
| `reasoning` | `{"text"}` |
| `tool_call` | `{"id", "name", "input"}` |
| `tool_result` | `{"id", "is_error", "output"}` (`output`: texto completo) |
| `question` | `{"id": "001", "questions": [...]}` |
| `answer` | `{"id", "answered_by", "answers"}` |
| `question_not_supported` | `{"questions": [...], "decision": "<lo que dijo el agente>"}` |
| `subagent_start` | `{"id", "subagent_type", "description"}` |
| `subagent_end` | `{"id"}` |
| `error` | `{"message"}` |

## `result.json`

```json
{
  "schema_version": 1,
  "status": "completed",
  "exit_code": 0,
  "agent_exit_code": 0,
  "error": null,
  "started_at": "2026-12-12T14:40:36Z",
  "finished_at": "2026-12-12T15:02:11Z",
  "duration_ms": 1295000,
  "duration_api_ms": 640000,
  "waiting_ms": 52000,
  "agent": "claude",
  "agent_version": "2.1.346",
  "model_requested": null,
  "models_used": ["claude-opus-5-5", "claude-haiku-5-5"],
  "final_message": "He implementado…",
  "tokens": {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "reasoning": 0},
  "cost_usd": 1.23,
  "models": {
    "claude-opus-5-5": {"tokens": {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "reasoning": 0}, "cost_usd": 1.1}
  },
  "turns": 42,
  "subagents": 2,
  "tool_calls": {"Bash": 12, "Edit": 7},
  "questions": 1,
  "questions_supported": true,
  "project": "/home/u/proyecto",
  "git_branch": "issue_12_x",
  "git_commit": "3f26438…",
  "files_changed": 5,
  "host": "mi-portatil",
  "executor_version": "0.1.0",
  "sbx_version": "v0.55.0",
  "session_id": "1e7d7157-…"
}
```

- `git_branch` y `git_commit`: `null` si no es git (y `git_branch` `null` con
  HEAD separado).
- `files_changed`: número de ficheros en `changes.patch`.
- `tool_calls` y `subagents` cuentan también lo de los subagentes.

## Registro de la máquina

`${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/`:

- `registry.lock`: cerrojo `fcntl.flock` exclusivo mientras se comprueba
  `busy` y se apunta o se quita una ejecución.
- `runs/<sha1 de la ruta de output>.json`:

```json
{"schema_version": 1, "output": "…", "project": "…", "agent": "claude", "sandbox": "agent-sandbox-…", "watcher": {"pid": 12345, "pid_start": 9876543}, "started_at": "…"}
```

- Una entrada es **huérfana** si su `watcher.pid` no existe o su `pid_start`
  no coincide con el de `/proc/<pid>/stat`.

## Nombres de los sandboxes

`agent-sandbox-<slug>-<6 hex aleatorios>`. `<slug>`: el nombre de la carpeta
del proyecto en minúsculas, con lo que no sea `[a-z0-9]` cambiado por `-`,
sin guiones repetidos ni en los extremos, y recortado a 30 caracteres (si
queda vacío, `p`). Así nunca pasa de 63 caracteres ni acaba en `-`.

## Línea de progreso

La misma en la terminal y en `progress.log`:

```
14:41:02 [main] Bash: npm test
14:41:30 [Explore a1b2] Read: src/app.ts
14:52:10 [main] ? Pregunta 001: ¿Qué base de datos uso para los tests?
14:53:02 [main] ✓ Respuesta 001 (human): H2
```

`HH:MM:SS` en hora local, `[main]` o `[<tipo de subagente> <4 primeros del id>]`
y un resumen de una línea, de 160 caracteres como mucho: el nombre de la
herramienta y su argumento principal (`command`, `file_path`, `pattern`,
`url`, `description`…), o los primeros caracteres del texto del agente.
