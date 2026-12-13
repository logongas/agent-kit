---
description: Fase 4 - do-git-issue-create, do-git-update y do-git-issue-close dejan de escribir sus pasos de git y llaman a git-manager.sh (start, update con --continue y --abort, close), conservando el subagente de conflictos, las confirmaciones con el usuario y lo que hacen con gh y glab.
---

# Fase 4 · Los skills do-git-* usan git-manager

Al acabar, los tres skills de issues hacen su git con `git-manager.sh` (fase 3) y se quedan con lo que necesita
criterio:
- crear y cerrar el issue con `gh`/`glab`;
- el título y el tipo;
- confirmar con el usuario;
- resolver los conflictos con su subagente `agentes/resolver-conflictos.md`.

`do-git-commit` no cambia.

**Antes de empezar**, confirmar con el usuario la duda pendiente del plan (`tareas.md`, «Dudas pendientes»): si
`do-git-issue-create` deja de hacer el stash y el `pull --ff-only` de la carpeta principal. Las tareas de abajo dan
por hecho que sí.

**Qué hay que conservar de cada SKILL.md (`skills/global/<skill>/SKILL.md`):**
- la cabecera (`description`, que hay que actualizar si cambia lo que dice);
- la nota de Windows (Git Bash);
- la detección de plataforma;
- la lectura de `ramaPrincipalDesarrollo`;
- el formato del mensaje `<tipo>(#<nnn>):<título>`;
- la sección de conflictos: tabla, Continuar/Abortar/Cambiar y subagente con Opus.

**Cómo dejar los textos:** `funcionamiento.md` es idéntico en los cuatro skills `do-git-*`, y
`agentes/resolver-conflictos.md` también. Si se cambia uno, se cambian los cuatro igual. El subagente sigue sin
tocar git: solo edita ficheros.

Las órdenes de `git-manager.sh` se lanzan con `--json` cuando el skill necesita leer el resultado, y cada código de
salida (tabla en `git-manager/README.md`) tiene su respuesta en el skill.

- [✅] **`do-git-issue-create`.**
  - Se mantiene: comprobar que se está en la carpeta principal, el título y el tipo, y crear el issue con
    `gh`/`glab` (con la etiqueta).
  - Se quitan el stash, el `pull --ff-only` y su sección de conflictos del `stash pop`: `start` no toca la carpeta
    principal.
  - En lugar de `git worktree add` y del push, `git-manager.sh start <nnn> <titulo_acortado> --json`. El título
    acortado lo sigue escribiendo el agente con las reglas de ahora.
  - Después, la preparación del worktree como ahora: `npm ci` y copiar `.claude/settings.local.json`.
  - Si `start` falla, se avisa con su error. El issue creado se queda y se dice su número, como ahora.
  - Hecho cuando el SKILL.md no tiene órdenes git de escritura propias y su `description` dice lo que hace ahora.
- [✅] **`do-git-update`.**
  - En modo `merge` (rama de un issue):
    1. Se saca el número de la rama.
    2. `git-manager.sh update <nnn> --json`.
    3. Con 10, se lanza el subagente sobre el worktree con la operación `merge`. Al Continuar,
       `update <nnn> --continue`, que si sale con 10 (quedan bloques) vuelve al subagente. Al Abortar,
       `update <nnn> --abort`.
    4. Con 15 o 12, se para y se explica, como ahora.
  - Si la rama no tiene número de issue, sigue como ahora con git.
  - El modo `rebase` (la rama base en la carpeta principal) no cambia.
  - Hecho cuando el modo merge de una rama de issue solo usa `git-manager.sh` y se respetan todas las salidas.
- [✅] **`do-git-issue-close`.**
  - Se mantienen: comprobar la carpeta principal en la base, leer el issue, el tipo, el mensaje y enseñar
    `git log` y `git diff --stat` para la confirmación.
  - Se quitan el stash de la carpeta principal, el squash a mano, el `reset --hard`, el rebase de después del
    squash y el borrado a mano del worktree y las ramas.
  - Pasos nuevos:
    1. `git-manager.sh update <nnn>`, con el subagente si da 10, como en `do-git-update`.
    2. `git-manager.sh close <nnn> -m "<tipo>(#<nnn>):<título>" --json`.
    3. Si sale con 12, se vuelve al paso 1, una sola vez; si vuelve a pasar, se para y se avisa.
    4. Si sale con 14 (no hay nada que fusionar), se pregunta, como ahora, si se cierra el issue y se lanza
       `git-manager.sh remove <nnn>`.
    5. Con 15, 16 u otro error, se para y se explica.
    6. Al acabar bien, se cierra el issue con `gh`/`glab` como ahora.
  - Hecho cuando el SKILL.md solo usa `git-manager.sh` para el git y su `description` dice lo que hace ahora.
- [✅] **`funcionamiento.md` y `resolver-conflictos.md`** de los cuatro skills.
  - Se revisa lo que digan de stash, squash o rebase que ya no haga un skill, y se deja igual en los cuatro.
  - Entre las operaciones del subagente deja de estar `stash pop` si ningún skill la usa ya. `do-git-commit` sigue
    usando `rebase`.
  - Hecho cuando `diff` entre los cuatro `funcionamiento.md` y entre los cuatro `resolver-conflictos.md` no da
    diferencias.
- [✅] **`README.md` raíz.** En la sección de los skills `do-git-*` y sus requisitos, decir que usan
  `git-manager.sh`, que deja el instalador.
- [✅] **Comprobar que todo funciona.** Probarlo a mano en una carpeta temporal, sin efectos fuera del ordenador:
  1. Un clon de prueba con un `origin` desnudo local y un `agents.config.json` con `ramaPrincipalDesarrollo`.
  2. Seguir a mano los pasos de git de cada skill tal como quedan escritos: `start`, un commit en el worktree, un
     commit en la base de origin que choca, `update` con conflicto, resolverlo, `--continue` y `close`.
  3. Comprobar que cada código de salida que trata un skill aparece en su SKILL.md.

  La parte de `gh`/`glab` no se prueba contra un servidor real.
