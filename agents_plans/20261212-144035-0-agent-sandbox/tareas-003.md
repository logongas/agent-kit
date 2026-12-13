---
description: Preguntas del agente como ficheros en questions/ - se contestan en la terminal, con answer, con la orden de --answerer o escribiendo el fichero, gana la primera, --wait deja decidir al agente y el estado pasa a waiting_answer.
---

# Fase 3 · Preguntas

Al acabar, cuando Claude usa `AskUserQuestion`, la ejecución pasa a
`waiting_answer`, escribe `questions/NNN.question.json` y espera una
respuesta, que puede venir del `--answerer`, de la terminal, de
`agent-sandbox.sh answer <dir>` o de cualquier programa que escriba
`NNN.answer.json`. Gana la primera, y el agente sigue en la misma sesión.

Lee antes la sección «Preguntas» de la [especificación](especificacion.md),
la de preguntas en «Lo comprobado al planificar» de [tareas.md](tareas.md) y
las de preguntas y respuestas del [contrato](tareas/contrato.md). Las dudas
menores se deciden sin parar y se anotan.

- [✅] **Ficheros de preguntas y respuestas** (`questions.py`).
  - Escribir `questions/NNN.question.json` (numeración seguida desde `001`).
  - Leer y validar `NNN.answer.json` según el contrato.
  - Publicar una respuesta sin pisar: temporal + `os.link` + borrar el
    temporal, devolviendo si ganó o si ya estaba contestada.
  - Traducir la respuesta a lo que recibe Claude (`updatedInput.answers`) y
    el `wait_expired` a `deny` con el mensaje del contrato.
  - Tests unitarios:
    - numeración;
    - una respuesta válida y otras no válidas (`answers` que no casan con
      las preguntas, JSON roto, a medias en un temporal que no cuenta);
    - dos escritores a la vez (hilos o procesos): solo uno gana y el otro se
      entera;
    - sin `answered_by` cuenta como `file`.

- [✅] **Espera de la respuesta en el vigilante.**
  - Al llegar el `control_request` de `AskUserQuestion`:
    - `status.json` pasa a `waiting_answer` con `pending_question`;
    - se escribe el evento `question` en una lista que la fase 2 mete en
      `transcript.jsonl`, y su línea de progreso;
    - se espera.
  - Quién contesta, en este orden:
    1. si hay `--answerer`, se lanza en el host con `sh -c`, con el JSON de la
       pregunta por stdin y un límite de 5 minutos (se mata el grupo de
       procesos al vencer). Si acaba bien, se publica con `answerer`; si
       falla, se apunta en el progreso y se sigue;
    2. en la terminal (si stdin es una terminal): se enseñan las preguntas
       numeradas con sus opciones y se lee la respuesta. En las de selección
       múltiple se admiten varios números; siempre se puede escribir texto
       libre. Se publica con `human`;
    3. a la vez, se vigila la carpeta `questions/` (sondeo cada 0,5 s) por si
       la escribe `answer` u otro programa.
  - La primera respuesta publicada gana. Si la terminal estaba leyendo, dice
    que la pregunta ya está contestada (y por quién) y no escribe nada.
  - `--wait <s>` cuenta desde que aparece la pregunta, `--answerer`
    incluido. Al vencer, se publica una respuesta `wait_expired` (con
    `answers: []`, si no ha ganado otra antes) y se le dice al agente que
    decida.
  - `--timeout` sigue contando mientras se espera. `stop` y Ctrl+C funcionan
    también esperando.
  - Al contestar: evento `answer`, línea de progreso, respuesta a Claude por
    stdin, `status.json` a `running`. `waiting_ms` suma lo esperado y
    `questions` cuenta las preguntas.
  - Tests unitarios con el claude falso: contesta el answerer; el answerer
    falla y contesta un fichero; contesta un fichero mientras la «terminal»
    espera; vence `--wait`; vence `--timeout` esperando; Ctrl+C esperando.

- [✅] **`answer <dir>`.**
  - Lee `status.json` de `<dir>`: si no es una ejecución, código 2. Si no
    hay `pending_question` o ya está su `NNN.answer.json`, lo dice y sale con 1.
  - Si hay pregunta, la enseña como en la terminal del vigilante, recoge la
    respuesta y la publica con `human`. Si mientras tanto ha ganado otra, lo
    dice y sale con 1. Si la escribe, sale con 0.
  - Tests unitarios.

- [✅] **Tests de integración de la fase** (con `AGENT_SANDBOX_IT=1`):
  - un prompt que obliga a preguntar con dos opciones, con un `--answerer`
    que es un script de prueba que elige la segunda: el agente la usa (sale
    en `final_message`) y quedan `001.question.json`, `001.answer.json` con
    `answerer`, y los eventos `question`/`answer` en el transcript;
  - lo mismo sin answerer, contestando con `answer <dir>` desde otro proceso
    (stdin preparado);
  - con `--wait 5` y sin nadie que conteste: `wait_expired` y el agente sigue
    y acaba.

- [✅] **Comprobar que todo funciona.**
  - `python3 -m unittest discover -s agent-sandbox/tests` y
    `AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it`
    pasan.
  - A mano:
    - un `run` en primer plano con un prompt que pregunte, y contestar en la
      terminal;
    - otro contestando desde una segunda terminal con `answer`, y ver que la
      primera dice que ya está contestada;
    - otro escribiendo el fichero a mano con `mv -n`.
