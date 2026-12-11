---
name: do-git-update
description: Pone la rama actual al día con la rama principal de desarrollo (ramaPrincipalDesarrollo de agents.config.json, por defecto develop) y hace push de la rama. En la rama de un issue (en un worktree o con un número en su nombre) baja origin/<ramaPrincipalDesarrollo> y la fusiona con un merge normal, para resolver los conflictos en la rama del issue. En <ramaPrincipalDesarrollo>, en la carpeta principal, hace un rebase sobre origin/<ramaPrincipalDesarrollo>, para que sus commits queden después de los de origin sin commits de merge. Exige que no haya nada pendiente de commitear. Si hay conflictos, los resuelve con un subagente, enseña cómo y pregunta si se continúa o se aborta. Usar siempre que se pida actualizar la rama, traer lo último de develop, fusionar develop, sincronizar con origin o hacer un rebase de develop.
argument-hint: ''
---

# do-git-update

Trae a la rama actual lo último de `<ramaPrincipalDesarrollo>` y, al acabar, hace push de la rama.
Cómo lo trae depende de dónde se lance:

| Dónde se lanza | Modo | Qué hace |
|----------------|------|----------|
| una rama de issue (en un worktree o con un número en el nombre) | `merge` | `git merge origin/<ramaPrincipalDesarrollo>` (merge normal) y push de la rama |
| `<ramaPrincipalDesarrollo>`, en la carpeta principal | `rebase` | `git rebase origin/<ramaPrincipalDesarrollo>` y push de la rama |

La forma de trabajar del usuario y cómo encajan este skill y `do-git-commit`, `do-git-issue-create` y
`do-git-issue-close` está en [`funcionamiento.md`](funcionamiento.md), en esta misma carpeta. **En
caso de duda, se lee ese fichero.**

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## Por qué son distintos

- **Rama de issue → merge.** La rama del issue ya está subida a `origin` y sus commits no se pueden
  reescribir (un rebase obligaría a un `push --force`, que está prohibido). Con el merge, los
  conflictos con `<ramaPrincipalDesarrollo>` se resuelven aquí, en la rama del issue, y nunca en
  `<ramaPrincipalDesarrollo>`. El commit de merge no molesta: `do-git-issue-close` junta todos los
  commits de la rama en uno (squash) y desaparece.
- **`<ramaPrincipalDesarrollo>` → rebase.** Sus commits locales todavía no se han subido, así que
  se pueden reescribir sin afectar a nadie. Con el rebase quedan después de los de `origin` y la
  historia sigue siendo una línea recta, sin commits de merge, con un solo commit por issue.

## Rama principal de desarrollo

La rama sobre la que se trabaja y de la que salen las ramas de los issues es la de la entrada
`ramaPrincipalDesarrollo` del `agents.config.json` de la raíz del repositorio. Si el fichero o la
entrada no existen, es `develop`. En lo que sigue, `<ramaPrincipalDesarrollo>` es esa rama.

El modo depende de dónde se lance el skill. La carpeta principal es la primera de
`git worktree list`; se está en un worktree si `git rev-parse --show-toplevel` es otra carpeta. La
rama es la de `git branch --show-current`.

- Modo `rebase`: en la carpeta principal y en `<ramaPrincipalDesarrollo>`.
- Modo `merge`: en una rama distinta de `<ramaPrincipalDesarrollo>` y, además, en un worktree o con
  algún número en el nombre de la rama (por ejemplo `issue_34_login` o `fix-34`).
- En cualquier otro caso (por ejemplo, `<ramaPrincipalDesarrollo>` en un worktree, otra rama sin
  número en la carpeta principal o `HEAD` suelto) **se para y se avisa** al usuario de dónde está y
  cuál es `<ramaPrincipalDesarrollo>` (diciendo si sale de `agents.config.json` o de `develop` por
  defecto), sin cambiar de rama ni tocar nada.

## Fase 1 — Comprobar

1. Se decide el modo, como dice «Rama principal de desarrollo». Si no es ninguno, **se para y se
   avisa**.
2. **El workspace tiene que estar limpio.** `git status --porcelain` tiene que salir vacío: sin
   cambios en ficheros, sin cambios en el stage y sin ficheros sin seguimiento. Si no, **se para y
   se avisa** al usuario con lo que hay pendiente y se le dice que lo commitee antes
   (`do-git-commit`). No se hace stash, ni commit, ni se descarta nada.
3. `git fetch origin`. Si `origin/<ramaPrincipalDesarrollo>` no existe, **se para y se avisa**.
4. Solo en el modo `merge`: si `origin/<rama>` existe (`<rama>` es la rama actual),
   `git rev-list --count HEAD..origin/<rama>` tiene que dar `0` (la rama local tiene lo último de
   su propia rama en `origin`). Si no, **se para y se avisa** al usuario de cuántos commits faltan,
   sin hacer pull, merge ni nada más.

## Fase 2 — Traer lo último

### Modo `merge`

```bash
git merge --no-edit origin/<ramaPrincipalDesarrollo>
```

Un merge normal: si la rama tiene commits propios y `<ramaPrincipalDesarrollo>` ha avanzado, crea un
commit de merge con el mensaje por defecto de git. Si no hay nada que traer, git lo dice y no hace
nada. Si hay conflictos, ver «Conflictos».

### Modo `rebase`

```bash
git rebase origin/<ramaPrincipalDesarrollo>
```

Los commits locales que no están en `origin` quedan después de los de `origin`. Si no hay commits
locales, es un avance rápido. Si no hay nada que traer, git lo dice y no hace nada. Si hay
conflictos, ver «Conflictos».

### Conflictos

En los dos modos, si hay conflictos el skill **no se para**: los resuelve un subagente y el usuario
decide cómo seguir. El merge o el rebase se queda a medias hasta que el usuario elige. Se hace así:

1. **Lanzar el subagente.** Se lee [`agentes/resolver-conflictos.md`](agentes/resolver-conflictos.md)
   (en la carpeta de este skill) y se lanza un subagente con ese texto entero como prompt, más al
   final los datos de la operación: la carpeta (ruta absoluta de la carpeta donde se está), la
   operación (`merge` o `rebase`), qué se está juntando (la rama y `origin/<ramaPrincipalDesarrollo>`;
   en un `rebase`, también el commit que se está aplicando) y el número del issue si la rama lo
   lleva. Modelo: **Opus si está disponible** (en Claude Code, `model: "opus"` en la herramienta
   `Agent`); si no (por ejemplo en OpenCode), el que haya.
2. **Enseñar la tabla.** Se le enseña al usuario lo que devuelve el subagente: la tabla con cómo se
   ha resuelto cada trozo, el resultado de las comprobaciones y lo que no se haya podido resolver.
   Se le dice qué operación está a medias (`merge` o `rebase`) y qué hará cada opción de las de
   abajo. Mientras decide, puede mirar los ficheros resueltos en su editor.
3. **Preguntar** (con `AskUserQuestion` o lo que haya): **Continuar**, **Abortar** o **Cambiar
   algo**.
   - **Cambiar algo**: se lanza un subagente **nuevo**, con el mismo prompt y los mismos datos más
     lo que ha pedido el usuario y la tabla anterior, y se vuelve al paso 2.
   - **Continuar**: el agente principal hace `git add` de los ficheros resueltos y termina la
     operación (ver la tabla). En el modo `rebase`, si el siguiente commit vuelve a dar conflictos,
     se vuelve al paso 1 (tabla y pregunta en cada parada). Después sigue la Fase 3 (push).
   - **Abortar**: se aborta la operación (ver la tabla). No hay nada más que deshacer y no se hace
     el push. Se resume cómo queda la rama.

Solo el agente principal toca el estado de git: el subagente únicamente edita ficheros.

| Modo | Continuar | Abortar |
|---|---|---|
| `merge` (rama de issue) | `git merge --continue` (o `git commit --no-edit`) y Fase 3 (push) | `git merge --abort`. Nada más |
| `rebase` (`<ramaPrincipalDesarrollo>`) | `git rebase --continue` hasta acabar y Fase 3 (push) | `git rebase --abort`. Nada más |

**Nunca** se hace `--force` ni `--force-with-lease`.

## Fase 3 — Push

Siempre, también cuando no había nada que traer, con `<rama>` = la rama actual:

```bash
git push origin <rama>
```

- Si `origin/<rama>` no existe (la rama nunca se ha subido), `git push -u origin <rama>`.
- **Nunca** se hace `--force` ni `--force-with-lease`. En el modo `rebase` no hace falta: los
  commits locales no estaban en `origin`, así que el push es un avance rápido.
- Si el push falla (por ejemplo, alguien ha subido algo justo en medio), **se para y se avisa** al
  usuario con el error, sin reintentar ni rehacer nada. Basta con lanzar el skill otra vez.

## Al terminar

Se resume al usuario: el modo, qué se ha traído (cuántos commits de `origin/<ramaPrincipalDesarrollo>`
o «nada que traer»), si se ha creado un commit de merge, y que se ha hecho el push de la rama. Si ha habido conflictos,
también cuáles (los ficheros), cómo se resolvieron (qué se conservó de cada lado y qué se perdió, si
algo), si el usuario pidió cambios y cuántas veces, y el resultado de las comprobaciones del
subagente. Si el usuario abortó, se dice que la rama ha quedado como estaba y que no se ha hecho el
push.
