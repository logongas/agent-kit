---
description: Qué hay que respetar al tocar managers/infra, la clasificación y repetición de errores de fuera (Classify y su lista cerrada de infraestructura, Retrier.Do, los dos backoffs que no se mezclan, el cerrojo compartido del daemon soltado al esperar y antes de reiniciar mediante la interfaz Daemon, y todo error de una orden de los sandboxes por BoxErr dentro de la operación)
---

# El manager infra

`infra` decide qué errores de fuera (GitHub, git, sbx) se arreglan repitiendo, los repite con su
backoff y suelta el cerrojo del daemon mientras espera. Está en
[`/software-factory/engine/internal/managers/infra/`](/software-factory/engine/internal/managers/infra/doc.go):

- [`errors.go`](/software-factory/engine/internal/managers/infra/errors.go): `Classify` (la clase de un
  error: `ClassIssue`, `ClassInfra` o `ClassStop`), `Failure` (el fallo del issue), `AsFailure`,
  `StartupError`, `ErrWouldWait` y `ErrQuota`.
- [`retrier.go`](/software-factory/engine/internal/managers/infra/retrier.go): `Retrier.Do`, que repite
  una operación, y la interfaz `Daemon`, el daemon de sbx visto por el `Retrier`.
- [`backoff.go`](/software-factory/engine/internal/managers/infra/backoff.go): `Backoff` (1, 2, 5 y 10 min,
  y después 10) y `Sleep`.

`infra` solo importa de `integraciones` los tipos y errores que clasifica. Quien la usa es la
vuelta de `factory` (su envoltorio `f.infra`, en
[`retry.go`](/software-factory/engine/internal/factory/retry.go)) y los demás managers, que reciben
la función `Retry` (una función que llama a `Retrier.Do`) al crearse en
[`main.go`](/software-factory/engine/cmd/software-factory/main.go) (`newManagers`). Cómo la usa la
vuelta está en el [tema del bucle](/agents_wiki/software-factory/factory/bucle/TEMA.md).

## Reglas al tocar infra y BoxErr

- **La infraestructura es una lista cerrada** (`Classify`): un error que se arregla repitiendo
  tiene que envolver uno de los de la lista. Si no, con el issue elegido es un `*infra.Failure`
  del issue, y antes de elegir sube a `Run`, que espera con su backoff. No se añade a la lista un
  error que solo sea «de fuera»: lo que no está en ella es del issue.
- **Hay dos backoffs y no se mezclan** (ADR-01 de [ADR.md](ADR.md)): el de `Retrier.Do` es local a
  cada llamada; el campo `backoff` de `factory` (un `infra.Backoff`) es solo el de `Run` entre
  vueltas con error, y vuelve a estar vacío tras una vuelta buena. `Retrier.Do` no usa el campo.
- **El cerrojo compartido del daemon se suelta mientras se espera y antes de reiniciar el daemon**
  (ADR-02): la vuelta lo tiene de principio a fin y `Retrier.pause` lo suelta por la interfaz
  `Daemon` (`Held`, `Release`, `Take`, `RestartIfNeeded`), que implementa el manager de
  [sandboxes](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md): `infra` no depende de
  él. `flock` va por descripción de fichero abierta, así que el compartido propio bloquea el
  exclusivo propio: todo lo que coja el exclusivo del daemon suelta antes el compartido. El
  reinicio sin esperar es una vez por llamada a `Do`, también con `--run-once`. `abandon` corre
  cuando la vuelta ya lo ha soltado: si se le añade algo que use sbx, no cuenta con él.
- **Todo error de una orden de los sandboxes con el issue elegido pasa por `BoxErr`, dentro de la
  operación que se pasa a `Do`** (ADR-03 de [ADR.md](ADR.md)): `f.infra(ctx, …, func(ctx) error {
  return f.boxes.BoxErr(ctx, name, f.boxes.X(…)) })`. `BoxErr` es de `managers/sandboxes`
  ([`boxes.go`](/software-factory/engine/internal/managers/sandboxes/boxes.go)), y `PrepareBox`,
  `RemoveBox` y `ResetBox` ya lo llevan dentro de su `Retry`. Fuera de `Do`, un sandbox borrado a
  mano se esperaría para siempre; sin `BoxErr`, un `sbx.ErrUnavailable` sería infraestructura aunque
  sbx responda. Las únicas excepciones son el borrado del sandbox de la red de seguridad al acabar
  (ADR-05 de `managers/sandboxes/ADR.md`) y el `Stop` de `abandon` (ADR-17 de
  `factory/bucle/ADR.md`), cuyos errores solo se apuntan.

Al arrancar, lo que en la vuelta sería un error del issue espera con el backoff de `Do` por
`waitAtStart`, que lo envuelve en un `*infra.StartupError`, y no por `Do` a secas: la regla está en
el [tema del bucle](/agents_wiki/software-factory/factory/bucle/TEMA.md) (página «El arranque»).
