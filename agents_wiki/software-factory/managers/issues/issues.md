---
description: Qué hay que respetar al tocar lo que la fábrica hace con el issue en GitHub, en managers/issues (los estados del tablero y su issue status, la tarjeta sin columna en SyncBoard, statusFor solo con columnas conocidas, Move por número de issue, el cuerpo que OpenIssues no trae, CloseCut que salta el issue con un *infra.Failure, todo comentario por Publish después del push y su deduplicación con ClockSkew, commits de un comentario del más antiguo al más nuevo, la etiqueta y las rondas)
---

# El manager issues

`issues` da a la fábrica el issue de GitHub y su tablero en términos de la fábrica: los estados
(`Backlog`, `Pending`, `Human`, `Answered`, `Done` y las fases del Brain) y su issue status, los
comentarios que publica, el movimiento de la tarjeta, la etiqueta «agente trabajando», las rondas y
el cierre del issue. Es el `Manager` de
[`/software-factory/engine/internal/managers/issues/`](/software-factory/engine/internal/managers/issues/doc.go),
sobre `github.Client`, el adaptador de las órdenes `github-issue.sh` y `github-kanban.sh` (ver
[github](/agents_wiki/software-factory/integraciones/github/github.md)); recibe números de issue y
valores y no sabe nada de la vuelta:

- [`manager.go`](/software-factory/engine/internal/managers/issues/manager.go): `Manager`, `Config` y
  `New`.
- [`board.go`](/software-factory/engine/internal/managers/issues/board.go): los estados, las columnas
  (`columns`), `statusFor`, `EnsureBoard`, `Cards`, `SyncBoard`, `Move` y `boardOp`.
- [`publish.go`](/software-factory/engine/internal/managers/issues/publish.go): `Publish`, `Comments` y
  `ClockSkew`.
- [`label.go`](/software-factory/engine/internal/managers/issues/label.go): `EnsureWorkingLabel`,
  `RemoveWorkingLabelEverywhere`, `MarkWorking` y `UnmarkWorking`.
- [`rounds.go`](/software-factory/engine/internal/managers/issues/rounds.go): `Round`, `LastRound` y
  `ScanRounds`, que leen las rondas de los comentarios.
- [`close.go`](/software-factory/engine/internal/managers/issues/close.go): `Close` y `CloseCut`.
- [`types.go`](/software-factory/engine/internal/managers/issues/types.go): los alias de lo de `github` que
  sale en las firmas del manager (`Issue`, `Card`, `Comment`, `Account`, `CloseReason`, `CloseCompleted`,
  `CloseNotPlanned`, `ErrUnauthorized` y `ErrAmbiguousBoard`), para que `factory` no importe `github`
  (ADR-06 de [`comun/ADR.md`](../../comun/ADR.md)). Son los mismos tipos y errores. Un tipo o un error nuevo
  de `github` que `factory` necesite lleva su alias aquí.
- [`read.go`](/software-factory/engine/internal/managers/issues/read.go) y
  [`account.go`](/software-factory/engine/internal/managers/issues/account.go): lecturas de issues
  y de ediciones (`OpenIssues`, `Issue`, `Editors`), la cuenta del token (`ReadAccount`,
  `SetAccount`) y los permisos (`CanWrite`). Las ramas no son de este manager (ADR-06 de
  [`integraciones/github/ADR.md`](../../integraciones/github/ADR.md)).

Lo que repite por la infraestructura lo repite con la función `Retry` que le da `main`. Cómo usa la
vuelta lo que aquí se cuenta está en el [tema del bucle](/agents_wiki/software-factory/factory/bucle/TEMA.md);
la etiqueta «agente trabajando» la quita el `defer` de `labeled` (página «El bucle y la vuelta» del
tema).

## Reglas al tocar el tablero

- **Un issue sin tarjeta y una tarjeta sin columna se tratan igual en `SyncBoard`**: se mueven a
  Backlog, que añade la tarjeta si falta, y después se les pone su issue status Backlog (ADR-01 de
  [ADR.md](ADR.md)). En la vuelta en que se ve, `pick` lo salta, porque lee las mismas tarjetas.
- **El manager habla de estados, no de columnas de GitHub**: el título del proyecto es el nombre del
  repositorio y la vista `Kanban` (`boardView`), que `EnsureBoard` de `github.Client` recibe por
  parámetro; las columnas salen de `columns(b)`, en su orden y con sus colores, que `EnsureBoard`
  repone si alguien los ha cambiado.
- **`statusFor` solo recibe columnas de `columns`**: toda columna que no es de la fábrica la toma
  por una fase y da «In progress» (ADR-02). Quien la llame con una columna leída del tablero la
  filtra antes, con `isPhase` (`brain.IsPhase`) o dejando que `pick` la descarte.

## Reglas al tocar lo que la vuelta escribe en GitHub

- **Todo comentario pasa por `Publish`** (ADR-05 de [ADR.md](ADR.md)), y siempre después del push
  de los commits que cita. Nunca un `Comment` suelto de `github.Client`: repetirlo sin
  `published` duplicaría el comentario tras una respuesta perdida.
- **La deduplicación de `Publish` compara el texto normalizado y usa el margen `ClockSkew`**, que
  tiene que seguir siendo menor que `readDelay` de `factory` (ADR-05): si no, un `### Fase` igual de
  la vuelta anterior contaría como ya publicado y se perdería.
- **Todo movimiento de la tarjeta del issue pasa por `Move`** (ADR-04): recibe el número del issue y
  la columna, y ni el manager ni la vuelta guardan el id de la tarjeta. Si el issue status no se
  puede poner, se apunta y se sigue: manda la columna.
- **`OpenIssues` no trae el cuerpo de los issues**: quien lo necesite lo lee con `Issue` (ADR-17 de
  [`integraciones/github/ADR.md`](../../integraciones/github/ADR.md)).
- **En un comentario, los commits van del más antiguo al más nuevo** (`commentCommits` de
  [`session.go`](/software-factory/engine/internal/factory/session.go)), como `git log --reverse`
  en bash y como en los goldens de `comment`; `land` los da del más nuevo al más antiguo, así que
  nunca se pasan tal cual a una plantilla.

## Reglas al tocar el cierre del issue

- **`CloseCut` salta el issue con un `*infra.Failure`** y lo apunta como WARN (ADR-03); la
  infraestructura, `infra.ErrWouldWait` y la parada siguen subiendo. Igual hace `removeClosedWorktrees` de
  `factory` con el worktree de un issue cerrado que no se deja borrar (ver el
  [tema del bucle](../../factory/bucle/TEMA.md)). Son las únicas excepciones a «antes
  de elegir, un error del issue espera como infraestructura».
- **`Close` es lo último del cierre y del descarte**: así una caída deja el issue abierto, y lo
  termina la vuelta siguiente o, ya en Hecho, `CloseCut`.
