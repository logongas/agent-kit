---
name: do-git-issue-create
description: Crea un issue de GitHub (gh) o GitLab (glab), según la URL de origin y agents.config.json, a partir de la descripción que da el usuario, y para trabajar en él crea desde la rama principal de desarrollo (ramaPrincipalDesarrollo de agents.config.json, por defecto develop) una rama issue_nnn_titulo_acortado y su git worktree en ../<repositorio>-wt-issue_nnn_titulo_acortado, lo prepara (npm ci) y sube la rama a origin. Si el stash pop da conflictos, los resuelve con un subagente, enseña cómo y pregunta si se continúa o se aborta. Usar siempre que se pida crear o abrir un issue nuevo, empezar a trabajar en un issue, o crear una rama o un worktree para un issue.
argument-hint: '<descripción del issue>'
---

# do-git-issue-create

Crea un issue de GitHub o GitLab y, para trabajar en él sin tocar la carpeta del proyecto, una rama y un
`git worktree` que salen de `<ramaPrincipalDesarrollo>`.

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

El título del issue será la descripción del commit final (`<tipo>(#<nnn>):<título del issue>`),
así que se escribe pensando en eso.

## Cambios sin commitear de la carpeta principal

`<ramaPrincipalDesarrollo>` tiene que estar limpia para trabajar, pero no hace falta que el usuario
la deje así: si tiene cambios sin commitear (en el stage, modificados o ficheros sin seguimiento),
el skill los guarda **todos** en un stash y los vuelve a poner al final.

- Guardar, antes de bajar lo último de `<ramaPrincipalDesarrollo>`:

  ```bash
  git stash push --include-untracked -m "do-git-issue-create"
  ```

  Se le dice al usuario que se han guardado y qué ficheros eran.
- Volver a ponerlos con `git stash pop` al terminar (después de subir la rama), y también **siempre que el skill se pare**
  después de haberlos guardado, antes de avisar al usuario.
- Si en ese momento hay un merge o un rebase a medias en la carpeta principal, no se hace el `pop`:
  se le dice al usuario que, cuando lo termine, los recupere con `git stash pop`.
- Si el `pop` da conflictos, ver «Conflictos». Mientras tanto el stash no se borra (sigue en
  `git stash list`) para que no se pierda nada.

Los ficheros que están en el `.gitignore` no se tocan.

## Conflictos

Si hay conflictos en el `stash pop`, el skill **no se para**: los resuelve un subagente y el usuario
decide cómo seguir. El `pop` se queda a medias hasta que el usuario elige. Se hace así:

1. **Lanzar el subagente.** Se lee [`agentes/resolver-conflictos.md`](agentes/resolver-conflictos.md)
   (en la carpeta de este skill) y se lanza un subagente con ese texto entero como prompt, más al
   final los datos de la operación: la carpeta (ruta absoluta de la carpeta principal), la
   operación (`stash pop`), qué se está juntando (el stash `do-git-issue-create` y
   `<ramaPrincipalDesarrollo>`) y el número del issue `<nnn>`, si ya se ha creado. Modelo: **Opus si
   está disponible** (en Claude Code, `model: "opus"` en la herramienta `Agent`); si no (por
   ejemplo en OpenCode), el que haya.
2. **Enseñar la tabla.** Se le enseña al usuario lo que devuelve el subagente: la tabla con cómo se
   ha resuelto cada trozo, el resultado de las comprobaciones y lo que no se haya podido resolver.
   Se le dice que el `stash pop` está a medias y qué hará cada opción de las de abajo. Mientras
   decide, puede mirar los ficheros resueltos en su editor.
3. **Preguntar** (con `AskUserQuestion` o lo que haya): **Continuar**, **Abortar** o **Cambiar
   algo**.
   - **Cambiar algo**: se lanza un subagente **nuevo**, con el mismo prompt y los mismos datos más
     lo que ha pedido el usuario y la tabla anterior, y se vuelve al paso 2.
   - **Continuar**: el agente principal hace `git add` de los ficheros resueltos y termina la
     operación (ver la tabla). Después sigue con todo lo que le faltaba al skill.
   - **Abortar**: se aborta el `pop` (ver la tabla). Se resume cómo queda todo.

Solo el agente principal toca el estado de git: el subagente únicamente edita ficheros.

| Sitio | Continuar | Abortar |
|---|---|---|
| `stash pop` | `git reset -q` (sacar del stage lo que deja el pop) y `git stash drop` | Los ficheros vuelven a como estaban antes del pop (`git reset --hard HEAD` y borrar los ficheros sin seguimiento que trajo el stash, que se ven con `git show --name-only --format= stash@{0}^3`; antes del pop el árbol estaba limpio) y el stash **se queda** en `git stash list`. Lo que el skill ya había hecho (el issue, la rama, el worktree y el push de la rama) no se deshace |

**Nunca** se hace `--force` ni `--force-with-lease`.

## Entrada

La descripción del issue que da el usuario, en texto libre (por ejemplo, «Hay que crear una nueva
pantalla de login»). Si no la da, se le pide.

## Fase 1 — Comprobar

1. Se comprueba que se está en `<ramaPrincipalDesarrollo>`, como dice «Rama principal de desarrollo».
2. Se decide la plataforma y la CLI (`gh` o `glab`) con la URL de `origin` y `agents.config.json`,
   como dice «Plataforma: GitHub o GitLab». Si da error, **se para y se avisa**.
3. Si `git status --porcelain` en la carpeta principal no está vacío, se guardan los cambios en un
   stash, como dice «Cambios sin commitear de la carpeta principal».
4. Se baja lo último de `<ramaPrincipalDesarrollo>`:

   ```bash
   git fetch origin
   git pull --ff-only origin <ramaPrincipalDesarrollo>
   ```

   Si falla porque la rama local tiene commits que no están en `origin` y se ha separado de
   `origin/<ramaPrincipalDesarrollo>`, **se para y se avisa** al usuario, sin hacer merge ni rebase.

## Fase 2 — Redactar y confirmar

Con la descripción del usuario se redacta:

1. **Título del issue**: en infinitivo, primera letra en mayúscula y sin punto final. «Hay que crear una nueva pantalla de login» →
   `Crear una nueva pantalla de login`.
2. **Descripción del issue**: la intención, sin detalles técnicos, en dos líneas:

   ```
   **Problema:** qué pasa o qué falta.
   **Solución:** cómo se quiere resolver.
   ```

   Si el problema no se deduce de lo que ha dicho el usuario, no se inventa: se deja como
   `**Problema:** pendiente` y se le pregunta.
3. **Título acortado**: el título en minúsculas, sin tildes (`ñ` → `n`), quitando artículos,
   preposiciones, conjunciones y muletillas («hay que», «se debe»…), con las palabras unidas por
   `_`, solo `a-z`, `0-9` y `_`, y como mucho 5 palabras. `Crear una nueva pantalla de login` →
   `crear_nueva_pantalla_login`.
4. **Tipo**: se deduce de la descripción (`feat` si es funcionalidad nueva o un cambio de
   funcionalidad, `fix` si es un error; si no, `docs`, `style`, `refactor`, `perf`, `test`,
   `build`, `ci` o `chore`). Va como etiqueta del issue y es el `<tipo>` del commit que hará
   `do-git-issue-close`. Si no está claro, se le pregunta al usuario.

Se enseña al usuario el título, la descripción, el tipo, la rama y la carpeta del worktree (con `nnn` en
lugar del número, que aún no existe) y **se espera su OK**. Si pide cambios, se rehace y se vuelve
a enseñar todo. Sin OK no se crea nada.

## Fase 3 — Crear el issue

GitHub:

```bash
gh issue create -t "<Título>" -b "<descripción>" -l <tipo>
```

GitLab:

```bash
glab issue create -t "<Título>" -d "<descripción>" -l <tipo> -y
```

En GitHub la etiqueta tiene que existir antes: si `gh label list` no la tiene, se crea con
`gh label create <tipo>`. En GitLab no hace falta, `glab` la crea si no existe.

El número `nnn` se saca de la URL que devuelve (GitHub: `.../issues/nnn`; GitLab:
`.../-/work_items/nnn` o `.../-/issues/nnn`).

Si la CLI falla por autenticación o permisos, **se para** y se remite al usuario a lo que dice
«Plataforma: GitHub o GitLab».

## Fase 4 — Crear la rama y el worktree

- Rama: `issue_<nnn>_<título acortado>`, por ejemplo `issue_34_crear_nueva_pantalla_login`.
- Worktree: al mismo nivel que la carpeta del repositorio, con su nombre seguido de `-wt-` y el
  nombre de la rama, por ejemplo `../cfp-marketing-wt-issue_34_crear_nueva_pantalla_login`.

```bash
git worktree add -b <rama> ../<repositorio>-wt-<rama> <ramaPrincipalDesarrollo>
```

Si la rama o la carpeta ya existen, **se para y se avisa** al usuario, sin borrar ni sobrescribir
nada. El issue ya creado se deja como está y se le dice su número.

## Fase 5 — Preparar el worktree

El worktree solo trae lo que está en git. Para poder trabajar en él:

1. Dependencias de npm: en cada carpeta del worktree con un `package-lock.json` versionado
   (`git ls-files '*package-lock.json'`), `npm ci`, con Node 24 (si existe `nvm` (Linux), antes `nvm alias default 24`, como dice `CLAUDE.md`; si no (Windows o sin nvm), comprobar con `node -v` que es la 24 y, si no lo es, avisar y seguir).
2. Si la carpeta principal tiene `.claude/settings.local.json` (los permisos locales de Claude
   Code, que no se versionan), se copia a la misma ruta del worktree.

Si `npm ci` falla, se avisa al usuario con el error y se sigue: el worktree y la rama ya valen.

## Fase 6 — Subir la rama

```bash
git -C ../<repositorio>-wt-<rama> push -u origin <rama>
```

Así la rama está también en GitHub o GitLab y los `git push` del worktree ya saben adónde ir.

## Al terminar

Se resume al usuario el número y la URL del issue, la rama, la ruta absoluta del worktree, si
la preparación dio algún error y, si se guardaron cambios en un stash, que se han vuelto a poner.
Si el `stash pop` dio conflictos, también cuáles (los ficheros), cómo se resolvieron (qué se
conservó de cada lado y qué se perdió, si algo), si el usuario pidió cambios y cuántas veces, y el
resultado de las comprobaciones del subagente. Si el usuario abortó, se dice cómo ha quedado todo:
que el stash sigue en `git stash list` y que el issue, la rama y el worktree siguen creados.
