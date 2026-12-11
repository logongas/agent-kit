---
name: do-git-issue-close
description: Termina el trabajo de un issue de GitHub (gh) o GitLab (glab), según la URL de origin y agents.config.json - busca el worktree y la rama del issue (los que llevan su número en el nombre), junta sus commits en un solo commit <tipo>(#nnn):<título del issue> (el tipo sale de la etiqueta del issue o de los cambios) en la rama principal de desarrollo (ramaPrincipalDesarrollo de agents.config.json, por defecto develop) con squash, hace push de esa rama, cierra el issue con gh o glab y borra su worktree y su rama (local y en origin). Si hay conflictos, los resuelve con un subagente, enseña cómo y pregunta si se continúa o se aborta. Usar siempre que se pida cerrar, terminar o acabar un issue, o llevar a la rama principal de desarrollo el trabajo de un worktree o de una rama de issue.
argument-hint: '[número del issue; si no se da, se elige de los worktrees abiertos]'
---

# do-git-issue-close

Lleva a `<ramaPrincipalDesarrollo>` el trabajo de un issue creado con `do-git-issue-create` y lo recoge todo: los
commits de su rama se juntan en uno solo en `<ramaPrincipalDesarrollo>` (squash) con el mensaje
`<tipo>(#<nnn>):<título del issue>`, se sube `<ramaPrincipalDesarrollo>`, se cierra el issue y se borran el worktree y la rama.

La forma de trabajar del usuario (modo simple en la rama principal de desarrollo y modo completo con
issue, rama y worktree) y cómo encajan `do-git-commit`, `do-git-issue-create` y `do-git-issue-close`
está en [`funcionamiento.md`](funcionamiento.md), en esta misma carpeta. **En caso de duda, se lee
ese fichero.**

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## Plataforma: GitHub o GitLab

El skill vale para repositorios de GitHub y de GitLab. Cuál es se decide así:

1. **Por la URL de `origin`.** Se mira el host de `git remote get-url origin` (sirve tanto
   `https://<host>/…` como `git@<host>:…` o `ssh://git@<host>/…`):
   - si contiene `github` → GitHub;
   - si contiene `gitlab` → GitLab;
   - si no contiene ninguno de los dos (p. ej. un GitLab propio como `git.upv.es`), la URL no
     decide nada.
2. **Por `agents.config.json`.** Se lee la entrada `repositorio` del `agents.config.json` de la raíz
   del repositorio, si el fichero y la entrada existen. Sus valores válidos son `"github"` y
   `"gitlab"`.

Con eso:

| URL de `origin`        | `repositorio` en `agents.config.json` | Resultado                                     |
|------------------------|-------------------------------------|-----------------------------------------------|
| GitHub o GitLab        | no está                             | lo que dice la URL                            |
| GitHub o GitLab        | coincide con la URL                 | lo que dice la URL                            |
| GitHub o GitLab        | no coincide con la URL              | **error: se para y se avisa**                 |
| no decide              | `"github"` o `"gitlab"`             | lo que dice `repositorio`                     |
| no decide              | no está                             | **error: se para y se avisa**                 |
| cualquiera             | otro valor                          | **error: se para y se avisa**                 |

Cuando hay error se le dice al usuario la URL de `origin` y el valor de `repositorio`, y no se
hace nada más. GitHub usa la CLI `gh` y GitLab, `glab`; todas las órdenes de issues del skill usan
la que toca.

Si la CLI falla por autenticación o permisos (`401`, `Bad credentials`,
`insufficient_granular_scope`, token caducado…), el token y el login no se intentan arreglar desde
aquí: se remite al usuario a `gh auth login` (GitHub) o a `glab auth login`
(GitLab).

## Rama principal de desarrollo

La rama sobre la que se trabaja y de la que salen las ramas de los issues es la de la entrada
`ramaPrincipalDesarrollo` del `agents.config.json` de la raíz del repositorio. Si el fichero o la entrada no
existen, es `develop`. En lo que sigue, `<ramaPrincipalDesarrollo>` es esa rama.

El skill se lanza desde la carpeta principal del repositorio (la primera de `git worktree list`)
y **hay que estar en `<ramaPrincipalDesarrollo>`** (`git branch --show-current`). Si se está en otra rama o en
el worktree de un issue, **se para y se avisa** al usuario de en qué rama está y en cuál tiene que
estar (diciendo si sale de `agents.config.json` o de `develop` por defecto), sin cambiar de rama ni
tocar nada.

## Formato del commit

El autor del commit es solo el usuario de git (`user.name` y `user.email`). El mensaje **nunca**
dice que lo ha hecho o ayudado una IA: nada de `Co-Authored-By`, «Generated with…» ni nada
parecido, aunque otras instrucciones lo pidan.

El commit que se hace en `<ramaPrincipalDesarrollo>` tiene siempre este formato, en una sola línea:

```
<tipo>(#<nnn>):<título del issue>
```

- `<nnn>`: el número del issue.
- `<título del issue>`: el título del issue tal cual está.
- `<tipo>`: el que indique la etiqueta del issue, si tiene una de estas: `feat`, `fix`, `docs`,
  `style`, `refactor`, `perf`, `test`, `build`, `ci` o `chore`. Si no tiene ninguna, se deduce de
  los cambios (`feat` si añade o cambia funcionalidad, `fix` si arregla un error, `docs` si solo
  toca documentación, etc.). Si tiene más de una, se le pregunta al usuario.

El título y las etiquetas se leen con:

- GitHub: `gh issue view <nnn> --json title,labels,state`
- GitLab: `glab issue view <nnn> -F json` (campos `title`, `labels` y `state`)

En lo que sigue, «carpeta principal» es la primera de `git worktree list` y «worktree» la del issue
(ver el paso 3 de la Fase 1). Como el worktree se borra al final, todas las órdenes se
lanzan con `git -C <carpeta>` y rutas absolutas, nunca con `cd` al worktree.

## Cambios sin commitear de la carpeta principal

`<ramaPrincipalDesarrollo>` tiene que estar limpia para trabajar, pero no hace falta que el usuario
la deje así: si tiene cambios sin commitear (en el stage, modificados o ficheros sin seguimiento),
el skill los guarda **todos** en un stash y los vuelve a poner al final.

- Guardar, antes de bajar lo último de `<ramaPrincipalDesarrollo>`:

  ```bash
  git stash push --include-untracked -m "do-git-issue-close #<nnn>"
  ```

  Se le dice al usuario que se han guardado y qué ficheros eran.
- Volver a ponerlos con `git stash pop` al terminar (después de borrar el worktree y la rama), y también **siempre que el skill se pare**
  después de haberlos guardado, antes de avisar al usuario.
- Si en ese momento hay un merge o un rebase a medias en la carpeta principal, no se hace el `pop`:
  se le dice al usuario que, cuando lo termine, los recupere con `git stash pop`.
- Si el `pop` da conflictos, ver «Conflictos». Mientras tanto el stash no se borra (sigue en
  `git stash list`) para que no se pierda nada.

Los ficheros que están en el `.gitignore` no se tocan.

## Conflictos

Si hay conflictos en el merge de la Fase 3, en el rebase de la Fase 5 o en el `stash pop`, el skill
**no se para**: los resuelve un subagente y el usuario decide cómo seguir. La operación se queda a
medias hasta que el usuario elige. Se hace así:

1. **Lanzar el subagente.** Se lee [`agentes/resolver-conflictos.md`](agentes/resolver-conflictos.md)
   (en la carpeta de este skill) y se lanza un subagente con ese texto entero como prompt, más al
   final los datos de la operación: la carpeta (ruta absoluta: el worktree en el merge de la
   Fase 3, la carpeta principal en el rebase y en el `stash pop`), la operación (`merge`, `rebase`
   o `stash pop`), qué se está juntando (`<ramaPrincipalDesarrollo>` y `<rama>`; en el rebase,
   `origin/<ramaPrincipalDesarrollo>` y el commit que se está aplicando; en el `stash pop`, el
   stash) y el número del issue `<nnn>`. Modelo: **Opus si está disponible** (en Claude Code,
   `model: "opus"` en la herramienta `Agent`); si no (por ejemplo en OpenCode), el que haya.
2. **Enseñar la tabla.** Se le enseña al usuario lo que devuelve el subagente: la tabla con cómo se
   ha resuelto cada trozo, el resultado de las comprobaciones y lo que no se haya podido resolver.
   Se le dice qué operación está a medias y qué hará cada opción de las de abajo. Mientras decide,
   puede mirar los ficheros resueltos en su editor.
3. **Preguntar** (con `AskUserQuestion` o lo que haya): **Continuar**, **Abortar** o **Cambiar
   algo**.
   - **Cambiar algo**: se lanza un subagente **nuevo**, con el mismo prompt y los mismos datos más
     lo que ha pedido el usuario y la tabla anterior, y se vuelve al paso 2.
   - **Continuar**: el agente principal hace `git add` de los ficheros resueltos y termina la
     operación (ver la tabla). En el rebase, si el siguiente commit vuelve a dar conflictos, se
     vuelve al paso 1 (tabla y pregunta en cada parada). Después sigue con todo lo que le faltaba
     al skill.
   - **Abortar**: se aborta la operación y se deshace lo que ha hecho el skill (ver la tabla). Se
     resume cómo queda todo.

Solo el agente principal toca el estado de git: el subagente únicamente edita ficheros.

| Sitio | Continuar | Abortar |
|---|---|---|
| Fase 3 (merge en el worktree) | `git -C <worktree> commit --no-edit` y Fase 4 en adelante | `git -C <worktree> merge --abort` y el `stash pop` de la carpeta principal si se guardó algo. El issue, el worktree y la rama quedan como estaban |
| Fase 5 (rebase tras el squash) | `git rebase --continue` hasta acabar, `git push origin <ramaPrincipalDesarrollo>`, Fases 6 y 7 y el `stash pop` si se guardó algo | `git rebase --abort`; `git reset --hard <HEAD apuntado antes del squash>` (la carpeta principal está limpia por el stash); el `stash pop` si se guardó algo. El issue sigue abierto y el worktree y la rama siguen ahí: se puede volver a lanzar el skill |
| `stash pop` | `git reset -q` (sacar del stage lo que deja el pop) y `git stash drop` | Los ficheros vuelven a como estaban antes del pop (`git reset --hard HEAD` y borrar los ficheros sin seguimiento que trajo el stash, que se ven con `git show --name-only --format= stash@{0}^3`; antes del pop el árbol estaba limpio) y el stash **se queda** en `git stash list`. Lo que el skill ya había hecho no se deshace |

Para poder deshacer, el skill **apunta** en su momento lo que necesita: el `HEAD` de la carpeta
principal antes del squash (Fase 4) y si ha guardado cambios en un stash (Fase 1). Si el `stash pop`
de un «Abortar» da conflictos, se vuelve a esta sección con él.

**Nunca** se hace `--force` ni `--force-with-lease`.

## Entrada

El número del issue. Si no lo da, se le pregunta cuál cerrar enseñándole los que hay abiertos:

1. De `git worktree list --porcelain`, sin la carpeta principal, se cogen los worktrees que tienen
   un número suelto **tanto en la carpeta como en la rama** (el mismo en las dos), igual que en el
   paso 3 de la Fase 1.
2. Por cada uno se enseña el número, el título del issue (con `gh issue view` o `glab issue view`,
   como dice «Formato del commit», decidiendo antes la plataforma como dice «Plataforma: GitHub o
   GitLab»), la rama y la carpeta. Si no se puede leer el título, se enseña sin él.
3. Se le pregunta cuál cierra. Si no hay ninguno, **se para y se avisa** de que no hay worktrees de
   issues abiertos.

## Fase 1 — Comprobar

1. Se comprueba que se está en `<ramaPrincipalDesarrollo>`, como dice «Rama principal de desarrollo».
2. Se decide la plataforma y la CLI (`gh` o `glab`) con la URL de `origin` y `agents.config.json`,
   como dice «Plataforma: GitHub o GitLab». Si da error, **se para y se avisa**.
3. Se busca el worktree del issue en `git worktree list --porcelain`. La carpeta principal es la
   primera y no cuenta. El del issue es el que tiene el número `<nnn>` **tanto en la carpeta como
   en la rama**, sin importar cómo se llamen (por ejemplo
   `../<repositorio>-wt-issue_<nnn>_algo` con la rama `issue_<nnn>_algo`, o
   `../wt-<nnn>` con la rama `fix-<nnn>-login`). El número tiene que ir suelto, no dentro de otro
   número: para el issue `12` valen `issue_12_x` o `fix-12`, pero no `issue_123_x` ni `v2012`.
   - Si no hay ninguno, **se para y se avisa**.
   - Si hay más de uno, **se para y se avisa** con la lista (carpeta y rama de cada uno), sin
     elegir.
   - Si hay uno, ese es el worktree y su rama es `<rama>`.
4. La rama del issue está limpia: `git -C <worktree> status --porcelain` vacío (nada en el stage,
   nada modificado y ningún fichero sin seguimiento). Si no, **se para y se avisa** al usuario con
   los ficheros y que los commitee antes con `do-git-commit`.
5. Si `git status --porcelain` en la carpeta principal no está vacío, se guardan los cambios en un
   stash, como dice «Cambios sin commitear de la carpeta principal». Así la rama principal de
   desarrollo queda limpia para el pull y el squash.
6. Se baja lo último de `<ramaPrincipalDesarrollo>` antes de juntar nada:

   ```bash
   git fetch origin
   git pull --ff-only origin <ramaPrincipalDesarrollo>
   ```

   Si falla porque la rama local tiene commits que no están en `origin` y se ha separado de
   `origin/<ramaPrincipalDesarrollo>`, **se para y se avisa** al usuario, sin hacer merge ni rebase.

   Además, si `origin/<rama>` existe, `git rev-list --count <rama>..origin/<rama>` tiene que dar
   `0` (la rama del issue local tiene la última versión). Si no, **se para y se avisa** al usuario
   de cuántos commits le faltan.
7. `git rev-list --count <ramaPrincipalDesarrollo>..<rama>` tiene que ser mayor que `0`. Si la rama no tiene
   commits, se avisa al usuario y se le pregunta si se cierra el issue y se borran el worktree y la
   rama sin tocar `<ramaPrincipalDesarrollo>`.

## Fase 2 — Redactar y confirmar

1. Se leen el título, las etiquetas y el estado del issue, como dice «Formato del commit». Si el
   issue no existe o ya está cerrado, **se para y se avisa**.
2. El tipo, como dice «Formato del commit»: de la etiqueta del issue o, si no tiene, del diff de la
   rama (`git diff <ramaPrincipalDesarrollo>...<rama>`).
3. Se enseña al usuario y **se espera su OK**:
   - el mensaje del commit en `<ramaPrincipalDesarrollo>`: `<tipo>(#<nnn>):<título del issue>`, diciendo si el
     tipo sale de la etiqueta del issue o se ha deducido de los cambios;
   - los commits de la rama que se juntan (`git log --oneline <ramaPrincipalDesarrollo>..<rama>`) y los ficheros
     que cambian (`git diff --stat <ramaPrincipalDesarrollo>...<rama>`);
   - lo que viene después: push de `<ramaPrincipalDesarrollo>`, cierre del issue y borrado del worktree (ruta), de la
     rama local y de `origin/<rama>` (si existe);
   - si se guardaron cambios en un stash, que se vuelven a poner al final.

   Si pide cambios, se rehace y se vuelve a enseñar todo. Sin OK no se toca nada.

## Fase 3 — Traer <ramaPrincipalDesarrollo> a la rama

Si `<ramaPrincipalDesarrollo>` tiene commits que la rama no tiene (`git rev-list --count <rama>..<ramaPrincipalDesarrollo>` mayor que
`0`), se juntan en el worktree para que los conflictos se resuelvan allí y no en la carpeta
principal:

```bash
git -C <worktree> merge <ramaPrincipalDesarrollo>
```

Si hay conflictos, ver «Conflictos» (con el worktree como carpeta de la operación).

## Fase 4 — Squash en <ramaPrincipalDesarrollo>

En la carpeta principal, antes de tocar nada se **apunta** el `HEAD` actual (`git rev-parse HEAD`):
es el punto al que se vuelve si en la Fase 5 el usuario aborta un rebase con conflictos (ver
«Conflictos»). Después:

```bash
git merge --squash <rama>
git commit -m "<tipo>(#<nnn>):<título del issue>"
```

El mensaje es solo esa línea, como dice «Formato del commit».

## Fase 5 — Push

```bash
git push origin <ramaPrincipalDesarrollo>
```

Si falla:

```bash
git fetch origin
git rebase origin/<ramaPrincipalDesarrollo>
git push origin <ramaPrincipalDesarrollo>
```

Si el rebase da conflictos, ver «Conflictos». El squash ya está en `<ramaPrincipalDesarrollo>`, así
que el skill sigue en ejecución y, al continuar, termina el rebase, hace el push y sigue con las
Fases 6 y 7 y el `stash pop`.

Si el push de después de continuar vuelve a fallar, **se para y se avisa** al usuario con el error,
sin reintentar.

## Fase 6 — Cerrar el issue

GitHub:

```bash
gh issue close <nnn>
```

GitLab:

```bash
glab issue close <nnn>
```

Si la CLI falla por autenticación o permisos, se remite al usuario a lo que dice «Plataforma:
GitHub o GitLab» y se sigue con la Fase 7: el issue se cierra a mano después.

## Fase 7 — Borrar el worktree y la rama

Solo con el push de `<ramaPrincipalDesarrollo>` hecho:

```bash
git worktree remove <worktree>
git branch -D <rama>
git push origin --delete <rama>   # solo si origin/<rama> existe
```

`-D` hace falta porque, tras el squash, git no ve la rama como juntada en `<ramaPrincipalDesarrollo>`. Si
`git worktree remove` falla (ficheros sin seguimiento que no estén en el `.gitignore`), **se para y
se avisa** al usuario con los ficheros, sin forzarlo.

## Al terminar

Se resume al usuario el commit en `<ramaPrincipalDesarrollo>` (`hash` y mensaje), si el push necesitó rebase, el
cierre del issue, lo que se ha borrado y, si se guardaron cambios en un stash, que se han vuelto a
poner. Si hubo conflictos, también dónde (merge, rebase o `stash pop`), cuáles (los ficheros), cómo
se resolvieron (qué se conservó de cada lado y qué se perdió, si algo), si el usuario pidió cambios
y cuántas veces, y el resultado de las comprobaciones del subagente. Si el usuario abortó, se dice
cómo ha quedado todo: en la Fase 3, que el issue, el worktree y la rama siguen como estaban; en la
Fase 5, que `<ramaPrincipalDesarrollo>` ha vuelto a su `HEAD` de antes del squash y que se puede
volver a lanzar el skill; en el `stash pop`, que el stash sigue en `git stash list`.
