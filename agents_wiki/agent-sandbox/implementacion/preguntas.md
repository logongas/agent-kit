---
description: Cómo questions.py (neutro respecto al agente) maneja los ficheros de questions/ - la API (write_question, read_answer con su AnswerRead, publish_answer con WON, LOST y BLOCKED, quarantine_invalid, validate_answer, build_answer, expired_answer, parse_answerer_output, claude_response y pending_question), la numeración (seguida entre los dos prompts de --then-prompt), qué hace con un fichero de respuesta no válido (se ignora con motivo, se aparta a .invalid-* si tiene más de 2 s o bloquea si es reciente) y qué hace si el sistema de ficheros no admite enlaces duros.
---

# Los ficheros de preguntas y respuestas

`/agent-sandbox/lib/agent_sandbox/questions.py` es lo único que toca los ficheros de `questions/`: no lanza procesos ni
habla con ningún agente (solo usa `claude.allow` y `claude.deny` para armar lo que se le contesta a Claude; la respuesta a OpenCode
la arma `opencode.form_answer`, [opencode-preguntas](opencode-preguntas.md#cómo-se-contesta)). Cómo son los ficheros,
cuándo vale una respuesta y cómo la escribe quien lo hace a mano, en [contrato](../contrato.md#questions); por qué es
así, en [ADR-08](../ADR.md#adr-08--las-preguntas-son-ficheros-y-gana-la-primera-respuesta); quién espera y contesta,
en [contestar](contestar.md). Aquí, cómo se hace.

## Numeración

`next_number(qdir)` es el mayor número que haya (de `NNN.question.json` o de `NNN.answer.json`) más uno, o 1 si no
hay ninguno. `list_ids(qdir, kind)` lista los ids de `question` o de `answer` en orden. Los dos miran solo nombres
exactamente `NNN.question.json` o `NNN.answer.json` (`NNN` son tres cifras o más): los temporales
(`.001.answer.json.tmp-…`) y los apartados (`.invalid-…`) no cuentan.

Con `--then-prompt`, cada prompt tiene su propio `Asker`, pero la carpeta es la misma: como el número sale de lo que hay en
ella, las preguntas del segundo siguen a las del primero. Los contadores de los dos `Asker` los suma `Execution`
([execution](execution.md#con-dos-prompts)).

## La pregunta

- `write_question(qdir, tool_input, source)`: normaliza la entrada de `AskUserQuestion` (`normalize_questions`),
  crea `qdir` si falta y escribe `NNN.question.json` de forma atómica; devuelve su contenido. Lanza
  `InvalidQuestion` (y no escribe nada) si no hay preguntas o una no tiene texto; las opciones sin etiqueta también
  son inválidas.
- `pending_question(qdir)`: la pregunta más antigua sin respuesta **válida**, o `None`. Una pregunta con un fichero
  de respuesta no válido sigue pendiente, y una pregunta ilegible se salta. Es lo que usa
  [`answer`](contestar.md#answer-dir) para saber qué contestar: lee del disco y no depende de `status.json`.

## Leer y validar una respuesta

- `validate_answer(data, question)` comprueba una respuesta ya leída contra su pregunta (las reglas, en
  [contrato](../contrato.md#questions)) y la devuelve normalizada: `answered_by` en `file` si falta, `answered_at`
  en `None` si falta, `selected` en `[]` si es `null`. Lanza `InvalidAnswer`, con el motivo en español.
- `build_answer(question, answers, answered_by)` arma la respuesta completa con lo que pone agent-sandbox (`id`,
  `answered_at` y quién contesta) y la valida. `expired_answer(question)` es la `wait_expired` (con `answers: []`).
  `parse_answerer_output(texto, question)` hace lo mismo con lo que escribió la orden de `--answerer`.
- `read_answer(qdir, number)` mira `NNN.answer.json` y **no cambia nada**. Devuelve un `AnswerRead` con un `state`:
  `MISSING` (no hay fichero), `VALID` (con la respuesta normalizada en `answer`) o `INVALID` (con el `reason`: vacío,
  JSON roto, no UTF-8, `answers` que no casan...). `signature` es `(mtime_ns, tamaño)` del fichero: quien vigila
  avisa una sola vez de cada fichero no válido.

## Publicar sin pisar

`publish_answer(qdir, number, answer)` valida la respuesta (si no vale, `InvalidAnswer` y no escribe nada), rellena
`answered_at` si falta y sigue el protocolo del contrato: escribe un temporal `.NNN.answer.json.tmp-<pid>-<azar>` con
`fsync`, lo enlaza como `NNN.answer.json` con `os.link` (que no pisa un fichero que existe) y borra el temporal.
Devuelve un `PublishResult` con un `state`:

- `WON`: la respuesta quedó escrita.
- `LOST`: ya había una respuesta válida; no se escribe nada y `answer` y `answered_by` dicen cuál era.
- `BLOCKED`: hay un fichero no válido demasiado reciente para apartarlo (`reason` dice por qué); quien publica
  reintenta más tarde.

Es seguro entre hilos y entre procesos: quien la escribe a mano con `mv -n` y quien llama a `publish_answer` se
enteran el uno del otro.

**Un fichero no válido en medio.** Como `os.link` no pisa, un `NNN.answer.json` malo bloquearía la pregunta para
siempre. `quarantine_invalid(qdir, number)` lo aparta a `NNN.answer.json.invalid-<azar>` (con `os.rename`: es el
único sitio donde se renombra, y sobre un fichero malo) y `publish_answer` lo llama cuando se lo encuentra, pero solo
si tiene más de `INVALID_GRACE_S` (2 s) de antigüedad: uno más reciente puede estar escribiéndose a medias. Si al
apartarlo resulta que lo movido era válido (alguien lo cambió justo en medio), lo devuelve a su sitio. `read_answer`
nunca aparta nada.

**Sin enlaces duros.** Si `os.link` falla con `ENOTSUP`, `EOPNOTSUPP`, `ENOSYS`, `EPERM`, `EXDEV`, `EMLINK` o
`EACCES` (el sistema de ficheros no los admite), `publish_answer` crea el final con `O_CREAT|O_EXCL` y escribe en él.
Sigue sin pisar nunca, pero ya no es atómico: un lector podría ver el fichero a medias unos instantes. Por eso un
fichero ilegible reciente no se aparta (queda `BLOCKED`, y se vuelve a mirar). Cualquier otro error de `os.link` se
propaga (con el temporal borrado).

## Lo que recibe el agente

Con Claude: `claude_answers(answer)` da `{"<question>": "<respuesta>"}` y `claude_response(tool_input, answer)` la respuesta
interior a un `can_use_tool` de `AskUserQuestion`: `claude.allow({**entrada, "answers": …})`, partiendo de la entrada
original, o, con `wait_expired`, `claude.deny(WAIT_EXPIRED_MESSAGE)`. El texto de cada pregunta son las etiquetas
separadas por `, `, el texto libre, o `<etiquetas>, <texto>` con las dos cosas. Lo manda al agente
[el `Asker`](contestar.md) con `Runner.send_control_response`. Con OpenCode no se usa esto: cada campo del form recibe un string
o, en un multiselect, un array.
