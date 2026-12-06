---
description: Qué hay que respetar al tocar la vuelta de respuesta (IssueBranchExists antes del Fetch y nunca un error del clon por «no existe», el fallo de varias carpetas de planes aplazado hasta leer la ronda, el título de Pendiente en Go, el sandbox solo con Pendiente y dropBox con error, sin compensar tras subir o publicar, toda ronda por openRound, roundURL puesto por respond y vaciado con el primer efecto en GitHub, casillas con Checked)
---

# La vuelta de respuesta

`respond` ([`respond.go`](/software-factory/engine/internal/factory/respond.go)) es la vuelta de un
issue en Respondido: lee la última ronda, aplica la respuesta de la persona y acaba en `Pendiente`,
`Humano`, el cierre o el descarte. Las reglas de git de la rama del issue (`HasCommit` antes de
`IsAncestor`, `checkConflict`) están en
[`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md); el cierre y el
descarte, en [cierre-y-descarte.md](cierre-y-descarte.md).

## Reglas al tocar la vuelta de respuesta

- **El orden de `respond`** es `IssueBranchExists(issue-N)` dentro de `infra` → `Fetch` → la
  carpeta, solo si existe `issue-N` → `readRound` → el cierre o descarte cortado → `roundProblem`
  (ADR-08 de [ADR.md](ADR.md)). Si `issue-N` existe lo dice GitHub: **nunca se toma un error del
  clon por «la rama no existe»**. Un error del clon es un fallo o infraestructura, nunca una
  «Respuesta no recogida».
- **La carpeta se calcula en su sitio, pero su fallo de «varias carpetas de planes» se aplaza hasta
  leer la ronda** (ADR-20): `respond` guarda ese `*infra.Failure` y solo lo tolera si la última ronda es
  `fallos` y vale; con cualquier otra (`dudas`, `cerrar`, `conflictos` o una inválida) lo devuelve
  como antes, sin lanzar nada. Un error de la carpeta que no sea ese `*infra.Failure` falla enseguida.
  Tolerado, `t.folder` queda `""` y `t.folderFail` guarda el fallo:
  - `discard` lo admite (`ClosedBlock` acepta `""`), y «Reintentar» y «Falta algo en tu respuesta»
    no usan la carpeta;
  - `pushedClose` devuelve `t.folderFail` si hay un `feat(#N)` posterior a la ronda `cerrar`: sin
    carpeta no sabe qué copia de la telemetría ignorar, y «Reintentar» podría llevar a Pendiente un
    issue ya fusionado;
  - no se extiende a `conflictos`: su salida ya existe por `fallos`.
- **`HasCommit` antes de `IsAncestor`** con el SHA de una marca, y `descends` solo donde lo usa
  `roundProblem` (ADR-06 de `managers/workspace/ADR.md`): la regla, y por qué una ronda acabaría en `fallos` en vez de no
  recogerse, están en
  [`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md#reglas-al-comprobar-lo-subido-en-el-clon).
- **El título de un `Pendiente` lo comprueba Go, no el esquema** (ADR-01 de `protocolos/comment/ADR.md`): `checkAnswer` compone
  `AnswerApplied(comentario, nil)` y mira `KeepsRound` y `Closing` sobre esos bytes, antes de `land`.
  Lo marca como cualquier «sin esquema» (ver [las sesiones](sesiones.md#reglas-al-tocar-las-sesiones-runagent-y-land)).
  Si se toca `AnswerApplied`, tiene que seguir dando el mismo título con commits y sin ellos.
- **El sandbox de la vuelta de respuesta solo se queda con `Pendiente`**. Con `Humano` o `Cerrar`
  se borra siempre, también si fallan el comentario o el movimiento. Sin
  error, con `Humano` lo borra `answer`; con `Cerrar` y con el descarte, no: lo borra cada salida del
  cierre o del descarte en su sitio del orden (ADR-10, ver
  [el cierre y el descarte](cierre-y-descarte.md#reglas-al-tocar-el-cierre-y-el-descarte)).
- **Con error, el sandbox lo borra solo `dropBox`**:
  - pasa el error por `infra.AsFailure` antes de unirlo con el del borrado; si no, un `*infra.Failure` de
    `RemoveBox` taparía el motivo de la vuelta;
  - no borra con la parada ni con `infra.ErrWouldWait`: la vuelta queda cortada y la siguiente prepara
    el sandbox otra vez;
  - si falla `prepareBox` no se llama, como en `work`: `Prepare` ya borra lo que ha creado
    (ADR-03 de `managers/sandboxes/ADR.md`).

  Una salida nueva con error después de preparar el sandbox pasa por `dropBox`.
- **Tras subir o publicar, un error no se compensa** (ADR-09): no se publica ni se mueve nada
  más, y la vuelta siguiente da «Respuesta no recogida».
- **Toda ronda que abre la vuelta va por `openRound`**: publicar, Humano y borrar el sandbox, en
  ese orden. También la del tope, las del cierre (`conflictos` al cerrar
  y la variante de `fallos`) y la ronda `fallos` por `fallos_max`, que `recordTurn` abre después de
  la línea final (ADR-15).
- **`t.roundURL` lo pone `respond` y lo vacía el primer efecto de la respuesta en GitHub**
  (ADR-16): con él, la ronda `fallos` dice «Tus respuestas a <URL> no se han aplicado». Todo
  comentario que aplica una respuesta va por `publishAnswer`, no por `publish`; un efecto nuevo que
  no sea un comentario (un push, la fusión) vacía el campo él mismo justo después. Traer la rama de
  desarrollo a `issue-N` al cerrar no lo vacía. Se pone después de `resumeCut` y `roundProblem`: un
  corte o una «Respuesta no recogida» no aplican ninguna respuesta.
- **`checkConflict` no repite el `Fetch`** que ya hace `respond` (ADR-08): la regla, con cómo
  busca los bloques de conflicto, está en
  [`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md#reglas-al-comprobar-lo-subido-en-el-clon).
- **Las casillas de `fallos` y `conflictos` se leen con `comment.Checked`**, que no cuenta las de los
  bloques de código ni las de detrás de una valla sin cerrar (ver [comment.md](../../protocolos/comment/comment.md)): la ronda
  `fallos` lleva dentro lo último de la salida del agente.
