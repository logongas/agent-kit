---
description: Qué hay que respetar al tocar el cierre y el descarte (el orden de efectos con Close lo último, todo lo de después del push repetible, otro intento solo con ErrRejected o ErrDevMoved y el clon limpio por JoinCleanup, la rama de desarrollo dentro de issue-N tras el merge, quién borra el sandbox con Cerrar o Descartar, la fusión comparada por el squash, la que no cuadra acaba en bien, el corte mirado en resumeCut y closedLater antes de pushedClose)
---

# El cierre y el descarte

El cierre y el descarte de un issue
([`finish.go`](/software-factory/engine/internal/factory/finish.go)) los hace la vuelta de
respuesta. Los push van por
`PushBranch` (el de la rama de desarrollo) y `PushIssue` (el de `issue-N`), cuya regla está en
[`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md#reglas-al-subir-al-remoto-y-a-los-commits-de-la-sesión);
el cierre se queda con `git.ErrRejected` para empezar otro intento.

## Reglas al tocar el cierre y el descarte

- **El orden de efectos es este**: borrar el
  sandbox de la red (el `defer` de `safetyNet`) → push de la rama de desarrollo → «Cerrado» →
  borrar `issue-N` → borrar el sandbox del issue → Hecho → `Close`. **`Close` es lo último**: lo hace
  `closeOut`, también para el descarte, y después solo va la etiqueta que quita el `defer` de
  `labeled` (ADR-02). Un efecto nuevo va antes de `Close`; si fuera después, una caída lo perdería,
  porque un issue cerrado ya no se recoge como cierre cortado. `TestCloseIssue` fija el orden
  comparando `Writes` entera.
- **Todo lo que va después del push se puede repetir**: la vuelta siguiente
  vuelve a llamar a `finishClose` o a `closeOut` sobre lo que haya quedado a medias. «Cerrado» no se
  publica otra vez (`finishClose` con la fusión vacía, ADR-12), `issue-N` se lee con `RemoteSHA` y
  una rama ya borrada no se toca. Un paso nuevo ahí tiene que poder repetirse tras una caída a
  medias.
- **Solo se empieza otro intento con `workspace.Raced`** (`git.ErrRejected` o `workspace.ErrDevMoved`) **y con el
  clon ya limpio** (ADR-11): la rama de desarrollo local igual que `origin/<rama>` y sin HEAD
  separado. Por eso:
  - toda salida con error antes del push deshace el squash, y la limpieza se une al error con
    `workspace.JoinCleanup`, nunca con `errors.Join`, que dejaría `ErrRejected` en la cadena con el clon a
    medio deshacer. El `defer SwitchDev` de `MergeOnHost` también usa `workspace.JoinCleanup`;
  - un error nuevo dentro del intento solo envuelve `ErrRejected` o `workspace.ErrDevMoved` si es alguien que
    ha subido antes y el clon vuelve limpio: si no, empezaría otro intento;
  - `workspace.Raced` solo se usa en el cierre. `land` y el merge en el host de la rama de desarrollo no reintentan un push rechazado
    aunque el error de `PushIssue` envuelva `ErrRejected`.
- **Tras el merge en el host del cierre, `origin/<rama>` tiene que estar dentro de `origin/issue-N`**
  (ADR-11): el `Fetch` de después del push (ADR-03 de `managers/workspace/ADR.md`) puede traer commits de otro a la rama de
  desarrollo, y el squash los llevaría sin que `issue-N` los tenga. No se quita esa comprobación ni
  el `Fetch`.
- **Quién borra el sandbox del issue con Cerrar o Descartar** (ADR-10): `closeOut` (cierre,
  descarte y sus cortes), `closeNetFailed` (la red del cierre que falla, después de mover a
  Pendiente) y `openRound` (`conflictos` al cerrar y la fusión que no cuadra); con error,
  `dropBox`. `answer` no lo borra en esos casos. Una salida nueva sin error de `closeIssue` o
  `discard` lo borra ella misma, antes de `Close`.
- **La fusión subida se compara con `issue-N` por el squash, no por la rama de desarrollo**, en
  `checkClose` y en `pushedClose` (ADR-12, ADR-13): otro puede subir a la rama de desarrollo
  justo después del push o mientras la persona responde. Si se toca uno de los dos criterios, se
  toca el otro: una fusión que `checkClose` da por mala y `pushedClose` por buena abre una ronda
  `fallos` cuya respuesta no sirve de nada.
- **La fusión subida que no cuadra devuelve nil** después de abrir la ronda `fallos` (ADR-13): la
  vuelta acaba en `bien` y pone a cero la cuenta de fallos. No se convierte en `*infra.Failure`: con
  `fallos_max` fallos de antes, `recordTurn` abriría otra ronda `fallos` encima. Tampoco se deshace
  nada: la fusión ya está en GitHub.
- **El cierre o descarte cortado se mira en `resumeCut`, antes que nada más de la vuelta de
  respuesta** (justo después de `readRound`, sin agente ni respuestas), y sobre `round.cut`, no
  sobre la última ronda: las rondas `fallos` no lo tapan (ADR-14). Por eso:
  - toda vuelta de respuesta pasa por `resumeCut` antes de poder acabar en `bien`: una salida nueva
    que acabe en `bien` antes de él taparía el corte para siempre, porque `closedLater` la tomaría
    por el final de ese cierre;
  - `closedLater` va antes de `closeOut` y de `pushedClose`: el `feat(#N)` de un cierre terminado de
    un issue reabierto también es posterior a su ronda `cerrar`;
  - tras «Cerrado», `finishClose` no vuelve a publicarlo, y el SHA comprobado de `issue-N` sale de
    `pushedClose`, que se mira desde la ronda `cerrar` de debajo de las `fallos`; si no cuadra,
    `issue-N` se conserva (ADR-12).

  Solo cuenta lo que es posterior a la ronda: `issues.ScanRounds` empieza de cero en cada marca que no
  salta, y `pushedClose` busca los `feat(#N)` en `Log(<SHA de la ronda>..origin/<rama>)`, con
  `HasCommit` antes (ADR-06 de `managers/workspace/ADR.md`). Sin `issue-N` no hay fusión que comprobar ni rama que borrar. Un
  cierre cortado ya en Hecho no llega aquí: lo cierra `CloseCut` (ADR-03 de `managers/issues/ADR.md`). Lo que no se ve (una
  vuelta normal sobre un corte, los casos que `closedLater` no distingue) está en las consecuencias
  de ADR-14.
- **La comprobación de después del push hace `Fetch` antes de leer el clon** (ADR-03 de `managers/workspace/ADR.md`); la red de
  antes del push no lo necesita (ver
  [Terminado y la red de seguridad](terminado-y-red.md#reglas-al-tocar-terminado-y-la-red-de-seguridad)).
