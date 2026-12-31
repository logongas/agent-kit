---
name: do-git-issue-create
description: Crea un issue de GitHub (gh) o GitLab (glab), según la URL de origin y agents.config.json, a partir de la descripción que da el usuario, y para trabajar en él crea con git-manager.sh, desde la rama principal de desarrollo (ramaPrincipalDesarrollo de agents.config.json, por defecto develop), una rama issue_nnn_titulo_acortado, subida a origin, y su git worktree en ../issue_nnn_titulo_acortado, y lo prepara (just setup, los permisos locales de Claude Code y los enlaces de los skills y agentes de grupo). No toca los ficheros de la carpeta principal. Usar siempre que se pida crear o abrir un issue nuevo, empezar a trabajar en un issue, o crear una rama o un worktree para un issue.
argument-hint: '<descripción del issue>'
---

# do-git-issue-create

Crea un issue de GitHub o GitLab y, para trabajar en él sin tocar la carpeta del proyecto, una rama y un
`git worktree` que salen de `origin/<ramaPrincipalDesarrollo>`. El git lo hace `git-manager.sh`, que deja
el instalador del kit: el skill no crea ramas ni worktrees ni hace push por su cuenta.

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

## Entrada

La descripción del issue que da el usuario, en texto libre (por ejemplo, «Hay que crear una nueva
pantalla de login»). Si no la da, se le pide.

## Fase 1 — Comprobar

1. Se comprueba que se está en `<ramaPrincipalDesarrollo>`, como dice «Rama principal de desarrollo».
2. Se decide la plataforma y la CLI (`gh` o `glab`) con la URL de `origin` y `agents.config.json`,
   como dice «Plataforma: GitHub o GitLab». Si da error, **se para y se avisa**.
3. Se comprueba que está `git-manager.sh` (`command -v git-manager.sh`). Si no está, **se para** y se
   le dice al usuario que lance `agent-kit-install.sh --update`: así no queda un issue creado
   sin su rama.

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

Desde la carpeta principal:

```bash
git-manager.sh start <nnn> <título acortado> --json
```

Crea la rama `issue_<nnn>_<título acortado>` (por ejemplo `issue_34_crear_nueva_pantalla_login`) desde
lo último de `origin/<ramaPrincipalDesarrollo>`, crea su worktree al lado de la carpeta principal, en
una carpeta que se llama exactamente como la rama (por ejemplo
`../issue_34_crear_nueva_pantalla_login`), y sube la rama a `origin`. No toca los ficheros de la carpeta
principal, así que sus cambios sin commitear y sus commits sin subir se quedan en ella y no entran en
la rama.

Si va bien, escribe `{"rama":…,"worktree":…,"sha":…,"creada":…}`: de ahí salen la rama y la ruta del
worktree. Los avisos (`git-manager.sh: warning: …`) se le dicen al usuario.

- `"creada": true`: la rama es nueva. Se sigue con la fase 5.
- `"creada": false`: ya había una rama o un worktree para ese número, cosa rara con un issue recién
  creado, y puede tener trabajo de otra cosa. **Se para y se avisa** al usuario con la rama y la
  carpeta que dice el JSON, sin prepararlo, borrarlo ni cambiarlo.

Si `start` sale con un código distinto de 0, **se para y se avisa** al usuario con el código y el error
que ha escrito. El issue ya creado se deja como está y se le dice su número. No se intenta hacer a
mano con git lo que ha fallado.

| Código | Qué ha pasado | Qué se le dice además |
|---|---|---|
| 1 | Error de git: la carpeta del worktree ya existe y no está vacía, la rama está abierta en otra carpeta, el servidor o un hook `pre-push` rechaza el push, u otro | Qué hay que quitar o arreglar, según el error. El skill no borra nada |
| 2 | Uso incorrecto, o hay varios worktrees con ese número | Los worktrees que lista, si son varios |
| 3 | No hay `origin`, o `<ramaPrincipalDesarrollo>` no está en `origin` | Que revise el remoto y `ramaPrincipalDesarrollo` |
| 4 | Autenticación, permisos o no se llega a `origin` | Que revise la red y las credenciales de git de `origin`; no se intentan arreglar desde aquí |
| 5 | Falta un requisito (bash 4, git 2.38) | Cuál es |
| 12 | La rama ya existía y ha divergido de la de `origin`, o `origin` se ha movido y rechaza el push | Que la rama local y la de `origin` tienen commits distintos; el skill no las junta |
| otro | Un fallo no previsto | Nada más |

Si el error dice que el worktree está pero la rama no se ha subido (`run start again`), se le dice
también la carpeta. Cuando el usuario arregle la causa, se repite el mismo `start` (sin crear otro
issue), que termina de subirla, y se sigue con la fase 5: ahí `"creada": false` es lo normal.

## Fase 5 — Preparar el worktree

El worktree solo trae lo que está en git. Para poder trabajar en él:

1. Lo que necesita la app: `just setup` desde la raíz del worktree, como dice el skill `k-just`. Puede tardar varios
   minutos: se lanza en segundo plano y se espera a que acabe. Si no hay `justfile`, `just` no está instalado o la
   receta no existe o está `sin_implementar`, no se instala nada por otro camino: se avisa al usuario de que el
   worktree está sin preparar y por qué, y se sigue.
2. Si la carpeta principal tiene `.claude/settings.local.json` (los permisos locales de Claude
   Code, que no se versionan), se copia a la misma ruta del worktree.
3. Los skills y agentes de grupo (java, angular…) que deja `agent-kit-install.sh` son enlaces que git ignora, así que
   tampoco llegan. Se copian, desde la carpeta principal, con esta orden, cambiando solo la ruta de la primera línea:

   ```bash
   worktree="<ruta absoluta del worktree>"
   for enlace in .claude/skills/* .claude/agents/*; do
     [ -L "$enlace" ] || continue
     destino="$worktree/$enlace"
     if [ -e "$destino" ] || [ -L "$destino" ]; then continue; fi
     if git -C "$worktree" check-ignore -q "$enlace"; then
       mkdir -p "${destino%/*}" && cp -P "$enlace" "$destino"
     else
       echo "Sin copiar, git no lo ignora en el worktree: $enlace"
     fi
   done
   ```

   Solo copia enlaces y no pisa nada. Si no hay ninguno, no hace nada. Si dice que alguno se queda sin copiar, se avisa
   al usuario de cuáles y de que falta commitear el `.gitignore` del proyecto.

Si `just setup` falla, se avisa al usuario con el error y se sigue: el worktree y la rama ya valen.

## Al terminar

Se resume al usuario el número y la URL del issue, la rama, la ruta absoluta del worktree, los avisos
de `start` si los hubo y si la preparación dio algún error.
