---
description: Cómo transcript.py pasa la conversación nativa de Claude (sesión principal y subagentes) y la de OpenCode (su export y las sesiones hijas) a transcript.jsonl - qué sesión se lee (con --terminal, todas, con session_id en cada evento, y la respuesta final de la última), qué líneas o mensajes cuentan, se ignoran sin aviso o se saltan con aviso, cómo salen los eventos de cada tipo (en OpenCode, los estados de cada herramienta, los errores sin repetir y el orden de las herramientas en paralelo), el orden por fecha con subagent_start y subagent_end, cómo se mezclan los eventos question, answer y question_not_supported de las preguntas (extra_events) con la herramienta de preguntar del agente y de dónde salen tool_calls y subagents de result.json.
---

# El transcript normalizado

`/agent-sandbox/lib/agent_sandbox/transcript.py` lee la conversación que dejó `collect.py` en
`native/claude-projects/` y escribe `transcript.jsonl` con el formato del [contrato](../contrato.md#transcriptjsonl).
Lo que Claude escribe de verdad (cómo son sus líneas) está en
[comportamiento](../comportamiento.md#la-conversación-nativa-de-claude); aquí, qué se hace con ello. Con OpenCode, el
transcript sale de otra lectura con el mismo formato: [más abajo](#opencode).

`write_transcript(output, session_id)` lee y escribe (de forma atómica); `build_transcript(native_dir, session_id)`
lo mismo sin escribir. Los dos devuelven un `TranscriptResult` con los contadores. **No lanzan por una
conversación rara**; solo `write_transcript` lanza `OSError` si no puede escribir el fichero.

## Qué sesión se lee

La sesión principal es `native/claude-projects/<proyecto con guiones>/<session_id>.jsonl`. El `session_id` es el
que dio el agente (`system/init` o `result`); si no llegó (un `timeout` sin `init`), se toma el `.jsonl` de primer
nivel más reciente (con un aviso si hay más de uno). Con un `session_id` que no está entre los ficheros recogidos,
se avisa y no hay sesión; uno con una ruta dentro no se sigue. Sin sesión (el agente no llegó a arrancar, o no hay
nada recogido) el transcript queda **vacío** y no es un error.

Con `every_session` (`run --terminal`, [ADR-25](../ADR.md#adr-25--run---terminal-abre-el-tui-del-agente-y-deja-los-mismos-resultados)) no
se elige una: van todos los `.jsonl` de primer nivel, mezclados por fecha, y cada evento lleva `session_id`. La última,
que da el `session_id` de `result.json`, es la del `assistant` más reciente de su fichero principal; no vale el `mtime`
ni cuál empezó más tarde, porque `/resume` sigue en el fichero reanudado. Un fichero que no se puede abrir se avisa y
no tumba a los demás (su `Conversation` queda con `readable=False` y `Execution` lo anota en `error`). `TranscriptResult.conversations` da cada conversación (su fichero y los de sus subagentes), con
la última al final, que es lo que lee `claude_metrics.py` para las métricas ([terminal](terminal.md#las-métricas)).
`final_message` es el último `assistant_message` de la sesión principal de esa última conversación (sin contar los
`<synthetic>`). El `/clear` deja una línea `user` sin `origin` (`<command-name>/clear</command-name>…`) que sale como
`user_message`.

Los subagentes de la sesión están en `<session_id>/subagents/agent-<id>.jsonl`, con un `agent-<id>.meta.json`
(`agentType`, `description`, `toolUseId`). Cada fichero `agent-*.jsonl` es un subagente.

## De qué línea sale qué

Solo cuentan las líneas `user` y `assistant`:

- **Se ignoran sin aviso**: las de cualquier otro `type` (`attachment`, `queue-operation`, `session-owner`,
  `api-request*`, `data-flow-records`, `last-prompt`, `cost-state`, `system`... y los que no se conozcan: es
  contabilidad de Claude y puede cambiar de una versión a otra); un mensaje `user` con `isMeta`, con
  `isCompactSummary` o con un `origin.kind` que no es de la persona (los `<task-notification>` con que Claude avisa de
  que un subagente en segundo plano acabó); una línea repetida (mismo `uuid`); un bloque `thinking` vacío (que
  siempre llega vacío, solo con su `signature`) y los bloques de un tipo que no se conoce.
- **Se saltan y se cuentan** (`skipped_lines`, con un aviso por stderr al final): una línea que no es JSON o no es
  un objeto, sin `type`, con un `message` que no es un objeto, con un `content` que no es texto ni lista, un
  bloque del agente que no es un objeto, un `tool_use` sin `id` o sin nombre y un `tool_result` sin `tool_use_id`.
  Una línea mala no tumba a las demás.

Eventos que salen:

| Línea | Evento |
|---|---|
| `user` de la persona (texto, o bloques `text`) | `user_message` |
| `assistant`, bloque `text` | `assistant_message` (con el `model`) |
| `assistant`, bloque `thinking` con texto | `reasoning` |
| `assistant`, bloque `tool_use` (también `server_tool_use` y `mcp_tool_use`) | `tool_call` |
| `user` con bloque `tool_result` (o los de las herramientas del servidor, en una línea `assistant`) | `tool_result`: `is_error` es `bool` del campo y `output` es el texto completo; si el contenido es una lista de bloques, se aplana (texto unido por saltos de línea, `[imagen]` por una imagen) |
| `assistant` con `isApiErrorMessage` | `error` con el texto del mensaje sintético (o el campo `error`) |
| un subagente | `subagent_start` y `subagent_end`, con el `subagent_type` y la `description` de su `.meta.json` (`null` si no hay) |

Un `tool_result` sale aunque su `tool_call` no esté. Un mensaje `assistant` llega partido en una línea por bloque
(el mismo `message.id`); también se lee una línea con varios bloques.

## El orden

Los eventos de todos los ficheros se ordenan por fecha. Dentro de un fichero se respeta su orden aunque una
fecha vaya hacia atrás (la fecha de un evento nunca es menor que la del anterior de su fichero). `ts` es la del
evento nativo, en UTC y sin milésimas; si una línea no la trae, la de la línea anterior de su fichero o, si no hay,
la del momento de la lectura. `seq` va de 1 sin huecos.

Un subagente lleva `source: "subagent:<id>"` (el `agentId`) en todos sus eventos, y un `subagent_start` justo antes
del primero y un `subagent_end` justo después del último. Un subagente sin eventos se fecha con el momento en que la
sesión lanzó la llamada (`toolUseId`).

`build_transcript` y `write_transcript` admiten `extra_events`: eventos que no están en la conversación nativa
(`{"ts", "source", "type", "content"}`), que se mezclan por fecha. Son los `question` y `answer` que apunta el
[`Asker`](contestar.md) al preguntar y al contestar, con el `source` de quien preguntó. Sus fechas llevan fracción de
segundo para que queden en su sitio frente a los eventos de la conversación, que la traen en milésimas; al escribirlos,
`ts` va en segundos como el resto. A igual fecha van después de los de la sesión principal. Una pregunta sin contestar
(se paró la ejecución) se queda con su `question` y sin `answer`. El `tool_call` de `AskUserQuestion` sigue estando
en la conversación nativa y se cuenta en `tool_calls`.

## De dónde salen `tool_calls` y `subagents`

Del mismo recuento: `tool_calls` cuenta los `tool_call` por nombre, también los de los subagentes y la propia
llamada `Agent` que los lanza; `subagents` es el número de ficheros `agent-*.jsonl`. Cuándo valen `null`, `{}` o `0`,
en [contrato](../contrato.md#resultjson).

Quien decide si se escribe es [`Execution`](execution.md): solo con la conversación recogida; si la recogida falló
y no se encontró ninguna sesión, no se escribe el transcript (uno vacío diría «no pasó nada») y se borra el que
hubiera.

## OpenCode

`build_opencode_transcript(conv)` y `write_opencode_transcript(output, conv)` hacen lo mismo con la conversación de OpenCode: `conv`
es la `opencode_native.Conversation` que lee `load_conversation` de `native/` ([opencode-resultado](opencode-resultado.md)), con
la sesión principal y sus hijas. Los mensajes, sus partes y los estados de las herramientas están en
[comportamiento](../comportamiento.md#cómo-se-habla-con-la-api). Mismas garantías: no lanza por una conversación rara (solo
`write_*` lanza `OSError` si no puede escribir) y sin sesión el transcript queda vacío. El orden, los `seq`, la mezcla de
`extra_events` y los contadores son los de arriba.

| Mensaje de OpenCode | Evento |
|---|---|
| `user` | `user_message` |
| `assistant`, parte `text` | `assistant_message` (con el `model` como `proveedor/modelo`) |
| `assistant`, parte `reasoning` con texto | `reasoning`. Sin texto (a veces solo trae el blob cifrado `native`), nada: el blob queda solo en `native/` |
| `assistant`, parte `tool` | `tool_call` (con la `input` de su `state`) y, si la herramienta acabó, `tool_result` |
| `assistant` con `error`, o `idle` con `error` | `error` con `tipo: mensaje` |
| `synthetic`, `system`, `skill`, `shell`, `compaction`, `*-switched`, el `idle` sin error y los tipos que no se conozcan | ninguno |

- **El resultado de una herramienta** sale de su `state`. Con `completed`, `is_error` es `false` y el `output` son las partes de
  su `content` unidas por saltos de línea (una parte `file` se representa por su `uri`). Con `error`, `is_error` es `true` y el
  `output` es el mensaje de su `error`. Con `running` o `streaming` (la herramienta no llegó a acabar) solo hay `tool_call`, y
  si su `input` llegó como el texto que se lleva escrito mientras el modelo lo genera, se lee como JSON si se puede.
- **Los errores no se repiten**: un `idle` de un fallo trae el mismo `error` que el mensaje del asistente, y sale una sola
  vez, por texto. Un fallo sin mensaje del asistente (un modelo que no existe) sale solo del `idle`.
- **Fechas.** El `ts` es el `time.created` del mensaje (en milisegundos) en UTC con `Z`; dentro de un mensaje cada parte usa
  sus propias fechas. Como OpenCode ejecuta herramientas en paralelo dentro de un mismo mensaje, los eventos de un mensaje se
  ordenan por fecha: salen primero las llamadas y luego sus resultados, como en Claude. La fecha de un evento nunca va hacia
  atrás dentro de su sesión.
- **Subagentes: son las sesiones hijas.** Todos sus eventos llevan `source: "subagent:<id de su sesión>"`, con un
  `subagent_start` justo antes del primero y un `subagent_end` justo después del último de sus mensajes (el `idle` incluido). El
  `subagent_type` y la `description` salen de la llamada a la herramienta `subagent` de la principal (`input.agent` e
  `input.description`) o, si falta, del mensaje `synthetic` con que avisó de que acabó y, para la descripción, del título de la
  sesión hija. Una hija sin mensajes se fecha con el momento en que se lanzó. El id de la hija sale de la `metadata.sessionID`
  del resultado de la llamada o, si no, del texto. `subagents` de `result.json` es el número de sesiones hijas.
- **Preguntas.** Los `question` y `answer` del `Asker` (`extra_events`) se mezclan por fecha y **no se funden** con la
  herramienta `question` del agente, que sigue como `tool_call` y `tool_result` y cuenta en `tool_calls`. El orden queda
  `tool_call`, `question`, `answer`, `tool_result`. Los `question_not_supported` ([opencode-preguntas](opencode-preguntas.md#si-la-api-de-forms-no-existe))
  se mezclan igual, con la llamada a `question` que sí hubo.
- **Se salta y se cuenta** (`skipped_lines`, con un aviso al final): un mensaje que no es un objeto o no tiene `type`, un
  `assistant` cuyo `content` no es una lista, una parte que no es un objeto y una herramienta sin `id` o sin nombre.
- `tool_calls` cuenta las llamadas por nombre (`shell`, `write`, `question`, `subagent`…), también las de los subagentes y la
  propia llamada `subagent` que los lanza.

Con `--terminal` (`conv.every_session`, de `load_every_session`) van todas las sesiones principales mezcladas por fecha, cada
evento con su `session_id` (en un subagente, el de la principal de la que cuelga), y `session_id` del resultado es el de la
última.
