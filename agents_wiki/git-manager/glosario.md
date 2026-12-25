---
description: Las palabras de git-manager/ con un sentido propio (carpeta principal, rama base, rama de un issue, squash publicado, worktree de un issue) y qué significan
---

# Glosario

- **Carpeta principal**: la primera entrada de `git worktree list`, el clon del que cuelgan los worktrees. Con `git-clone.sh` se llama como su rama (`develop`), no como el repositorio. git-manager no cambia sus ficheros, salvo al avanzar la rama base al final de `close`.
- **Rama base**: la rama de la que salen las de los issues y en la que acaba su trabajo (`--base`, `ramaPrincipalDesarrollo` o `develop`).
- **Rama de un issue**: la que `start` crea, `issue_<N>_<slug>`. El slug lo da quien llama ([ADR-05](ADR.md)).
- **Squash publicado**: el commit que junta el trabajo de un issue y que `close` ya ha subido a la rama base. No se deshace; repetir `close` solo recoge lo que quede ([ADR-09](ADR.md)).
- **Worktree de un issue**: el worktree, distinto de la carpeta principal, que lleva el número del issue en su carpeta y en su rama, aunque no lo haya creado git-manager ([ADR-07](ADR.md)). El que crea `start` se llama como su rama ([ADR-15](ADR.md)).
