---
description: Qué hay que respetar al tocar el cierre y el descarte (los intentos del cierre con update y close, el orden de efectos con Close lo último, todo lo de después del push repetible, la fusión que no cuadra acaba en bien, el corte mirado en resumeCut y closedLater antes de pushedClose)
---

# El cierre y el descarte

El cierre y el descarte de un issue
([`finish.go`](/software-factory/engine/internal/factory/finish.go)) los hace la vuelta de
respuesta. Las ramas las junta, sube y borra `git-manager.sh`, a través de
[`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md).

## El cierre

Cada intento (`closeAttempt`) es: limpiar el worktree → `update` (traer la rama de desarrollo a la
del issue) → `close` (squash `feat(#N): <título>` con la copia de la telemetría en
`<carpeta>/telemetria.jsonl`, la [red de seguridad](terminado-y-red.md), push y borrado del worktree
y las ramas). Después, `finishClose`: «Cerrado» → Hecho → cerrar el issue.

| Cómo acaba el intento | Qué hace la fábrica |
|---|---|
| Alguien ha subido antes (`ErrOriginMoved` o `ErrBaseOutside`) | Otro intento, hasta 3; después, fallo «push rechazado 3 veces» y el issue sigue en Respondido |
| Conflicto al traer la rama de desarrollo | `Abort` y ronda `conflictos` «al cerrar»: al cerrar no hay agente `fusionar` |
| La red falla (`ErrVerifyFailed`) | Nada subido: comentario «Verificación» y Pendiente |
| Nada que fusionar (`ErrNothingToMerge`) | Si la fusión ya está subida (`pushedClose`), se termina el cierre; si no, fallo «nada que fusionar» |
| La fusión subida no es igual que la rama (`MismatchError`) | Ronda `fallos` con los ficheros, y la vuelta acaba en `bien` (ADR-13) |

## Reglas al tocar el cierre y el descarte

- **El orden de efectos es este**: red de seguridad → push de la rama de desarrollo y borrado de las
  ramas (`close`) → «Cerrado» → Hecho → `Close`. **`Close` es lo último**: lo hace `closeOut`,
  también para el descarte, y después solo va la etiqueta que quita el `defer` de `labeled` (ADR-02).
  Un efecto nuevo va antes de `Close`; si fuera después, una caída lo perdería, porque un issue
  cerrado ya no se recoge como cierre cortado. `TestCloseIssue` fija el orden comparando `Writes`
  entera.
- **Todo lo que va después del push se puede repetir**: la vuelta siguiente vuelve a llamar a
  `finishClose` o a `closeOut` sobre lo que haya quedado a medias. «Cerrado» no se publica otra vez y
  una rama ya borrada no es error. Un paso nuevo ahí tiene que poder repetirse tras una caída a
  medias.
- **Solo se empieza otro intento con alguien que ha subido antes** (`movedMeanwhile`, ADR-11):
  `git-manager.sh` deja el worktree como estaba cuando no sube, así que el intento siguiente parte de
  limpio. Cualquier otro error acaba el cierre; en particular, un push que rehúsa una protección de
  rama no se reintenta.
- **La fusión que no cuadra devuelve nil** después de abrir la ronda `fallos` (ADR-13): la vuelta
  acaba en `bien` y pone a cero la cuenta de fallos. No se convierte en `*infra.Failure`: con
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
  - para terminar un corte tras el push se repite `close` con una verificación que siempre falla
    (`noPublish`): con el squash ya publicado, `git-manager` no la lanza y solo recoge; si no lo
    está, no sube nada (ADR-12).

  Solo cuenta lo que es posterior a la ronda: `issues.ScanRounds` empieza de cero en cada marca que no
  salta, y `pushedClose` busca el `feat(#N)` más nuevo en `Log(<SHA de la ronda>..origin/<rama>)`,
  con `HasCommit` antes (ADR-06 de `managers/workspace/ADR.md`). Un cierre cortado ya en Hecho no
  llega aquí: lo cierra `CloseCut` (ADR-03 de `managers/issues/ADR.md`). Lo que no se ve (una vuelta
  normal sobre un corte, los casos que `closedLater` no distingue) está en las consecuencias de
  ADR-14.

## El descarte

`discard` borra el worktree y la rama local (`remove` conservando la de GitHub), publica «Cerrado sin
fusionar» con la rama que se conserva y su SHA, y `closeOut` mueve a Hecho y cierra el issue como
*not planned*.
