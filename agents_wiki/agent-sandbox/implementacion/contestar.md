---
description: Quién contesta una pregunta del agente (de Claude o de OpenCode) y cómo se espera - el Asker del Runner, que no sabe de qué agente es (question_origin, deliver_answer y reject_question los da cada runner; questions_supported, mark_unsupported y note_unsupported) (las tres vías, el answerer primero con su límite de 5 min y su grupo de procesos, la persona en la terminal y los ficheros siempre sondeados desde tick), --wait y wait_expired, varias preguntas a la vez, parar esperando, human.py (cómo se enseña y se lee) y la orden answer con sus códigos de salida, y --no-ask, que no deja preguntar.
---

# Quién contesta una pregunta

Cuando Claude usa `AskUserQuestion` (o OpenCode crea un form de pregunta), el vigilante no la deniega ni la contesta él: se la
pasa al `Asker` (`/agent-sandbox/lib/agent_sandbox/asking.py`), que deja la pregunta esperando y contesta al agente cuando llega una
respuesta. Los ficheros están en [preguntas](preguntas.md) y el formato, en [contrato](../contrato.md#questions);
el porqué de que sea así, en [ADR-08](../ADR.md#adr-08--las-preguntas-son-ficheros-y-gana-la-primera-respuesta).

## Con `--no-ask`

Nadie contesta porque la pregunta no llega al `Asker`: no hay `NNN.question.json`, ni answerer, ni terminal, ni espera,
y `status.json` no pasa por `waiting_answer`. El agente recibe al momento el «decide tú»
([ADR-20](../ADR.md#adr-20--con---no-ask-toda-pregunta-se-rechaza-y-decide-el-agente)). Lo hace cada vigilante: el de
Claude en `handle_control_request` ([claude](claude.md)) y el de OpenCode al llegar el form
([opencode-preguntas](opencode-preguntas.md#con---no-ask)). No se admite con `--answerer` ni con `--wait`.

## El `Asker`

`Runner.asker` (`asking.Asker`) recibe cada `control_request` de `AskUserQuestion` (en OpenCode, cada form de pregunta) en
`ask()` y, en cada vuelta del bucle del runner (cada 0,2 s), la palabra en `tick()`. El bucle **nunca se bloquea**: lo que tarda (la orden de
`--answerer`, la lectura de la terminal) va en hilos daemon `agent-sandbox-answerer-NNN` y
`agent-sandbox-terminal-NNN`; todo lo demás (leer las respuestas, vencer `--wait`, escribir `status.json` y contestar
a Claude) lo hace el hilo del runner, en `tick`.

**Lo que es de cada agente.** El `Asker` no sabe de qué agente es: se lo pide al runner (`Runner` para Claude,
`OpenCodeRunner` para OpenCode; [claude](claude.md#lo-que-es-de-cada-agente)).

- `question_origin(tool_use_id)`: quién preguntó, para el `source` y el origen de la línea de progreso.
- `deliver_answer(request_id, tool_input, answer)`: cómo se da la respuesta al agente. En Claude, por stdin; en OpenCode, un
  `POST` al form ([opencode-preguntas](opencode-preguntas.md#cómo-se-contesta)).
- `reject_question(request_id)`: cómo se le dice «decide tú» cuando no se puede atender.
- El `request_id` y el `tool_use_id` que recibe `ask(request_id, tool_input, tool_use_id)` son opacos para el `Asker`: se los
  devuelve al runner tal cual.

Además lleva `questions_supported` (`true`; solo OpenCode lo pone a `false` con `mark_unsupported(motivo)`, que lo dice una sola
vez en el progreso) y `note_unsupported(source, questions)`, que anota lo que el agente habría preguntado como evento
`question_not_supported` y devuelve su `content` para que quien lo anota rellene `decision`.

**`ask()`**, para cada pregunta:

1. Escribe `questions/NNN.question.json` con el `source` (`main`, o `subagent:<id>` si lo pidió un subagente, que el
   `ProgressFormatter` sabe por el `tool_use_id`). Si la entrada no tiene preguntas válidas o no se puede escribir el
   fichero, contesta al instante con el «decide tú» (`reject_question`) y deja la línea `! No se puede atender la pregunta
   (motivo): decide el agente.`; la pregunta no cuenta.
2. Apunta el evento `question`, la línea `? Pregunta NNN: <texto de la primera>` (con el origen de quien preguntó) y
   pone `status.json` en `waiting_answer` con `pending_question` = la más antigua sin contestar.
3. Si hay `--answerer`, lanza su hilo; luego da paso a la terminal si le toca.

Una pregunta nueva con otra ya pendiente no hace nada especial: cada una lleva su número, su answerer y su `--wait`
(ver [más abajo](#varias-preguntas-a-la-vez)). Si se está cerrando o ya se pidió parar, `ask()` no hace nada.

**Cuando una pregunta se contesta** (`tick` lee el fichero publicado, lo haya escrito quien lo haya escrito): evento
`answer`, línea `✓ Respuesta NNN (quién): …`, la respuesta al agente (`deliver_answer`) y `status.json` de vuelta a `running`
(o a `waiting_answer` con la siguiente, si quedan).

`Runner` guarda `terminal` (dónde se escribe, con `write_terminal` bajo un cerrojo para que el progreso y la pregunta
numerada no se mezclen), `terminal_input` (quien lee a la persona) y, para los tests, `answerer_timeout_s` y
`question_poll_s`.

## Las tres vías

La primera respuesta **publicada** gana ([`publish_answer`](preguntas.md#publicar-sin-pisar)); las demás se enteran.

1. **`--answerer`.** Un hilo lanza la orden con `sh -c` en el host: con el entorno heredado, la carpeta del proyecto
   como directorio de trabajo, en su propia sesión (`start_new_session=True`) y con el `NNN.question.json` tal cual
   por stdin. Lee `{"answers": […]}` de stdout. Tiene un límite fijo de 300 s (`ANSWERER_TIMEOUT_S`). Al vencer, al
   contestarse la pregunta por otra vía o al cerrarse el `Asker`, **se mata su grupo de procesos entero**: SIGTERM y,
   a los 2 s, SIGKILL (y se barre lo que quede del grupo). Falla si sale con un código distinto de 0, escribe un JSON
   no válido o unas `answers` que no casan, se pasa del límite o no se puede lanzar. Entonces la pregunta sigue
   pendiente para la persona y los ficheros, y sale `! El answerer no ha contestado la pregunta 001 (<motivo>): sigue
   pendiente.` Si acabó por su cuenta, su stderr completo va a `native/answerer-NNN.stderr.log` y la primera línea
   (100 caracteres como mucho) al motivo. Un answerer cancelado porque otra vía ya contestó no es un fallo y no deja
   línea.
2. **La persona en la terminal**, si `terminal_input` es una terminal (`human.default_reader()`: solo si `stdin` es un
   tty). Cuando no hay answerer, o este ya ha fallado, un hilo enseña la pregunta ([human.py](#la-terminal)), lee la
   respuesta y la publica como `human`. La terminal atiende **de una en una**: la pregunta más antigua que le toque
   (sin answerer o con el answerer ya fallado) y, al acabar, la siguiente. Si publica y pierde, o si otra vía
   contesta mientras ella espera, escribe `La pregunta 001 ya está contestada (<quién>): no se escribe tu respuesta.`
   y no escribe nada. Si la entrada se cierra (EOF) o falla, avisa y la pregunta se queda para `answer` o un fichero.
3. **Los ficheros.** Siempre vigilados: `tick` lee `questions/NNN.answer.json` de cada pregunta pendiente cada 0,5 s
   (`POLL_S`; enseguida si una vía propia acaba de publicar). Así contestan `answer`, otro programa o una persona con
   `mv -n`. Un fichero no válido se anota una vez (`! La respuesta 001 no vale (motivo): se sigue esperando.`) y se
   sigue esperando.

Las vías propias publican con reintentos (8 veces, cada 0,5 s) si hay un fichero no válido y reciente en medio. Sin
terminal ni answerer, se espera un fichero (o `--wait`).

## `--wait`

Se cuenta desde que aparece la pregunta, con el answerer incluido. Al vencer, `tick` publica una respuesta
`wait_expired` (con `answers: []`): si en ese momento ya había otra, vale esa. El agente recibe el «decide tú» (en Claude un
`deny`; en OpenCode, ese texto como respuesta libre del form, [ADR-13](../ADR.md#adr-13--las-preguntas-de-opencode-se-contestan-siempre-y-cancelar-el-form-es-el-último-recurso)); la terminal, si estaba preguntando, dice `Se acabó el tiempo de espera (--wait N s): la pregunta 001 la decide
el agente.` Si un fichero no válido reciente impide publicar, reintenta cada 0,5 s. Sin `--wait` se espera sin
límite, hasta `--timeout` o parar.

## Varias preguntas a la vez

Varios subagentes pueden preguntar a la vez. Cada pregunta tiene su `NNN`, su answerer y su `--wait`; todas están
pendientes a la vez y se contestan en el orden en que lleguen sus respuestas, no el de las preguntas.
`pending_question` de `status.json` es la más antigua sin contestar. El `waiting_ms` de `result.json` es la unión de
los intervalos con alguna pregunta sin contestar (no se cuenta dos veces el tiempo en que hay dos); `questions` son
las preguntas que se escribieron.

## Parar mientras se espera

`close()` se llama al acabar el runner, sea por el `result`, una parada, el límite del host o el agente muerto: cancela
todo (mata los answerers y sus grupos, despierta a la terminal) y espera a los hilos, así que no queda nada vivo ni
colgado. Por eso `stop`, Ctrl+C, SIGTERM y `--timeout` funcionan esperando: la pregunta se queda sin respuesta
(`NNN.question.json` sin `NNN.answer.json`, y el `question` sin `answer` en el transcript) y `waiting_ms` cuenta lo
esperado. `--timeout` sigue contando mientras se espera.

`close()` espera a los hilos de **todos** los answerers que se lanzaron (`Asker._answerer_threads`), no solo a los de las
preguntas pendientes: una pregunta ya contestada sale de `pending`, pero el hilo de su answerer puede seguir vivo
matando a la orden (con `--wait`, que contesta mientras el answerer sigue, o un answerer que ignora SIGTERM y tarda en
morir). Si no se esperara, el runner acabaría con un hilo `agent-sandbox-answerer-NNN` vivo, un fallo intermitente que solo
salía con la máquina cargada. Cada hilo se espera como mucho `JOIN_S` (5 s).

## Lo que se queda para quien lanza

`Execution` lee del `Asker` cuatro cosas: `events` (los eventos `question`, `answer` y `question_not_supported`, que van a
`write_transcript` o `write_opencode_transcript` (`extra_events=…`); llevan la hora **con fracción de segundo** para ordenarlos bien contra la
conversación nativa y `transcript.py` los escribe sin ella), `count` (para `questions`: solo las preguntas con fichero), `waiting_ms` y
`questions_supported`.

## La terminal

`/agent-sandbox/lib/agent_sandbox/human.py` enseña una pregunta y lee la respuesta; lo usan el `Asker` y `answer`, así que
la persona ve lo mismo en las dos. No escribe ficheros.

- **Enseñar.** Una cabecera `Pregunta 001 (main) del agente:` y, por cada pregunta del fichero, `[header] texto` (con
  `(1 de 2)` si hay varias) y sus opciones numeradas `  1) etiqueta - descripción`. Antes de leer, el prompt:
  `Elige un número o escribe tu respuesta: `, con «uno o varios números (separados por espacios)» si es de selección
  múltiple, o `Escribe tu respuesta: ` si no tiene opciones.
- **Leer.** `StdinReader` lee del descriptor con `select` y `os.read` cada 0,2 s, con su propio búfer, así que se puede
  cancelar (el `Event` de la pregunta) y no deja un hilo bloqueado al acabar. Una entrada cerrada lanza `EOFError`.
- **Qué vale** (`parse_reply`):
  - un número de la lista es esa opción; en las de selección múltiple, varios separados por espacios, comas o `;`
    (`1 3`, `1,3`);
  - escribir la etiqueta exacta de una opción (sin distinguir mayúsculas) equivale a elegirla;
  - cualquier otra cosa es texto libre (`text`, sin opciones). Sin opciones, un número es texto;
  - una lista de números que no vale (uno que no existe, o varios en una pregunta de una sola opción) **no** se toma
    como texto: se dice qué pasa y se vuelve a preguntar. Una línea vacía también.

## `answer <dir>`

`/agent-sandbox/lib/agent_sandbox/answering.py`. Contesta, desde otra terminal, la pregunta pendiente de una ejecución:
`status.load_status(<dir>)` valida que sea una carpeta de resultados, la enseña como el vigilante, lee la respuesta de
la entrada estándar (también si no es una terminal, para poder preparar la entrada) y la publica como `human`.

| Código | Cuándo |
|---|---|
| 0 | La respuesta quedó escrita |
| 1 | No hay pregunta pendiente; la ejecución ya acabó; otra vía contestó mientras tanto; Ctrl+C; la entrada se cerró antes de acabar; o no se pudo escribir. En ningún caso se escribe nada |
| 2 | Argumentos mal, o `<dir>` no existe, no es una carpeta, no tiene `status.json`, este no se puede leer o no trae `schema_version` y `state` (`UsageError`) |

- **Qué pregunta.** La más antigua sin respuesta válida de `questions/` (`questions.pending_question`), aunque
  `status.json` vaya un instante desfasado (se escribe después de la pregunta y de la respuesta). Con varias pendientes
  a la vez, cada `answer` contesta la más antigua: para la siguiente se lanza otra vez. Si la ejecución está en un
  estado final no hay nada que contestar, aunque quede una pregunta sin respuesta (se quedó así al pararla): sale
  con 1.
- **Mientras se escribe.** Un hilo sondea cada 0,5 s la carpeta `questions/` y `status.json`. Si otra vía contesta
  (la terminal de `run`, el answerer, un fichero, `--wait`) o la ejecución acaba, cancela la lectura, dice quién
  ganó (`La pregunta 001 ya está contestada (human): no se escribe tu respuesta.`) y sale con 1 sin escribir. Un
  fichero no válido de otro no la cancela.
- **Cancelar.** Ctrl+C dice `Cancelado: no se ha escrito la respuesta 001.` y sale con 1 (no con 4: aquí no hay
  ejecución que parar); EOF dice `Se cerró la entrada antes de contestar…` y también 1. Sin entrada estándar,
  1.
- **Publicar.** Con los mismos reintentos que el vigilante (8 × 0,5 s) si hay un fichero no válido reciente en medio.
- **Salida.** La pregunta y lo que se escribe a la persona van por stdout; los avisos de que no se ha escrito nada, por
  stderr.
- **Lo que no mira:** si el vigilante de la ejecución ha muerto sin acabar (una ejecución huérfana), `answer` lo
  ignora y contesta igual que si siguiera vivo: no consulta el registro ni limpia nada. Quien limpia las huérfanas
  es `status`, `stop`, `list` o el siguiente `run` ([registro](registro.md#huérfanas)).
