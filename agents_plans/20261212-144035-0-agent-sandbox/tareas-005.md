---
description: --agent opencode con opencode serve dentro de la VM y su API - prompt, progreso, preguntas como forms, métricas, conversación nativa y normalizada, y questions_supported=false si la API de preguntas no responde.
---

# Fase 5 · OpenCode

Al acabar, `run --agent opencode [--model proveedor/modelo]` hace lo mismo
que con Claude: progreso, preguntas, `result.json`, `native/`,
`transcript.jsonl` y `changes.patch`.

Lee antes lo de OpenCode en «Lo comprobado al planificar» de
[tareas.md](tareas.md) y el [contrato](tareas/contrato.md). La versión que
vale es la que instala la plantilla, no la del host. Las dudas menores se
deciden sin parar y se anotan.

- [✅] **Comprobar la API de la versión de la plantilla.** En un sandbox de
  usar y tirar (`agent-sandbox-probe-*`) creado con `sbx create opencode -t
  docker.io/library/agent-sandbox:latest` sobre una carpeta temporal:
  - comprobar que `opencode` está y que el kit pone sus claves de relleno y
    `OPENCODE_CONFIG_CONTENT`;
  - lanzar `opencode serve --hostname 127.0.0.1 --port 4096` en segundo plano
    dentro (`sh -c 'nohup … &'`) y ver si acepta la contraseña por variable de
    entorno (`OPENCODE_SERVER_PASSWORD`) o hay que leerla de su log;
  - sacar `GET /openapi.json` y repetir el recorrido de `tareas.md`: crear la
    sesión con modelo y carpeta, mandar el prompt, ver los eventos de
    `/api/event` (SSE), ver el *form* de una pregunta y contestarlo, ver los
    mensajes y la sesión (coste y tokens) y el export
    (`/api/experimental/session/<id>/export`);
  - ver cómo se distingue el fin de la sesión (mensaje `idle` con
    `outcome`), un error del modelo y una cuota agotada, y cómo aparecen los
    subagentes.
  - Lo encontrado se apunta en `agents_wiki/agent-sandbox/comportamiento.md`
    (o en el resumen de la tarea si la wiki se escribe al final de la fase) y
    se borra el sandbox.
  - Si algo de esto no funciona como en `tareas.md` y no hay alternativa
    equivalente, se para y se pregunta.

- [✅] **Lanzar OpenCode** (`opencode.py`).
  - La VM se crea igual que con Claude, pero con `sbx create … opencode …`
    (mismos montajes, red y `CLAUDE.md`).
  - Dentro: `env -u GH_TOKEN [timeout <s>] opencode serve --hostname 127.0.0.1 --port 4096`
    en segundo plano, y se espera a que responda.
  - Desde el host se habla con su API por `sbx exec <n> curl --noproxy '*' …`
    (sin publicar puertos):
    - un `sbx exec` largo con `curl -N` a `/api/event` da los eventos en
      vivo, que se guardan en `native/opencode-events.jsonl` y dan las líneas
      de progreso;
    - las peticiones (crear la sesión con `--model` partido en `providerID` e
      `id`, mandar el prompt, contestar forms, leer mensajes) van cada una en
      su `sbx exec`.
  - Si no se da `--model`, el modelo por defecto de OpenCode.
  - Tests unitarios con un opencode falso en el sbx falso.

- [✅] **Preguntas en OpenCode.**
  - Un *form* con `metadata.kind == "question"` se traduce a
    `NNN.question.json` y sigue el mismo camino que en Claude (fase 3).
  - La respuesta se manda con `POST …/form/<id>/reply` y
    `{"answer": {"q0": …}}`: las etiquetas elegidas o el texto (varias
    separadas por `, `), y en `wait_expired` el texto del contrato.
  - Si la API de *forms* no existe o falla de forma que no se puede
    contestar:
    - `questions_supported: false`;
    - se le deja decidir al agente (cancelando el form si la API lo permite);
    - lo que habría preguntado y lo que dijo quedan como evento
      `question_not_supported` en el transcript.
  - Tests unitarios.

- [✅] **Resultado, conversación y estados.**
  - Al acabar, se guarda en `native/` el export de la sesión y los mensajes.
  - `result.json` (los campos del contrato):
    - `cost_usd` y `tokens` (`input`, `output`, `reasoning`, `cache.read` →
      `cache_read`, `cache.write` → `cache_write`) de la sesión;
    - `models`/`models_used` de los mensajes;
    - `final_message`, el último texto del agente;
    - `turns`, el número de pasos;
    - `duration_api_ms`, la suma de los tiempos de los mensajes, o `null`;
    - `session_id`;
    - `agent_version`, de `opencode --version`;
    - `tool_calls` y `subagents`, del transcript.
  - `transcript.jsonl` normalizado desde los mensajes, con el mismo formato
    que Claude (texto, razonamiento, herramientas y resultados, subagentes,
    preguntas, errores).
  - Estados: `completed` con `outcome` de éxito, `quota_exhausted` si el
    error es de cuota (según lo visto en la primera tarea), `failed` con otro
    error, y `timeout`/`stopped`/`infra_error` como en Claude.
  - Tests unitarios con mensajes de ejemplo en `tests/data/`.

- [✅] **Tests de integración de la fase** (con `AGENT_SANDBOX_IT=1`, con un
  modelo gratis `opencode/*`, configurable con
  `AGENT_SANDBOX_IT_OPENCODE_MODEL`):
  - un `run --agent opencode` que crea un fichero acaba en `completed`, con
    `changes.patch`, transcript y `result.json`;
  - uno que obliga a preguntar, con un `--answerer`: el agente usa la
    respuesta y quedan los ficheros de la pregunta;
  - git de solo lectura y red, como en la fase 1.

- [✅] **Comprobar que todo funciona.**
  - `python3 -m unittest discover -s agent-sandbox/tests` y
    `AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it`
    pasan.
  - A mano:
    - `run --agent opencode --model opencode/<modelo gratis>` en un proyecto
      real, con una pregunta contestada en la terminal;
    - revisar la carpeta de resultados y compararla con la de un `run` de
      Claude: los mismos ficheros y campos.
