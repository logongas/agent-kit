---
description: Cómo preguntan los agentes de OpenCode y cómo se contestan - el form con metadata.kind question (por el evento form.created y por un sondeo de GET /api/form cada 1,5 s sin duplicar por id), su traducción a NNN.question.json (parse_form y FormRef), la respuesta por tipo de campo (un string, o un array en los multiselect), wait_expired como texto libre sin cancelar el form, el 409 como éxito, los reintentos y el último recurso de cancelar el form, y qué pasa si la API de forms no existe (questions_supported false y el evento question_not_supported), y qué se hace con --no-ask.
---

# Las preguntas de OpenCode

OpenCode pregunta con su herramienta `question`, que crea un **form** en el servidor y deja la sesión esperando. Las
preguntas siguen el mismo camino que las de Claude: son ficheros de `questions/`, las atiende el `Asker`
([contestar](contestar.md)) y gana la primera respuesta publicada ([preguntas](preguntas.md)). Lo que es de OpenCode está en
`opencode.py` (`parse_form`, `form_answer`) y en `opencode_runner.py`, que le da al `Asker` lo que es de cada agente
(`question_origin`, `deliver_answer` y `reject_question`). Cómo es un form y cómo responde la API, en
[comportamiento](../comportamiento.md#las-preguntas-forms); por qué se contesta como se contesta, en
[ADR-13](../ADR.md#adr-13--las-preguntas-de-opencode-se-contestan-siempre-y-cancelar-el-form-es-el-último-recurso).

## Cómo llega la pregunta

`_on_form` recibe un form de dos sitios y lo atiende **una sola vez** (por su `id`, `_forms_seen`):

- el evento `form.created` de los eventos en vivo;
- un sondeo de `GET /api/form` cada 1,5 s (`FORM_POLL_S`, otro hilo), por si se perdió el evento (una reconexión del SSE no
  reenvía lo perdido).

Solo cuentan los forms con `metadata.kind == "question"`; los demás se ignoran. Una pregunta de la sesión principal es
`source: "main"`; la de una sesión hija sería `subagent:<id de la sesión>`, como los demás eventos de un subagente (los
subagentes de OpenCode tienen la herramienta `question` denegada, así que en la práctica solo pregunta la principal).

## Con `--no-ask`

El form no llega al `Asker`. `_on_form` lo anota como pregunta que no se pudo hacer (`_unsupported_reply`:
`! --no-ask: no se puede preguntar`, `questions_supported: false` y un evento `question_not_supported` en el
transcript) y lo contesta con el texto de «decide tú» (`reject_question`), sin cancelarlo
([ADR-20](../ADR.md#adr-20--con---no-ask-toda-pregunta-se-rechaza-y-decide-el-agente)). El agente sigue teniendo su
herramienta `question`.

## De form a `NNN.question.json`

`opencode.parse_form` devuelve la entrada con la forma de `AskUserQuestion` y un `FormRef` (la sesión, el id del form, la
clave de cada campo y cuáles son de selección múltiple). **Un form es una pregunta de agent-sandbox** (un solo
`NNN.question.json`) con tantas preguntas como campos tenga:

| Campo del form | Pregunta del contrato |
|---|---|
| `description` (o `title` si falta) | `question` |
| `title` | `header` |
| `type == "multiselect"` | `multiSelect: true` |
| `options[].label` (o `value`) y `options[].description` | `options[].label` y `.description` |

`custom` es `true` siempre en OpenCode, así que el texto libre siempre vale, como en el contrato. Un campo sin clave se salta;
sin ningún campo, no hay preguntas y `write_question` la rechaza (se contesta «decide tú», ver abajo).

## Cómo se contesta

`opencode.form_answer` arma el `answer` de `POST /api/session/<id>/form/<formID>/reply` (`{"q0": …, "q1": …}`) desde la
respuesta ya publicada, **según el tipo de cada campo**, porque la API lo exige:

- **Selección única**: un string. La etiqueta elegida o el texto libre; si hay las dos cosas, `<etiqueta>, <texto>`.
- **Selección múltiple**: un **array** de strings (las etiquetas elegidas y el texto libre, si hay). Un string suelto da 400.
  Es distinto de Claude, que recibe las etiquetas unidas por `, `.
- Un campo sin respuesta recibe el texto de «decide tú» (el mismo `WAIT_EXPIRED_MESSAGE` de Claude).

**`wait_expired`** (vence `--wait` y nadie contesta) y una pregunta que no se puede atender (`reject_question`) se contestan con
ese texto de «decide tú» **como respuesta libre de cada campo** (en un multiselect, `[texto]`) y **no se cancela el form**:
cancelarlo terminaría el turno entero del agente.

El `POST` va en un hilo (una petición son unos 0,5 s y el bucle del runner no se bloquea). Qué pasa con el resultado
(`_reply_form`):

1. Un **409** (el form ya estaba contestado) es un éxito silencioso: se dice «OpenCode ya tenía contestada la pregunta» y no se
   repite.
2. Un fallo se **reintenta** 3 veces, con 1 s de espera.
3. Si siguen fallando, un último intento con el texto de «decide tú». Si ese pasa, el agente sigue pero **su respuesta real se
   perdió**: queda como pregunta que no se pudo hacer (`questions_supported: false`, `! … no se pudo entregar la respuesta…`).
4. Si tampoco, `questions_supported: false` y se **cancela el form** (`DELETE`): termina el turno, y la ejecución acaba `failed`
   (una sesión interrumpida sin que lo pida agent-sandbox es un fallo), pero es mejor que dejarla esperando una respuesta que no
   puede llegar.

## Si la API de forms no existe

Antes de crear la sesión se prueba `GET /api/form` (`_probe_forms`). Solo un **404, 405 o 501** significa «esto no existe aquí»;
cualquier otro fallo es un error normal de la API. Si no existe:

- `questions_supported` pasa a `false` (una sola vez, con la línea `! El agente no admite preguntas (…): decide él.`) y deja de
  sondearse `GET /api/form`;
- lo que el agente habría preguntado se toma de su llamada a la herramienta `question` (`session.tool.called`, con
  `opencode.tool_questions`) y queda como evento **`question_not_supported`** del transcript, con las `questions` y la
  `decision`, que se rellena con el primer texto que dice el agente después (`session.text.ended` de esa sesión), o `null` si
  no llega ninguno;
- un form que apareciera después de declarar que no se admiten preguntas solo recibe el «decide tú», con su evento.

El mismo `questions_supported: false` y el mismo evento salen cuando una respuesta no se pudo entregar (pasos 3 y 4 de arriba).

## Lo que cuenta `result.json`

`questions` cuenta solo las preguntas de las que se escribió `NNN.question.json` (las `question_not_supported` no cuentan, no
tienen fichero) y `questions_supported` es `false` solo en los casos de arriba, `--no-ask` incluido si el agente preguntó
(con Claude vale siempre `true`).
