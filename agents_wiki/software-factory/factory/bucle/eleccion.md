---
description: Qué hay que respetar al tocar la elección del issue (ParseFilter solo toma por issue un número positivo y por qué, y qué se hace antes de elegir y en qué página está cada regla)
---

# La elección del issue

`pick` ([`pick.go`](/software-factory/engine/internal/factory/pick.go)) elige el issue de cada
vuelta entre las tarjetas del tablero. Antes de elegir, cada vuelta trae el clon y mira que el
proyecto tenga el skill `do-software-factory-build` (`projectReady`: sin él no coge ningún issue),
sincroniza el tablero (`SyncBoard`), borra los worktrees de los issues cerrados
(`removeClosedWorktrees`) y cierra los issues en Hecho cuyo cierre se cortó (`CloseCut`); un error
del issue antes de elegir espera como infraestructura. Las reglas de cada cosa están donde se hace:

- El tablero (la tarjeta sin columna, que `pick` salta y apunta en `skip`, y `statusFor`) y `CloseCut`:
  [`issues`](/agents_wiki/software-factory/managers/issues/issues.md).
- El borrado de los worktrees: [el arranque](arranque.md) y
  [`workspace`](/agents_wiki/software-factory/managers/workspace/workspace.md).
- Qué es infraestructura y qué es del issue:
  [`infra`](/agents_wiki/software-factory/managers/infra/infra.md).

## Reglas al tocar la elección del issue

- **`ParseFilter` solo toma por issue un número positivo**; lo demás es una cuenta. `-i` lleva un
  número de issue o una cuenta, y un `Filter` con `Issue` 0 y `Author` vacío no filtra nada:
  `ParseFilter` ([`pick.go`](/software-factory/engine/internal/factory/pick.go)) da `Issue` solo si
  el valor es un número mayor que 0, y cualquier otro valor va a `Author`. Si tomara por issue
  cualquier entero, `-i 0` daría un filtro vacío y la fábrica cogería cualquier issue, justo lo
  contrario de lo que se pide con `-i`. Así, `-i 0` o `-i -3` filtran por una cuenta con ese
  nombre, que no coincide con ningún autor, y no se coge nada.
