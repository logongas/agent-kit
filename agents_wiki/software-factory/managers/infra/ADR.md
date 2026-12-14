---
description: Por qué los reintentos y el backoff de infraestructura son como son y qué se descartó.
---

# Decisiones de infra

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · `infra` lleva su propio backoff en cada llamada, separado del de `Run`

**Contexto:** hay dos esperas con la misma serie 1, 2, 5, 10 min: la de
`infra` entre intentos de una operación, y la de `Run` entre vueltas que acaban con error
(`infra.ErrQuota` o un error antes de elegir). `factory` tiene un campo `backoff`.
**Decisión:** cada llamada a `Retrier.Do` empieza su backoff en 1 min
([`retrier.go`](/software-factory/engine/internal/managers/infra/retrier.go), el campo `wait` de
`retry`). El campo `backoff` de `factory` es solo el de `Run`, y vuelve a empezar en 1 cuando una
vuelta acaba bien ([`loop.go`](/software-factory/engine/internal/factory/loop.go)).
**Alternativas descartadas:** un solo backoff para los dos: si se pusiera a 1 al salir cualquier
operación, con la cuota de Claude agotada cada vuelta lo pondría a 1 antes de llegar a la sesión, y
la espera de la cuota no crecería nunca; si no se pusiera a 1, un fallo de red de hace horas haría
esperar 10 min al siguiente.
**Consecuencias:** la espera por cuota crece de vuelta en vuelta; la de infraestructura empieza en
1 min en cada operación que falla, aunque otra de la misma vuelta ya haya esperado.
