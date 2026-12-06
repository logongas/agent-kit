---
description: Qué hay que respetar del arranque (Start) en lo que es de la vuelta, que al arrancar un error que en la vuelta sería del issue espera con el backoff de infra por waitAtStart, y las dos excepciones que solo dejan un WARN
---

# El arranque

`Start` ([`startup.go`](/software-factory/engine/internal/factory/startup.go)) prepara el clon, la
plantilla de los sandboxes, la etiqueta y la limpieza antes de que `Run` empiece las vueltas. Lo del
clon (qué error es un clon roto, sus permisos, el arreglo) está en
[`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md); la plantilla, el
daemon y la limpieza del arranque y del final, en
[`sandboxes`](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md). Aquí va lo que el
arranque comparte con la vuelta.

## Reglas al tocar el arranque

- **Al arrancar, un error que en la vuelta sería del issue espera**: no hay issue al que culpar, y
  solo paran `checkFatal` y el git local del clon al prepararlo. Por eso un paso nuevo de `Start` que hable con fuera va por `waitAtStart` y no por `infra` a
  secas: con `infra`, un `*github.PermanentError` saldría como `*infra.Failure` y pararía el Engine; `waitAtStart` lo envuelve en un `*infra.StartupError` y espera.
  Espera con el backoff de `infra` (1, 2, 5, 10 min), no cada `espera_min`. Hay dos excepciones, que
  solo dejan un WARN y siguen: un sandbox que la limpieza no puede devolver ni borrar con sbx vivo (ADR-07 de `managers/sandboxes/ADR.md`) y los
  tar de la plantilla que no se pueden borrar (ADR-08 de `managers/sandboxes/ADR.md`). Un error de git del clon en la limpieza (el
  `HasCommit` de la limpieza del arranque, ver
  [`sandboxes`](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md)) no para: espera, como
  cualquier otro paso de `waitAtStart`.
