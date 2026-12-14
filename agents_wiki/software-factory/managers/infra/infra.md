---
description: Qué hay que respetar al tocar managers/infra, la clasificación y repetición de errores de fuera (Classify y su lista cerrada de infraestructura, cómo llegan los errores de GitHub desde el código de salida de sus órdenes, los que no se repiten, Retrier.Do y los dos backoffs que no se mezclan)
---

# El manager infra

`infra` decide qué errores de fuera (GitHub, git, git-manager, agent-sandbox) se arreglan repitiendo y los
repite con su backoff. Está en
[`/software-factory/engine/internal/managers/infra/`](/software-factory/engine/internal/managers/infra/doc.go):

- [`errors.go`](/software-factory/engine/internal/managers/infra/errors.go): `Classify` (la clase de un
  error: `ClassIssue`, `ClassInfra` o `ClassStop`), `Failure` (el fallo del issue), `AsFailure`,
  `StartupError`, `ErrWouldWait` y `ErrQuota`.
- [`retrier.go`](/software-factory/engine/internal/managers/infra/retrier.go): `Retrier.Do`, que repite
  una operación.
- [`backoff.go`](/software-factory/engine/internal/managers/infra/backoff.go): `Backoff` (1, 2, 5 y 10 min,
  y después 10) y `Sleep`.

`infra` solo importa de `integraciones` los errores que clasifica. Quien la usa es la
vuelta de `factory` (su envoltorio `f.infra`, en
[`retry.go`](/software-factory/engine/internal/factory/retry.go)) y los demás managers, que reciben
la función `Retry` (una función que llama a `Retrier.Do`) al crearse en
[`main.go`](/software-factory/engine/cmd/software-factory/main.go) (`newManagers`). Cómo la usa la
vuelta está en el [tema del bucle](../../factory/bucle/TEMA.md).

## Los errores de GitHub

Los tipos de `integraciones/github` los saca su adaptador del código de salida de `github-issue.sh` y
`github-kanban.sh` (la tabla, en
[github](../../integraciones/github/github.md#los-errores)). `Classify` los trata así:

| Error | Salida de la orden | Clase |
|---|---|---|
| `ErrUnavailable` (con `ErrUnauthorized` si es un 401) | 1 sin un 4xx propio, 4 sin token válido, 5 y las demás | `ClassInfra` |
| `*RateLimitError` | 6 | `ClassInfra`: se espera hasta `Reset` y 5 s más |
| `*BoardGoneError` | 3 del tablero | `ClassInfra` (`boardOp` ya lo ha rehecho una vez) |
| `*PermanentError` | 1 con un 4xx, 2, 3, 4 de permisos | `ClassIssue` |
| `ErrAmbiguousBoard` | 2 de `ensure` | `ClassIssue`; al arrancar lo trata `checkReady` |

El límite vencido de una orden es `ErrUnavailable` y no cumple `context.DeadlineExceeded`; con la parada,
el adaptador da el `ctx.Err()`, sin marcas. Preguntar si una rama existe es de git, así que sus fallos
son `*git.RemoteError` o `git.ErrLimit`.

## Reglas al tocar infra

- **La infraestructura es una lista cerrada** (`Classify`): un error que se arregla repitiendo
  tiene que envolver uno de los de la lista. Si no, con el issue elegido es un `*infra.Failure`
  del issue, y antes de elegir sube a `Run`, que espera con su backoff. No se añade a la lista un
  error que solo sea «de fuera»: lo que no está en ella es del issue.
- **De git-manager y de agent-sandbox solo es infraestructura su `ErrUnavailable`.** Los demás errores de
  git-manager (un conflicto, la verificación, el push rechazado...) y `ErrUsage` son del issue, y quien los
  espera los mira antes. La cuota agotada (`agentsandbox.ErrQuota`, que es `infra.ErrQuota`) es `ClassStop`.
- **Lo que repetir no arregla sale como `*Failure`**: un `*github.PermanentError` y un
  `*gitmanager.PushRefusedError` («push rechazado por GitHub: ...»).
- **Hay dos backoffs y no se mezclan** (ADR-01 de [ADR.md](ADR.md)): el de `Retrier.Do` es local a
  cada llamada; el campo `backoff` de `factory` (un `infra.Backoff`) es solo el de `Run` entre
  vueltas con error, y vuelve a estar vacío tras una vuelta buena. `Retrier.Do` no usa el campo.

Al arrancar, lo que en la vuelta sería un error del issue espera con el backoff de `Do` por
`waitAtStart`, que lo envuelve en un `*infra.StartupError`, y no por `Do` a secas: la regla está en
el [tema del bucle](../../factory/bucle/TEMA.md) (página «El arranque»).
