---
description: Formato campo a campo de la carpeta de resultados de agent-sandbox tal como la dejan hoy run (con Claude, con OpenCode y con --terminal, que no deja prompt.md sin prompt ni native/claude-stream.jsonl ni questions/, saca las métricas y la respuesta final de todas las conversaciones recogidas, deja a null lo demás que sale del result y clasifica el estado por el código de salida del agente) y exec (request.json con terminal, prompt.md, status.json con waiting_answer, progress.log, native/ de cada agente, questions/ con las preguntas y respuestas, su validación y cómo se escribe una respuesta a mano sin pisar, transcript.jsonl con sus tipos de evento (también question_not_supported), changes.patch y result.json con cuándo va a null cada campo y en qué se diferencia con OpenCode), el orden en que se escriben, la línea de progreso, el resumen final, el nombre de los sandboxes, el registro de ejecuciones de la máquina (formato de su entrada), el result.json de una ejecución huérfana o parada sin vigilante, el mensaje de busy, la carpeta de exec (request.json, exec.log y su result.json) y los códigos de salida de todas las órdenes (run, exec, answer, status, stop, list y setup).
---

# Contrato de la carpeta de resultados

La carpeta de resultados (`--output`) es el contrato de agent-sandbox con quien lo lanza: su forma no cambia
sin avisar, y todos sus JSON llevan `schema_version`. Esta página dice qué dejan `run` y
[`exec`](#la-carpeta-de-resultados-de-exec) en ella hoy. La de `run` la escriben
`/agent-sandbox/lib/agent_sandbox/prepare.py` (`request.json`, `prompt.md`), `status.py` (`status.json`),
`runner.py` (`progress.log` y `native/claude-stream.jsonl`), `terminal_runner.py` (`progress.log` con `--terminal`), `opencode_runner.py` (`progress.log` y los `native/opencode-*` de los
eventos y el servidor), `questions.py` (`questions/`), `asking.py` (`native/answerer-NNN.stderr.log`), `collect.py`
(`native/claude-projects/`), `opencode_native.py` (el export y los mensajes de OpenCode), `transcript.py` (`transcript.jsonl`),
`snapshot.py` (`changes.patch`) y `result.py` (`result.json`). Una ejecución huérfana o parada sin vigilante la cierra
`registry.py`. Cómo se llega a cada estado, en
[agent-sandbox por dentro](implementacion/TEMA.md).

```
<output>/
├── request.json       lo pedido
├── prompt.md          el prompt tal cual (solo si se dio prompt: con --terminal es opcional)
├── status.json        estado en vivo
├── progress.log       el progreso legible (lo mismo que sale por la terminal)
├── native/
│   ├── claude-stream.jsonl    la salida de claude, línea por línea (con --agent claude)
│   ├── claude-stderr.log      lo que claude escribe por stderr
│   ├── claude-projects/       la conversación de Claude, traída de la VM
│   ├── opencode-events.jsonl  los eventos de OpenCode, uno por línea (con --agent opencode)
│   ├── opencode-server.log    lo que escribe opencode serve
│   ├── opencode-export.json   el export de la sesión de OpenCode (y opencode-export-<id>.json de cada subagente)
│   ├── opencode-messages.json sus mensajes (y opencode-messages-<id>.json de cada subagente)
│   └── answerer-001.stderr.log   lo que escribió por stderr la orden de --answerer (una por pregunta, si escribió algo)
├── questions/         las preguntas del agente y sus respuestas (solo si preguntó)
│   ├── 001.question.json
│   └── 001.answer.json
├── transcript.jsonl   la conversación normalizada, un evento por línea
├── changes.patch      lo que cambió el agente en el proyecto
└── result.json        estado final, respuesta final y métricas
```

`questions/` solo existe si el agente preguntó (con `--no-ask`, nunca). Con `--terminal` faltan `questions/`,
`native/claude-stream.jsonl` y `native/claude-stderr.log`, y `prompt.md` solo está si se dio prompt ([abajo](#run---terminal)).

**Orden de escritura.** `run` escribe `native/` → `transcript.jsonl` → `changes.patch` → `result.json`: el último
es `result.json`, así que quien lo lee (y lo espera para saber que la ejecución acabó) ya tiene todo lo demás. Cada
uno solo si se pudo (ver abajo); `result.json` se escribe siempre. Con una segunda señal (Ctrl+C o SIGTERM) durante
la recogida o la escritura no se escriben ni `transcript.jsonl` ni `changes.patch` (se anota en `error`), pero sí
`result.json`.

## Reglas comunes

- Todo JSON lleva `"schema_version": 1` (entero) como primer campo, y se escribe con `indent=2`, UTF-8, sin
  escapar Unicode (`ensure_ascii=False`) y un salto de línea final.
- Se escribe de forma atómica: un temporal `.<nombre>.tmp-<pid>-<hex>` en la misma carpeta y `os.replace`, así
  que quien lo lee (otro proceso, mientras la ejecución corre) nunca ve un JSON a medias
  (`/agent-sandbox/lib/agent_sandbox/output.py`).
- Los nombres de campo van en `snake_case`.
- Las fechas son texto ISO 8601 en UTC con `Z` y segundos (`2026-12-12T14:40:35Z`).
- Las duraciones son `*_ms` (milisegundos, enteros) en `result.json` y `*_s` (segundos enteros) en
  `request.json`.
- Las rutas son absolutas y con los enlaces resueltos (`realpath`).
- Lo que no se sabe vale `null`: no se omite ningún campo.
- `--output` tiene que no existir o estar vacía; si no, `run` (y `exec`) sale con 2 sin tocarla. Se valida todo
  antes de crearla.

## `request.json`

Lo pedido, validado. Se escribe antes de crear la VM.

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
  "no_ask": false,
  "git": "ro",
  "terminal": false,
  "json_schema_file": null,
  "user_config": true,
  "skills": [],
  "mounts": [],
  "executor_version": "0.1.0"
}
```

- `agent`: `claude` u `opencode`.
- `model`: lo que se dio a `--model`, tal cual, o `null`. Con `opencode` tiene que ser `proveedor/modelo` (`opencode/big-pickle`);
  si no, `run` sale con 2.
- `project`, `output` y `prompt_file`: con `realpath`, no la ruta tal como se escribió.
- `prompt_source`: `"argument"` (`--prompt`) o `"file"` (`--prompt-file`); en el segundo caso `prompt_file` es
  la ruta del fichero. Con `--terminal` y sin prompt, `prompt_source` y `prompt_file` son `null`.
- `timeout_s` y `wait_s`: enteros mayores que 0 o `null`. `answerer` (la orden de `--answerer`) y `wait_s` los
  usa el vigilante cuando el agente pregunta ([questions/](#questions)).
- `no_ask`: `true` con `--no-ask`; entonces `answerer` y `wait_s` son `null`.
- `terminal`: `true` con `--terminal` (siempre está, `true` o `false`; ver [`run --terminal`](#run---terminal)).
- `git`: `"ro"` o `"rw"` (`--git`). Con `"rw"`, `project` es la raíz de un repositorio o de un worktree, o una carpeta
  que no está en ningún repositorio.
- `json_schema_file`: la ruta del fichero de `--json-schema` o `null`. Solo con `claude`.
- `user_config`: `false` con `--no-user-config`. `skills`: las carpetas de `--skills`, que solo van con
  `user_config: false`. `mounts`: las de `--mount`, sin repetir. Las dos listas, vacías si no se dieron.
- `executor_version`: la versión de agent-sandbox (`VERSION` en `/agent-sandbox/lib/agent_sandbox/__init__.py`).

## `prompt.md`

El prompt, byte a byte (UTF-8), venga de `--prompt` o de `--prompt-file`. **Solo existe si se dio prompt**: con
`--terminal` el prompt es opcional y, sin él, no se escribe `prompt.md` (un fichero vacío no se distinguiría de un
prompt vacío).

## `status.json`

El estado en vivo, reescrito entero en cada cambio.

```json
{
  "schema_version": 1,
  "state": "running",
  "updated_at": "2026-12-12T14:40:40Z",
  "started_at": "2026-12-12T14:40:36Z",
  "agent": "claude",
  "project": "/home/u/proyecto",
  "output": "/home/u/resultados/r1",
  "sandbox": "agent-sandbox-proyecto-3fa9c1",
  "watcher": {"pid": 12345, "pid_start": 9876543, "host": "mi-portatil"},
  "pending_question": null
}
```

- `state`: `running` desde que empieza (antes de crear la VM) y, al acabar, el estado final de `result.json`
  (`completed`, `failed`, `timeout`, `stopped`, `infra_error` o `quota_exhausted`). Mientras el agente tiene alguna
  pregunta sin contestar es `waiting_answer`, y al contestar la última vuelve a `running`.
- `updated_at`: cuándo se escribió; `started_at`: cuándo empezó la ejecución (el mismo de `result.json`).
- `sandbox`: el nombre de la VM (ver [Nombre de los sandboxes](#nombre-de-los-sandboxes)).
- `watcher`: el proceso de agent-sandbox que vigila la ejecución. `pid_start` es el campo 22 de
  `/proc/<pid>/stat` (el inicio del proceso en ticks): con el `pid` lo identifica aunque el pid se reutilice
  (`null` si no se puede leer). `host` es la máquina: `status` y `stop` solo se fían del `pid` de aquí si es esta
  ([gestion](implementacion/gestion.md)). Es el mismo vigilante que el de la entrada del
  [registro](#el-registro-de-la-máquina).
- `pending_question`: el número (`"001"`) de la pregunta pendiente más antigua; con varias a la vez (subagentes) es
  la primera que llegó y no se ha contestado. `null` si no hay ninguna, y siempre en el `status.json` final.
  `status.json` se escribe después que el fichero de la pregunta: quien vea `waiting_answer` encuentra ya
  `NNN.question.json`, pero quien vea el fichero puede ver aún `running` unos instantes.

## `progress.log` y la terminal

La misma línea va a `progress.log` y a la salida estándar:

```
14:41:02 [main] Bash: npm test
14:41:30 [Explore a1b2] Read: src/app.ts
```

- `HH:MM:SS` es la hora local y `[origen]` es `main` o `<tipo de subagente> <4 primeros caracteres del id>` (con OpenCode, los
  4 **últimos** del id de la sesión hija, porque todos empiezan por `ses_`).
- El resumen es una sola línea de 160 caracteres como mucho (con `…` si se corta): para una herramienta,
  `Nombre: argumento principal` (el primero que haya de `command`, `file_path`, `notebook_path`, `pattern`,
  `path`, `url`, `query`, `description`, `skill`, `prompt` o `subagent_type`, o, si no hay ninguno, el primer
  texto de la entrada); para el agente, los primeros caracteres de su texto. El razonamiento (`thinking`) no
  sale.
- La primera línea es la del `system/init`: `Claude Code <versión>, modelo <modelo>`. Con OpenCode, `OpenCode <versión>, modelo
  <modelo>` (`el de OpenCode` si no se dio `--model`), en cuanto responde el servidor.
- Las preguntas del agente: primero la línea de la herramienta, `AskUserQuestion: <texto de la primera pregunta>`,
  y después las de agent-sandbox, con el origen de quien preguntó (`main` o el subagente):

  ```
  14:52:10 [main] AskUserQuestion: ¿Qué base de datos uso para los tests?
  14:52:10 [main] ? Pregunta 001: ¿Qué base de datos uso para los tests?
  14:53:02 [main] ✓ Respuesta 001 (human): H2
  ```

  `✓ Respuesta NNN (<quién>): …` lleva `human`, `answerer`, `file` o `wait_expired` y el resumen de lo contestado
  (las respuestas a cada pregunta separadas por `; `, o «nadie ha contestado a tiempo, decide el agente»).
- Con OpenCode la pregunta no tiene la línea `AskUserQuestion: …` de la herramienta: salen `? Pregunta NNN: …` y `✓ Respuesta
  NNN (<quién>): …` y las herramientas con su nombre en OpenCode (`shell: ls`, `write: /p/a.txt`). Con OpenCode salen además
  `! Error del agente: <tipo: mensaje>` (el turno falló), `! Reintentando: …` (un reintento del proveedor) y, si la pregunta no
  se puede hacer, `! El agente no admite preguntas (<motivo>): decide él.`, `! Pregunta que OpenCode no puede hacer: …` y
  `(OpenCode ya tenía contestada la pregunta: no se repite)` (un 409).
- Con `--no-ask`, tras la línea `AskUserQuestion: …` sale `! Pregunta rechazada (--no-ask): decide el agente.`; con
  OpenCode, `! --no-ask: no se puede preguntar` y, la primera vez, `! El agente no admite preguntas (--no-ask: no se
  puede preguntar): decide él.` No hay líneas `? Pregunta` ni `✓ Respuesta`.
- Los fallos de la atención a las preguntas salen como `! …` en la misma línea de progreso: `! El answerer no ha
  contestado la pregunta 001 (<motivo>): sigue pendiente.`, `! La respuesta 001 no vale (<motivo>): se sigue
  esperando.` (un fichero de respuesta no válido, una vez por fichero), `! No se pudo escribir la respuesta 001:
  <motivo>`, `! La terminal ha fallado (…): se espera una respuesta por fichero.` y `! No se puede atender la
  pregunta (<motivo>): decide el agente.` (la entrada de `AskUserQuestion` no trae preguntas válidas o no se puede
  escribir `NNN.question.json`: el agente recibe el `deny` de «decide tú»).
- Lo que se enseña a la persona para contestar (la pregunta numerada, los avisos de «ya está contestada») sale por
  la terminal pero no va a `progress.log`.
- Los avisos y los errores de agent-sandbox (la VM que se crea, un aviso de montaje, que falta la identidad de git
  con `--git rw`) van por stderr y no están en `progress.log`.

Al acabar, por stdout salen la respuesta final del agente y el resumen:

```
Estado: completed
Coste: 0.0071 USD
Tiempo: 21 s
Modelo: claude-haiku-5-5
```

Si hay error y el estado no es `completed`, el texto de `error` sale por stderr.

## `native/`

Lo que da el agente sin sacarlo del todo (más el stderr del answerer). Con Claude:

- `claude-stream.jsonl`: cada línea de stdout de `claude`, tal cual (también las que no son JSON).
- `claude-stderr.log`: su stderr.
- `answerer-NNN.stderr.log`: el stderr completo de la orden de `--answerer` para la pregunta `NNN`. Solo existe si
  la orden acabó por su cuenta y escribió algo por stderr (también si contestó bien); si se mató (límite de 5
  minutos o pregunta ya contestada) no se guarda. La primera línea sale en el mensaje `! El answerer no ha
  contestado…` cuando falla.
- `claude-projects/`: el contenido de `~/.claude/projects/` de la VM, que es
  `<proyecto con guiones>/<session_id>.jsonl` (la conversación), la carpeta de los subagentes de cada sesión y
  `memory/`. Se trae antes de borrar la VM; si falla, el motivo va en `error` de `result.json` y el estado no
  cambia.

Con OpenCode (`--agent opencode`) no hay ninguno de esos y `native/` tiene:

- `opencode-events.jsonl`: cada evento de `GET /api/event`, tal cual, uno por línea.
- `opencode-server.log`: lo que escribe `opencode serve` (stdout y stderr juntos), sin la contraseña.
- `opencode-export.json`: `GET /api/experimental/session/<id>/export` de la sesión principal, `{"data": {"info": {la sesión},
  "messages": […]}}`, con sangría. Es de donde sale el transcript.
- `opencode-messages.json`: sus mensajes (`GET /api/session/<id>/message`, todas las páginas), `{"data": […]}`.
- `opencode-export-<id>.json` y `opencode-messages-<id>.json`: lo mismo de cada sesión hija (un subagente), porque la principal no
  los incluye.

Se traen de la VM antes de borrarla ([la recogida](implementacion/opencode-resultado.md)); si falla, el motivo va en `error` de
`result.json` y el estado no cambia.

## `questions/`

Las preguntas del agente son ficheros: `NNN.question.json` es la pregunta y `NNN.answer.json` su respuesta, que
puede escribir **cualquiera** (la terminal de `run`, `answer <dir>`, la orden de `--answerer`, otro programa o una
persona a mano). `NNN` son tres cifras seguidas desde `001`, una por pregunta en el orden en que llegan (con más de
999 preguntas, más cifras). Con varias preguntas a la vez (subagentes), todas están pendientes a la vez, cada una
con su número. Cómo se espera y quién contesta, en [Quién contesta una pregunta](implementacion/contestar.md).

### `NNN.question.json`

Lo escribe agent-sandbox, de forma atómica, cuando el agente pregunta.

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

- `questions` tiene la forma de la entrada de `AskUserQuestion` y conserva sus nombres (`multiSelect`). Con OpenCode se traduce
  del form: `description` es la `question`, `title` el `header`, un campo `multiselect` es `multiSelect: true`, y un form con varios
  campos es una sola pregunta con varias preguntas ([las preguntas de OpenCode](implementacion/opencode-preguntas.md)). Lo que el
  agente no da se completa: `header` y `description` a `""`, `multiSelect` a `false`, sin `options` es `[]`. Una
  opción que llega como un texto suelto se toma como su `label`. Sin ninguna pregunta, o con una sin texto, no se
  escribe nada y el agente recibe el `deny` de «decide tú».
- `source`: `"main"` o `"subagent:<id>"`, con el `agentId` del subagente que preguntó (el mismo de
  `transcript.jsonl`; con OpenCode, el id de la sesión hija).

### `NNN.answer.json`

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

- `answered_by`: `human` (la terminal de `run` o `answer`), `answerer`, `file` o `wait_expired`. Un fichero escrito a
  mano puede omitirlo: cuenta como `file`.
- `answers`: una entrada por pregunta, en el mismo orden. `selected` son las etiquetas elegidas (`[]` si se contesta
  solo con texto); `text`, el texto libre o `null`. Con `wait_expired`, `answers` es `[]`.

**Cuándo vale una respuesta.** Una que no cumple esto no cuenta: la pregunta sigue pendiente y se anota con el
motivo (`! La respuesta 001 no vale…`).

- Es un objeto JSON en UTF-8 y no está vacío.
- `schema_version` y `id` pueden faltar si se escribe a mano, pero si están tienen que ser `1` y el `id` de la
  pregunta. `answered_at` es opcional (un texto); `answered_by` tiene que ser uno de los cuatro.
- `answers` es una lista. Con `wait_expired` tiene que ser `[]`; con cualquier otro, tiene una entrada por pregunta,
  en el mismo orden, y su `question` es exactamente el texto de esa pregunta.
- `selected` (puede faltar, como `[]`): cada etiqueta tiene que ser una opción de esa pregunta y más de una solo si
  la pregunta es `multiSelect`. `text` tiene que ser un texto o `null`.
- Cada entrada tiene etiquetas o un texto con contenido (no solo blancos). **El texto libre siempre vale**: aunque
  haya opciones, y también junto a etiquetas.

### Cómo se escribe una respuesta

Cualquiera que escriba `NNN.answer.json` tiene que hacerlo así, para que nadie lo lea a medias y, si dos contestan a
la vez, valga la primera:

1. Escribir el JSON completo en un temporal de `questions/` **cuyo nombre no acabe en `.answer.json`** (por ejemplo
   `.001.answer.json.tmp-1234`). Los ficheros que no son exactamente `NNN.answer.json` no cuentan como respuesta.
2. Publicarlo **sin pisar**: `os.link(temporal, final)` y borrar el temporal, o `mv -n`:

   ```bash
   mv -n questions/.001.answer.json.tmp-1234 questions/001.answer.json
   ```

   Si el final ya existe, la pregunta ya estaba contestada: se borra el temporal y no se escribe nada. **Nunca `mv`
   ni `rename` a secas**: pisarían la respuesta que ganó (ver [ADR-08](ADR.md#adr-08--las-preguntas-son-ficheros-y-gana-la-primera-respuesta)).

agent-sandbox hace lo mismo (`questions.publish_answer`). La respuesta que gana no se vuelve a tocar.

**Un fichero de respuesta no válido** no bloquea la pregunta para siempre. Quien publica y se lo encuentra, si
tiene más de 2 segundos (uno más reciente puede estar escribiéndose a medias), lo aparta a
`NNN.answer.json.invalid-<azar>` y publica la suya; si es más reciente, reintenta en el siguiente sondeo. Los
apartados quedan en `questions/` y no cuentan para la numeración ni como respuesta.

### Lo que recibe el agente

- Con una respuesta, Claude recibe el `AskUserQuestion` aceptado con `answers` en la entrada: por cada pregunta,
  sus etiquetas separadas por `, ` o el texto libre (con las dos cosas, `<etiquetas>, <texto>`).
- Con `wait_expired`, recibe un rechazo con el mensaje «Nadie ha contestado a tiempo: decide tú lo que te parezca
  mejor, dilo en tu respuesta y sigue.» y la sesión sigue.
- OpenCode recibe `{"answer": {"q0": …}}` con una entrada por campo del form: un string (la etiqueta elegida o el texto libre, o
  `<etiqueta>, <texto>` con las dos cosas), o un **array** de strings en una pregunta de selección múltiple. Con `wait_expired`,
  ese mismo texto de «decide tú» va como respuesta libre de cada campo: **no hay rechazo, y el form no se cancela**
  ([ADR-13](ADR.md#adr-13--las-preguntas-de-opencode-se-contestan-siempre-y-cancelar-el-form-es-el-último-recurso)).
- Con `--no-ask` recibe lo mismo que con `wait_expired`, al momento y sin ficheros
  ([ADR-20](ADR.md#adr-20--con---no-ask-toda-pregunta-se-rechaza-y-decide-el-agente)).

### La orden de `--answerer`

Se lanza con `sh -c` en el host, en la carpeta del proyecto y con el entorno de agent-sandbox. Recibe por la entrada
estándar el `NNN.question.json` tal cual y escribe por la salida estándar `{"answers": [...]}`, con la forma de
`answers` de arriba; lo demás (`id`, `answered_at` y `answered_by: "answerer"`) lo pone agent-sandbox. Cuenta como
fallo, y la pregunta sigue pendiente para la persona y los ficheros, un código de salida distinto de 0, un JSON que
no es un objeto con `answers`, unas `answers` que no valen, pasar de 5 minutos (límite fijo) o no poder lanzarla.

## `transcript.jsonl`

La conversación del agente (Claude u OpenCode), normalizada, con el mismo formato para los dos: una línea JSON por evento, en
orden, sin escapar Unicode. Cómo se pasa de la conversación nativa a esto, en [el transcript](implementacion/transcript.md);
cómo es la nativa de Claude, en [comportamiento](comportamiento.md#la-conversación-nativa-de-claude), y la de OpenCode, en
[comportamiento](comportamiento.md#cómo-se-habla-con-la-api).

```json
{"schema_version": 1, "seq": 17, "ts": "2026-12-12T14:41:02Z", "source": "main", "type": "tool_call", "content": {"id": "toolu_01", "name": "Bash", "input": {"command": "npm test"}}}
```

- `seq`: entero desde 1, sin huecos.
- `ts`: la fecha del evento en la conversación nativa (UTC, en segundos); si no la trae, la de la línea anterior o,
  si tampoco, la del momento de la lectura.
- `source`: `"main"` o `"subagent:<agentId>"` (el del fichero `subagents/agent-<agentId>.jsonl`).
- `session_id`: solo con `--terminal`, la conversación del agente del evento (la de un subagente es la que lo lanzó). Van
  todas las de la ejecución (`/clear` abre otra), en orden cronológico; con `/resume` se intercalan.
- `type` y su `content`:

| `type` | `content` |
|---|---|
| `user_message` | `{"text"}` |
| `assistant_message` | `{"text", "model"}` |
| `reasoning` | `{"text"}` |
| `tool_call` | `{"id", "name", "input"}` |
| `tool_result` | `{"id", "is_error", "output"}` (`output` es el texto completo; se casa con su `tool_call` por `id`) |
| `question` | `{"id": "001", "questions": [...]}` (lo mismo que `NNN.question.json`) |
| `answer` | `{"id", "answered_by", "answers"}` (lo mismo que `NNN.answer.json`) |
| `question_not_supported` | `{"questions": [...], "decision"}`: lo que el agente habría preguntado y no pudo, también por `--no-ask` (solo OpenCode; `decision` es lo que dijo después, o `null`) |
| `subagent_start` | `{"id", "subagent_type", "description"}` (los dos últimos, del `.meta.json` en Claude, o de la llamada al subagente en OpenCode; `null` si no se saben) |
| `subagent_end` | `{"id"}` |
| `error` | `{"message"}`: un error de la API que el agente dejó en la conversación (con OpenCode, `tipo: mensaje`, una sola vez) |

Los eventos de un subagente llevan su `source` y van entre un `subagent_start` y un `subagent_end` (los dos con ese
mismo `source`; con OpenCode, `subagent:<id de su sesión>`). Un `thinking` vacío no da `reasoning` (Claude lo guarda sin texto,
solo con una firma; OpenCode, sin texto y con un blob cifrado que solo queda en `native/`).

`question` y `answer` no vienen de la conversación nativa: los apunta agent-sandbox al preguntar y al contestar, y se
mezclan por fecha con los de la conversación. Llevan el `source` de quien preguntó (`main` o `subagent:<id>`), los dos
de una pregunta el mismo. El `question` va antes que su `answer`, y una pregunta que no se llega a contestar (se
paró la ejecución) se queda sin `answer`. La llamada del agente a su herramienta de preguntas sigue estando como `tool_call` y
`tool_result` (`AskUserQuestion` en Claude, `question` en OpenCode) y no se funde con `question` y `answer`: con OpenCode el
orden es `tool_call`, `question`, `answer`, `tool_result` (con Claude, `answer` va después del `tool_result`; el contrato no fija
el orden entre ellos). `question_not_supported` lo anota agent-sandbox cuando un
agente no puede preguntar (la API de forms de OpenCode no existe, no se pudo contestar o se lanzó con `--no-ask`): queda con
el `source` de quien iba a
preguntar y sin `answer`.

- **Vacío**: si no hubo sesión (el agente no llegó a arrancar) y la recogida de la conversación salió bien, el fichero
  existe y está vacío: no es un error.
- **No existe**: si la VM no llegó a crearse, si la recogida se saltó (segunda señal) o falló sin dejar sesión, o si
  no se pudo escribir (se anota en `error`). Un transcript vacío diría «no pasó nada» y no se sabe.
- Las líneas de la conversación nativa que no se entienden se saltan, con un aviso por stderr (no en `error`).

## `changes.patch`

Lo que cambió el agente en el proyecto: la diferencia entre una foto del proyecto antes de crear la VM y otra al
acabar. Cómo se sacan, en [la foto](implementacion/TEMA.md) y
[ADR-07](ADR.md#adr-07--la-foto-de-changespatch-en-un-repositorio-aparte).

- Es lo que da `git diff --binary --no-renames --no-ext-diff --no-textconv --no-color` con los prefijos `a/` y `b/`
  fijos entre las dos fotos, así que se aplica con `git apply` sobre el proyecto tal como estaba al empezar
  (incluidos sus cambios sin commitear: no parte de `HEAD`). Un fichero movido son un borrado y un alta.
- Entra lo que un `git add -A` del proyecto guardaría: respeta `.gitignore` y `info/exclude`, y no entra
  `--output` si está dentro del proyecto. También vale en una carpeta sin git.
- Con `--git rw` trae también lo que el agente commiteó (compara los ficheros, no los commits): no hay que volver a
  aplicarlo sobre ese repositorio.
- Sin cambios, el fichero existe y está vacío (`files_changed` 0).
- Se escribe en **cualquier estado** si hubo foto inicial, también en `infra_error` sin VM (patch vacío,
  `files_changed` 0) y en `stopped`.
- Si la foto inicial falla, o falla el patch (`SnapshotError`), no hay `changes.patch`, `files_changed` es `null`,
  hay un aviso por stderr y una nota en `error`, y el estado no cambia.

## `result.json`

Se escribe siempre, también en `infra_error`, con lo que se sepa.

```json
{
  "schema_version": 1,
  "status": "completed",
  "exit_code": 0,
  "agent_exit_code": 0,
  "error": null,
  "started_at": "2026-12-12T14:40:36Z",
  "finished_at": "2026-12-12T14:41:02Z",
  "duration_ms": 26000,
  "duration_api_ms": 9000,
  "waiting_ms": 0,
  "agent": "claude",
  "agent_version": "2.1.346",
  "model_requested": "haiku",
  "terminal": false,
  "models_used": ["claude-haiku-5-5"],
  "final_message": "He creado el fichero.",
  "structured_output": null,
  "result_subtype": "success",
  "is_error": false,
  "agent_duration_ms": 24000,
  "permission_denials": 0,
  "tokens": {"input": 10, "output": 120, "cache_read": 4000, "cache_write": 8000, "reasoning": 0},
  "cost_usd": 0.0071,
  "models": {
    "claude-haiku-5-5": {
      "tokens": {"input": 10, "output": 120, "cache_read": 4000, "cache_write": 8000, "reasoning": 0},
      "cost_usd": 0.0071
    }
  },
  "turns": 3,
  "subagents": 0,
  "agent_subagents": 0,
  "tool_calls": {"Write": 1},
  "questions": 0,
  "questions_supported": true,
  "project": "/home/u/proyecto",
  "git_branch": "main",
  "git_commit": "3f26438a0c1d9e7b5a4f2c8d6e0b1a3c5d7f9e21",
  "git_commit_end": null,
  "commits": null,
  "files_changed": 1,
  "host": "mi-portatil",
  "executor_version": "0.1.0",
  "sbx_version": "v0.55.0",
  "session_id": "1e7d7157-..."
}
```

**Estado y salida**

| `status` | `exit_code` | Cuándo |
|---|---|---|
| `completed` | 0 | el `result` de Claude tiene `subtype` `success` y no `is_error`; con OpenCode, la sesión acaba con `outcome` `succeeded`; con `--terminal`, el agente sale con 0 |
| `failed` | 1 | el `result` es otro error, o el agente acabó sin dar `result` (salvo códigos 124 y 125); con OpenCode, `outcome` `failed` que no es de cuota, o `interrupted` sin que nadie lo pidiera; con `--terminal`, cualquier código del agente que no sea 0 ni 125 |
| `timeout` | 3 | el `timeout` de dentro de la VM salió con 124, o se pasó el límite del host |
| `stopped` | 4 | Ctrl+C o SIGTERM |
| `infra_error` | 5 | sbx no pudo lanzar el agente (125), falló sbx o la VM, o un error no previsto de agent-sandbox |
| `quota_exhausted` | 7 | `is_error` y `api_error` `usage_limit_reached` o, si falta `api_error`, el `result` empieza por «You've hit your»; con OpenCode, un `outcome` `failed` cuyo `error` es de cuota por las reglas de [ADR-14](ADR.md#adr-14--la-cuota-agotada-de-opencode-se-reconoce-por-reglas-sobre-su-error) |

El código 2 es un error de uso: no hay ejecución y no se escribe nada. El 6 (`busy`) tampoco es un estado: es un
`run` rechazado porque otra ejecución ocupa su proyecto, y tampoco escribe nada ([busy](#busy-6)). `running` y
`waiting_answer` solo existen en `status.json`. Los códigos de las demás órdenes, en [Códigos de
salida](#códigos-de-salida).

**Campos**

- `terminal`: el mismo de `request.json`: `true` con `--terminal`.
- `status` y `exit_code`: los de la tabla. `agent_exit_code`: el de `sbx exec`, es decir, el del proceso del
  agente dentro de la VM (124 `timeout`, 125 sbx no lo lanzó, 137 lo mataron). `null` si lo mató agent-sandbox
  o no hay agente. **Con OpenCode es `null` casi siempre**: no hay un proceso del agente, solo un servidor que agent-sandbox para
  al final; solo lleva el código del servidor si este murió por su cuenta antes de acabar la sesión.
- `error`: `null` si no hay nada que decir. Si no, el texto en español de qué pasó (por ejemplo `Parado
  (SIGINT).`), seguido de las notas de la foto, la recogida, el transcript, el patch o el borrado de la VM, que **no cambian el
  estado**.
- `started_at`: cuando empieza la ejecución, antes de crear la VM. `finished_at` y `duration_ms`: cuando acaba
  el agente, antes de recoger la conversación y de borrar la VM. `duration_api_ms`: el del `result` de Claude (con `--terminal`, [el de la conversación](#run---terminal)).
  `waiting_ms`: los milisegundos con al menos una pregunta sin contestar, es decir, la unión de los intervalos: dos
  preguntas pendientes a la vez no se cuentan dos veces. 0 si no preguntó. Con `--wait 5` y nadie que conteste
  sale en torno a 5000.
- `agent_version`: la de `system/init` y, si no llegó, la de `claude --version` en la VM (con OpenCode, la de `GET /api/info` o la
  de `opencode --version`). `model_requested`: lo de `--model`. `models_used`: las claves de `models`.
- `final_message`: el texto de `result` de Claude (con OpenCode, el último texto del agente en su sesión principal; con
  `--terminal`, [el de la última conversación](#run---terminal)).
- `tokens`, del `usage` del `result`: `input` (`input_tokens`), `output`, `cache_read`
  (`cache_read_input_tokens`), `cache_write` (`cache_creation_input_tokens`) y `reasoning`
  (`output_tokens_details.thinking_tokens`). `models`, de `modelUsage`: por modelo, sus `tokens`
  (`inputTokens`, `outputTokens`, `cacheReadInputTokens`, `cacheCreationInputTokens`, `thinkingTokens`) y su
  `cost_usd` (`costUSD`). `cost_usd`: `total_cost_usd`. `turns`: `num_turns`. Si no llegó `result` (un
  `timeout`, un `stopped`), `tokens`, `models`, `models_used`, `cost_usd`, `turns`, `duration_api_ms` y
  `final_message` son `null`. Con `--terminal` nunca llega `result` y salen de la conversación
  ([`run --terminal`](#run---terminal)).
- `structured_output`: el `structured_output` del `result` de Claude tal cual, lo que pide `--json-schema`.
  agent-sandbox no lo valida contra el esquema. Es `null` si el `result` no lo trae, **aunque la ejecución acabe en
  `completed`** ([comportamiento](comportamiento.md#la-salida-estructurada---json-schema-en-modo-sdk)), y con OpenCode.
- `result_subtype`, `is_error`, `agent_duration_ms`, `permission_denials` y `agent_subagents`: lo que dice el propio
  Claude en su `result` (`subtype`, `is_error`, `duration_ms`, el número de elementos de `permission_denials` y
  `subagent_stats.spawned`). No son `duration_ms` (toda la ejecución) ni `subagents` (del transcript).
  `permission_denials` cuenta las preguntas rechazadas con `--no-ask` o por vencer `--wait`. `null` sin `result` y
  con OpenCode.
- `questions`: cuántas preguntas hizo el agente (las de las que se escribió `NNN.question.json`, estén contestadas
  o no). `questions_supported` es `true` salvo con OpenCode cuando no pudo preguntar (su API de forms no existe, no se pudo
  contestar un form o se lanzó con `--no-ask` y preguntó): entonces es `false`, decidió él y lo que habría preguntado está en el transcript como
  `question_not_supported`.
- `tool_calls` y `subagents`, del `transcript.jsonl`: `tool_calls` cuenta las llamadas por nombre de herramienta,
  también las de los subagentes y la propia llamada `Agent` que los lanza; `subagents` es el número de ficheros
  `agent-*.jsonl` de la sesión (con `--terminal`, las dos cuentan todas las conversaciones). Cuando no hubo sesión y la recogida salió bien, valen `{}` y `0`. Valen `null` si no
  se sabe: la VM no llegó a crearse, la recogida se saltó, la recogida falló sin dejar sesión, o no se pudo escribir
  el transcript.
- `git_branch` y `git_commit`: la rama y el commit de `HEAD` **al empezar** (de la foto inicial o, si no hubo,
  de `git_info(project)`). `git_branch` es `null` con `HEAD` separado, y los dos con una carpeta sin git o sin
  commits.
- `git_commit_end` y `commits`: solo con `--git rw`. El commit de `HEAD` al acabar y `[{"sha", "subject"}]` de
  `git log git_commit..git_commit_end`, del más antiguo al más nuevo (`[]` sin commits nuevos; `null` si git no puede
  decirlo). Con `--git ro`, o sin `git_commit`, los dos son `null`. Si el agente reescribió la historia, `git_commit`
  no es antecesor de `git_commit_end`: comprobarlo es de quien lanza.
- `files_changed`: los ficheros de `changes.patch` (`git diff --name-only -z --no-renames` contados: un fichero
  movido cuenta 2, un borrado y un alta). `null` si no hay patch.
- `project`: el proyecto montado. `host`: el nombre de la máquina. `executor_version` y `sbx_version`: la de
  agent-sandbox y la de `sbx version`. `session_id`: el del `result` o, si no, el de `system/init` y,
  si el agente no llegó a darlo (un `timeout` antes del `init`), el de la conversación recogida (con `--terminal`, el de
  la última).

**Con OpenCode** `result.json` tiene los mismos campos con la misma forma, y cambia de dónde salen los números (no hay un `result`
como el de Claude; [el detalle](implementacion/opencode-resultado.md)): `tokens` y `cost_usd` son la sesión principal **más sus
subagentes** (sesiones hijas); `models` suma los mensajes del asistente por modelo (`proveedor/modelo`) y puede sumar algo menos
que `tokens`, que incluyen el título que OpenCode genera; `turns` son los mensajes del asistente de todas las sesiones;
`duration_api_ms` es la suma de lo que tardó cada mensaje (con subagentes se solapa); y el coste vale 0 con los modelos gratis
`opencode/*`. Si no se pudo recoger la conversación, `tool_calls`, `subagents`, `turns`, `final_message` y `duration_api_ms` son
`null` y `tokens`, `cost_usd` y `models` salen de la sesión.

## `run --terminal`

Con `--terminal` ([ADR-25](ADR.md#adr-25--run---terminal-abre-el-tui-del-agente-y-deja-los-mismos-resultados))
la persona trabaja con el TUI de Claude o de OpenCode y el vigilante no lee nada de él, así que la carpeta es la de siempre
con algunas diferencias. Primero van las de OpenCode y después la lista, escrita con Claude: de ella valen también para
OpenCode `"terminal"`, el prompt, `questions/`, los campos del `result`, el estado y la salida por stdout.

Con `--agent opencode` se abre el TUI de OpenCode: `progress.log` nombra a OpenCode (y, si al salir seguía trabajando,
lleva una línea que dice que se para), el estado sale también del código de salida, `native/` tiene
`opencode-server.log` pero no `opencode-events.jsonl`, y se recogen **todas las sesiones** de la ejecución:

- En `native/`, la sesión con la que se abre el TUI va en `opencode-export.json` y `opencode-messages.json`, y todas las
  demás (las que abre la persona con `/new` o `/clear`, las copias de `/fork` y los subagentes), en
  `opencode-export-<id>.json` y `opencode-messages-<id>.json`.
- `transcript.jsonl` las lleva todas en orden, cada evento con su `session_id`. De una copia no se repiten los mensajes
  del original.
- **Métricas.** `tokens` y `cost_usd` suman todas las sesiones; `models` y `models_used`, los mensajes del asistente y
  las compactaciones; `duration_api_ms`, los mensajes del asistente; `turns` son los mensajes del asistente de las
  sesiones principales (sin subagentes), como con Claude. `session_id` y `final_message` son de la sesión principal con
  el mensaje del asistente más reciente. Sin ningún mensaje, los contadores son 0 y `models` es `{}`.
- Si una sesión no se puede traer, se dice en `error` sin cambiar el estado, y `turns`, `models`, `models_used` y
  `duration_api_ms` son `null` (`tokens` y `cost_usd` salen de la lista de sesiones). Sin la lista de sesiones son
  `null` las cinco y `tokens` y `cost_usd`. Sin conversación recogida son todos `null`, también `session_id`.

- `request.json` y `result.json` llevan `"terminal": true`. Sin prompt, `prompt_source` y `prompt_file` son `null` y no
  hay `prompt.md`.
- `progress.log` solo tiene dos líneas con origen `main`: `Abriendo Claude en la terminal.` (con ` con el prompt` si lo
  hubo) al empezar y, al acabar, `Claude ha acabado (código N).` o `Claude parado (<motivo>).`. No hay `init` ni líneas
  de herramientas. Esas dos líneas salen también por la terminal, con el aviso de cómo salir antes de abrir el TUI.
- No hay `native/claude-stream.jsonl` ni `native/claude-stderr.log` (no hay tuberías: el stdout y el stderr son la
  terminal) ni `questions/` (las preguntas del TUI las contesta la persona en el TUI). `native/claude-projects/` y
  `changes.patch` son los de siempre. El `transcript.jsonl` lleva todas las conversaciones, cada evento con su
  `session_id` ([arriba](#transcriptjsonl)), y `tool_calls` y `subagents` cuentan las de todas. Los mensajes del prompt
  y los tecleados llevan `origin.kind: human`.
- `result.json`: no hay evento `result`, así que valen `null` `structured_output`, `result_subtype`, `is_error`,
  `agent_duration_ms`, `permission_denials` y `agent_subagents`. `agent_version` sale de `claude --version` en la VM (no
  hay `init`; con OpenCode, de `GET /api/info`), `questions` es 0, `questions_supported` `true` y `agent_exit_code` es el de `sbx exec`, es decir el de
  `claude` (`null` si lo mató agent-sandbox por un `stop`).
- **Métricas** (las de OpenCode, arriba). `tokens`, `cost_usd`, `models`, `models_used`, `duration_api_ms`, `turns` y `final_message` salen de la
  conversación recogida (`claude_metrics.py`), sumando **todas las conversaciones** de la ejecución:

  | Campo | De dónde sale | Cuándo es `null` |
  |---|---|---|
  | `tokens`, `models` | la última línea `cost-state` de cada conversación (subagentes incluidos). Una sin ella, o con mensajes posteriores a la última, suma los `message.usage` de su fichero y los de sus subagentes, una vez por `message.id` | ninguna conversación tiene `cost-state` ni `usage` |
  | `cost_usd`, `duration_api_ms` | `totalCostUSD` y `totalAPIDuration` de esas líneas | hay alguna petición en una conversación sin `cost-state` al día: no se calcula con precios. En `models`, el `cost_usd` de los modelos de esa conversación |
  | `turns` | los mensajes del asistente de las sesiones principales (por `message.id`) | no hay conversaciones |
  | `final_message` | el último texto del agente en la sesión principal de la última conversación | esa conversación no tiene ninguno |

  La última conversación, que da también `session_id`, es la del mensaje del agente más reciente. Las que no tienen
  ninguna petición (`/clear` y salir) suman cero. Si algún fichero no se puede leer, `tokens`, `cost_usd`, `models`,
  `turns` y `duration_api_ms` son `null` (una parte no es el total) y se dice en `error`, sin cambiar el estado. Sin
  conversación recogida son todos `null`.
- Antes de recoger se manda SIGTERM al `claude` que siga vivo en la VM, para que escriba su `cost-state`; si no se puede
  cerrar, se anota en `error` («puede faltar el coste») y se recoge igual.
- **Estado** (`result.classify_terminal`): `claude` sale con 0, `completed`; con 125 (sbx no pudo lanzarlo),
  `infra_error`; con cualquier otro código (también 124: no hay `timeout` en este modo), `failed` con «Claude acabó
  con el código N.» (u «OpenCode acabó…») en `error`. Una parada (`stop`, SIGTERM, SIGINT al vigilante) da `stopped` y una excepción,
  `infra_error`, como siempre.
- Por stdout no sale la respuesta final (la persona ya la vio) sino solo el resumen, con `Coste: ?` si no se sabe.

## Nombre de los sandboxes

`agent-sandbox-<repositorio>-<carpeta>-<6 hex aleatorios>`, por ejemplo
`agent-sandbox-reservas-api-issue-34-login-3fa9c1`. El prefijo `agent-sandbox-` distingue estos sandboxes de los demás
de la máquina; el resto, los proyectos entre sí aunque su carpeta se llame como una rama (`develop`).

- `<repositorio>` es la última parte de la URL de `origin`, sin `.git`. De la URL solo se mira la ruta, para que unas
  credenciales no acaben en el nombre.
- `<carpeta>` es el nombre de la carpeta del proyecto (`p` si queda vacío).
- Los dos van en minúsculas, con cada racha de caracteres que no sean `[a-z0-9]` cambiada por un `-` y sin guiones en
  los extremos.
- Va solo la carpeta (`agent-sandbox-<carpeta>-<6 hex>`) si no se puede leer `origin`, si el repositorio queda vacío o
  si los dos se llaman igual.

**Solo se recorta si no cabe** en los 63 caracteres de sbx, que dejan 42 para esa parte: cuando el repositorio y la
carpeta suman más de 41 (el otro es el guion que los separa). El repositorio se queda entonces con
`max(20, 41 - largo de la carpeta)` caracteres y la carpeta con lo que falte hasta 41. La carpeta sola se recorta a
42. Se corta por el final, para que se siga viendo `issue-34-…`, y sin dejar un `-` en el corte.

El del login de Claude que lanza [`setup`](implementacion/setup.md#los-siete-pasos) se llama `agent-sandbox-login`, sin sufijo.

## El registro de la máquina

Fuera de la carpeta de resultados, en `${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/`, hay un registro con una
entrada por ejecución en marcha (lo escribe `/agent-sandbox/lib/agent_sandbox/registry.py`; cómo funciona, en
[el registro](implementacion/registro.md)). Es lo que usan `busy`, `status`, `stop` y `list`. Es un detalle de la
máquina más que un contrato con quien lanza: quien quiera saber qué hay en marcha usa `list`, y quien quiera el
resultado de una ejecución lee su `result.json`.

- `registry.lock`: el cerrojo (`flock` exclusivo y no reentrante) con el que se leen y cambian las entradas.
- `runs/<sha1>.json`: la entrada de una ejecución. El nombre es el sha1 (en hexadecimal) de la ruta de su carpeta de
  resultados.

```json
{
  "schema_version": 1,
  "output": "/home/u/resultados/r1",
  "project": "/home/u/proyecto",
  "agent": "claude",
  "sandbox": "agent-sandbox-proyecto-3fa9c1",
  "watcher": {"pid": 12345, "pid_start": 9876543},
  "started_at": "2026-12-12T14:40:35Z"
}
```

- `output` y `project`: rutas reales, las mismas de `request.json`.
- `sandbox`: el nombre de la VM, o `null` desde que `run` se apunta hasta que `Execution` genera el nombre (justo
  antes de `sbx create`).
- `agent`: `claude`, `opencode` o `exec`.
- `watcher`: `pid` y `pid_start` del proceso de `run` o de `exec` (el de `status.json`, sin `host`). Si ese proceso ya no vive,
  la ejecución es huérfana.
- `started_at`: cuándo se apuntó la ejecución. **Puede diferir en uno o unos pocos segundos del `started_at` de
  `status.json` y de `result.json`**: la entrada se escribe en `claim`, antes de crear la carpeta de resultados y de
  que `Execution` empiece, y esos otros dos se toman al empezar `Execution`.
- La entrada se quita al acabar la ejecución en cualquier estado. Una que se queda es de una ejecución huérfana, o de
  una cuya VM no se pudo borrar (se reintenta).

## `busy` (6)

Un `run` o un `exec` en un proyecto que otra ejecución ocupa (la misma carpeta, una que la contiene o una dentro de ella, o con
la misma carpeta de resultados) sale con **6** sin crear nada: ni `--output`, ni VM, ni entrada. Escribe por stderr:

```
Error: Ya hay una ejecución en marcha en este proyecto: resultados en «<output>», proyecto «<project>», desde <started_at>. Espera a que acabe, páralo con «agent-sandbox.sh stop <output>» o usa otra carpeta (un worktree).
```

(`<output>` y `<project>` son los de la ejecución que ocupa el sitio.) Dos worktrees de un mismo repositorio no se
ocupan entre sí. Un error de uso (2) se da antes que `busy`. Cómo se decide, en [el registro](implementacion/registro.md#busy).

## `result.json` de una ejecución huérfana

Si el vigilante de una ejecución muere sin acabarla (se cierra la terminal, se reinicia la máquina, un SIGKILL), el
siguiente `run`, `exec`, `status`, `stop` o `list` que la vea la limpia ([el registro](implementacion/registro.md#huérfanas)):
borra su VM y, si su carpeta de resultados existe y **no tiene `result.json`**, escribe uno (uno que ya exista no se
pisa) y deja el `status.json` con el estado final y `pending_question: null`. Si la carpeta no existe, no se crea.

El `result.json` es el de una ejecución sin agente: `status` `infra_error`, `exit_code` 5, y

- `error`: «La ejecución quedó huérfana: el vigilante (pid N) murió sin acabarla (se cierra la terminal, se reinicia
  la máquina...). Último estado conocido: X.» (con «(pregunta NNN sin contestar)» si esperaba una respuesta, y la orden
  `sbx rm --force <sandbox>` a mano si su VM no se pudo borrar);
- `started_at` (el de `status.json`; si no, el de la entrada), `finished_at` (el momento de la limpieza) y `duration_ms`
  entre los dos; `agent`, `model_requested` y `project` salen de `request.json`; `host` es el del vigilante de
  `status.json` (o esta máquina); `questions` cuenta los `NNN.question.json` que haya; `sbx_version` es la de sbx ahora;
- a `null`: `agent_exit_code`, `duration_api_ms`, `waiting_ms`, `agent_version`, `models_used`, `final_message`,
  `structured_output`, `result_subtype`, `is_error`, `agent_duration_ms`, `permission_denials`, `tokens`, `cost_usd`,
  `models`, `turns`, `subagents`, `agent_subagents`, `tool_calls`, `git_branch`, `git_commit`, `git_commit_end`,
  `commits`, `files_changed` y `session_id`; `terminal` es el de `request.json`. No hay `transcript.jsonl` ni `changes.patch`, y de `native/` solo lo que el vigilante dejó escrito.

Un **`stop` sobre un vigilante que ya no existe o que no responde** (no hay a quién señalar, murió esperando o no
contesta tras dos SIGTERM) limpia igual pero con **`stopped`** y `exit_code` 4, y el `status.json` final en `stopped`.
Su `error` empieza por «Parada con «stop»» y dice por qué no hubo recogida: «Parada con «stop» (<motivo>): se ha
borrado su VM y se ha cerrado la ejecución sin recoger la conversación. Último estado conocido: X.» o, si el vigilante
seguía vivo pero no respondió en 135 s, «…el vigilante (pid N) no respondió al SIGTERM en 135 s, así que se ha borrado su
VM…». El resto de campos es como el de la huérfana ([gestion](implementacion/gestion.md#stop)).

## La carpeta de resultados de `exec`

La escribe `/agent-sandbox/lib/agent_sandbox/exec_cmd.py` ([`exec`](implementacion/exec.md)) con las
[reglas comunes](#reglas-comunes) de arriba. No hay `prompt.md`, `progress.log`, `native/`, `questions/`,
`transcript.jsonl` ni `changes.patch`.

```
<output>/
├── request.json       lo pedido
├── status.json        estado en vivo
├── exec.log           stdout y stderr de la orden, juntos
└── result.json        estado final y códigos, lo último que se escribe
```

`request.json`:

```json
{
  "schema_version": 1,
  "kind": "exec",
  "requested_at": "2026-12-12T14:40:35Z",
  "command": ["./mvnw", "test"],
  "project": "/home/u/proyecto",
  "output": "/home/u/resultados/v1",
  "timeout_s": 900,
  "git": "ro",
  "mounts": [],
  "executor_version": "0.1.0"
}
```

`kind` solo está aquí: el `request.json` de `run` no lo lleva.

`status.json` tiene los campos del de [`run`](#statusjson), con `agent: "exec"`; no pasa por `waiting_answer`.

`exec.log` existe desde antes de crear la VM (vacío si la orden no llegó a lanzarse) y se va llenando byte a byte.

`result.json`:

```json
{
  "schema_version": 1,
  "status": "failed",
  "exit_code": 1,
  "command_exit_code": 3,
  "error": "La orden acabó con el código 3.",
  "started_at": "2026-12-12T14:40:36Z",
  "finished_at": "2026-12-12T14:41:02Z",
  "duration_ms": 26000,
  "project": "/home/u/proyecto",
  "git_branch": "main",
  "git_commit": "3f26438a0c1d9e7b5a4f2c8d6e0b1a3c5d7f9e21",
  "host": "mi-portatil",
  "executor_version": "0.1.0",
  "sbx_version": "v0.55.0"
}
```

| `status` | `exit_code` | Cuándo |
|---|---|---|
| `completed` | 0 | la orden acabó con 0 |
| `failed` | 1 | acabó con otro código, también un 124 sin `--timeout` |
| `timeout` | 3 | salió con 124 habiendo `--timeout`, o se pasó el límite del host |
| `stopped` | 4 | `stop`, Ctrl+C o SIGTERM |
| `infra_error` | 5 | falló sbx o la VM, `sbx exec` salió con 125 o lo mató una señal, o un error no previsto |

- `command_exit_code`: el código de `sbx exec`, es decir, el de la orden. `null` si no se lanzó o la mató
  agent-sandbox (parada o límite del host).
- `git_branch` y `git_commit`: los de `HEAD` al empezar. No hay `git_commit_end` ni `commits`, tampoco con `--git rw`.
- `finished_at` y `duration_ms`: cuando acaba la orden, antes de borrar la VM.
- `error`: como en `run`, también con la nota de una VM que no se pudo borrar.

Al acabar, por stderr sale el estado, el código de la orden y el tiempo. El de una ejecución huérfana o parada sin
vigilante tiene los mismos campos, con `command_exit_code`, `git_branch` y `git_commit` a `null`.

## Códigos de salida

| Orden | Código | Cuándo |
|---|---|---|
| `run` | 0, 1, 3, 4, 5, 7 | El `exit_code` del estado final de `result.json` (tabla de [`result.json`](#resultjson)) |
| `run` | 2 | Error de uso: no hay ejecución |
| `run` | 6 | `busy`: otra ejecución ocupa el proyecto ([busy](#busy-6)) |
| `exec` | 0, 1, 3, 4, 5 | El `exit_code` de su `result.json` ([`exec`](#la-carpeta-de-resultados-de-exec)) |
| `exec` | 2, 6 | Error de uso y `busy`, como en `run` |
| `answer` | 0 | La respuesta quedó escrita |
| `answer` | 1 | No hay pregunta pendiente o ya estaba contestada, la ejecución ya acabó, otra vía contestó mientras tanto, Ctrl+C, la entrada se cerró o no se pudo escribir. No se escribe nada |
| `answer`, `status`, `stop` | 2 | Argumentos mal, o `<dir>` no es una carpeta de resultados (no existe, no es carpeta, no tiene un `status.json` válido) |
| `status` | 0 | La ejecución está en marcha o esperando una respuesta |
| `status` | el `exit_code` de la ejecución | Ya ha acabado (el de su `result.json`) |
| `status` | 5 | Era huérfana y se acaba de limpiar (`infra_error`), o dice `running` sin estar en el registro y su vigilante, de esta máquina, ya no vive |
| `stop` | 0 | La ejecución quedó parada o ya había acabado (cualquiera que fuera su estado) |
| `stop` | 1 | No se pudo señalar al vigilante (es de otro usuario) o se dejó de esperar con Ctrl+C (la parada sigue) |
| `stop` | 5 | Se cerró la ejecución pero no se pudo borrar su VM: su entrada queda para reintentarlo |
| `list` | 0 | Siempre |
| `setup`, `setup --check` | 0 | Ningún paso ha acabado en ✗: todo listo |
| `setup`, `setup --check` | 1 | Algún paso ha acabado en ✗ (un requisito, el daemon, el secreto `github`, el login de Claude, la plantilla...). Los avisos (`!`) y los restos de sandboxes que no se borran no cuentan ([setup](implementacion/setup.md#cómo-sale)). Con `--check`, cada ✗ va a stderr en una línea ([`setup --check`](implementacion/setup.md#setup---check)) |

`status` no tiene opción para esperar: no hay `status -f` ([ADR-06](ADR.md#adr-06--run-siempre-va-en-primer-plano)).
