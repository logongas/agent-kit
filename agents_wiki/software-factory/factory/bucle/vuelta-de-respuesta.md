---
description: Qué hay que respetar al tocar la vuelta de respuesta (el orden de respond, si la rama existe lo dice origin tras el Fetch y nunca un error del clon por «no existe», el fallo de varias carpetas de planes aplazado hasta leer la ronda, el título de Pendiente en Go, sin compensar tras subir o publicar, toda ronda por openRound, roundURL puesto por respond y vaciado con el primer efecto en GitHub, casillas con Checked)
---

# La vuelta de respuesta

`respond` ([`respond.go`](/software-factory/engine/internal/factory/respond.go)) es la vuelta de un
issue en Respondido: lee la última ronda, aplica la respuesta de la persona y acaba en `Pendiente`,
`Humano`, el cierre o el descarte. Las reglas de git de la rama del issue (`HasCommit` antes de
`IsAncestor`, los bloques de conflicto) están en
[`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md); el cierre y el
descarte, en [cierre-y-descarte.md](cierre-y-descarte.md).

## El orden

1. `Fetch`, y si el issue tiene worktree, `pullWorktree`: la persona ha podido subir a la rama, y se
   pone al día antes de leer nada de él.
2. `issueExists`: la rama del issue y si está en GitHub.
3. La carpeta de planes, solo si la rama existe.
4. `readRound`.
5. El cierre o descarte cortado (`resumeCut`), antes que nada más.
6. `roundProblem`: si la ronda no se puede recoger, «Respuesta no recogida» y Humano.
7. Según la ronda: `conflictos` y `fallos` se aplican sin agente; `dudas` y `cerrar`, con el suyo.

No trae la rama de desarrollo ni crea la rama del issue: si no existe, la ronda no cuadra.

## Reglas al tocar la vuelta de respuesta

- **Si la rama del issue existe lo dice `origin/<rama>` tras el `Fetch`** (ADR-08 de
  [ADR.md](ADR.md)): `Branch` da también la rama del worktree aunque la hayan borrado en GitHub.
  **Nunca se toma un error del clon por «la rama no existe»**: un error del clon es un fallo o
  infraestructura, nunca una «Respuesta no recogida».
- **La carpeta se calcula en su sitio, pero su fallo se aplaza hasta leer la ronda** (ADR-20): con
  varias carpetas de planes o varias ramas del issue, `respond` guarda ese `*infra.Failure` y solo lo
  tolera si la última ronda es `fallos` y vale; con cualquier otra (`dudas`, `cerrar`, `conflictos` o
  una inválida) lo devuelve sin lanzar nada. Un error de la carpeta que no sea ese `*infra.Failure`
  falla enseguida. Tolerado, `t.folder` queda `""` y `t.folderFail` guarda el fallo:
  - `discard` lo admite (el bloque de «Cerrado» acepta `""`), y con varias ramas no borra las que no
    sabe cuáles son; «Reintentar» y «Falta algo en tu respuesta» no usan la carpeta;
  - `resumeCut` devuelve `t.folderFail` si hay una fusión posterior a la ronda `cerrar`: sin carpeta
    no puede repetir `close`, y «Reintentar» llevaría a Pendiente un issue ya fusionado;
  - no se extiende a `conflictos`: su salida ya existe por `fallos`.
- **`HasCommit` antes de `IsAncestor`** con el SHA de una marca, y `descends` solo donde lo usa
  `roundProblem` (ADR-06 de `managers/workspace/ADR.md`): la regla, y por qué una ronda acabaría en
  `fallos` en vez de no recogerse, están en
  [`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md).
- **El título de un `Pendiente` lo comprueba Go, no el esquema** (ADR-01 de
  `protocolos/comment/ADR.md`): `checkAnswer` compone `AnswerApplied(comentario, nil)` y mira
  `KeepsRound` y `Closing` sobre esos bytes, antes de `land`. Lo marca como cualquier «sin esquema»
  (ver [las sesiones](sesiones.md#reglas-al-tocar-las-sesiones)). Si se toca `AnswerApplied`, tiene
  que seguir dando el mismo título con commits y sin ellos.
- **Tras subir o publicar, un error no se compensa** (ADR-09): no se publica ni se mueve nada
  más, y la vuelta siguiente da «Respuesta no recogida».
- **Toda ronda que abre la vuelta va por `openRound`**: publicar y mover a Humano, en ese orden.
  También la del tope, las del cierre (`conflictos` al cerrar y la variante de `fallos`) y la ronda
  `fallos` por `fallos_max`, que `recordTurn` abre después de la línea final (ADR-15).
- **`t.roundURL` lo pone `respond` y lo vacía el primer efecto de la respuesta en GitHub**
  (ADR-16): con él, la ronda `fallos` dice «Tus respuestas a <URL> no se han aplicado». Todo
  comentario que aplica una respuesta va por `publishAnswer`, no por `Publish`; un efecto nuevo que
  no sea un comentario (un push, la fusión) vacía el campo él mismo justo después. Traer la rama de
  desarrollo a la del issue al cerrar no lo vacía. Se pone después de `resumeCut` y `roundProblem`:
  un corte o una «Respuesta no recogida» no aplican ninguna respuesta.
- **`checkConflict` no repite el `Fetch`** que ya hace `respond`: comprueba el merge de la persona con
  `git-manager status` sobre el worktree ya puesto al día.
- **Las casillas de `fallos` y `conflictos` se leen con `comment.Checked`**, que no cuenta las de los
  bloques de código ni las de detrás de una valla sin cerrar (ver
  [comment.md](../../protocolos/comment/comment.md)): la ronda `fallos` lleva dentro lo último de la
  salida del agente.
