# Forma de trabajar con git: do-git-commit, do-git-issue-create, do-git-issue-close y do-git-update

Este fichero es el mismo en los cuatro skills. Explica la forma de trabajar del usuario y para qué
sirve cada skill dentro de ella. Si en algún momento hay dudas de qué hacer, se sigue lo que dice
este fichero; si aun así no está claro, se le pregunta al usuario.

## Configuración: `agents.config.json`

En la raíz del repositorio:

```json
{
    "repositorio": "gitlab",
    "ramaPrincipalDesarrollo": "release"
}
```

- **`ramaPrincipalDesarrollo`**: la rama principal de desarrollo, en la que acaba todo el trabajo y
  de la que salen las ramas de los issues. Si no está, es `develop`. En este fichero se le llama
  «develop» para abreviar.
- **`repositorio`**: si es GitHub (`gh`) o GitLab (`glab`). Solo hace falta cuando la URL de
  `origin` no lo dice (por ejemplo, un GitLab propio como `git.upv.es`). Si la URL dice una cosa y
  `repositorio` otra, es un error y los skills se paran.

`master` no lo tocan los skills: llevar develop a `master` se hace a mano.

## Dos modos de trabajar

### Modo simple: directamente en develop

Para cambios pequeños. Se trabaja en la **carpeta principal** del repositorio, en develop.

1. Se hacen los cambios en develop.
2. `/do-git-commit` (modo `simple`):
   - baja lo último de develop (`git pull --ff-only`);
   - agrupa los cambios por funcionalidad o arreglo y enseña una tabla para que el usuario dé el OK;
   - por cada grupo crea un issue (con la etiqueta de su tipo) y hace un commit
     `<tipo>(#<nnn>):<título del issue>`;
   - hace push de develop y cierra los issues.

El issue se crea y se cierra en el momento: sirve de registro de lo que ya está hecho.

### Modo completo: un issue con su rama y su worktree

Para trabajos largos, que se quieren aislar o hacer en paralelo con otras cosas.

1. **Empezar** — `/do-git-issue-create "<lo que hay que hacer>"`, desde la carpeta principal en
   develop:
   - crea el issue con su título, su descripción (`**Problema:**` / `**Solución:**`) y la etiqueta
     de su tipo;
   - con `git-manager.sh start`, crea desde lo último de `origin/develop` la rama
     `issue_<nnn>_<titulo_acortado>` y su worktree en
     `../issue_<nnn>_<titulo_acortado>`, y sube la rama;
   - prepara el worktree: lanza `just setup` y copia de la carpeta principal lo que git no lleva, los
     permisos locales de Claude Code y los enlaces de los skills y agentes de grupo.

   No toca los ficheros de la carpeta principal: sus cambios sin commitear y sus commits sin subir
   se quedan en ella y no entran en la rama.
2. **Trabajar** — en el worktree. La carpeta principal sigue en develop y se puede seguir usando el
   modo simple a la vez.
3. **Commitear** — `/do-git-commit` en el worktree (modo `completo`), las veces que haga falta:
   - commits con **solo la descripción** (sin tipo ni número de issue);
   - push de la rama del issue;
   - **nunca** crea ni cierra issues.
4. **Terminar** — `/do-git-issue-close [<nnn>]`, desde la carpeta principal en develop (si no se
   da el número, enseña los issues abiertos con worktree o con rama en `origin` y pregunta cuál):
   - busca el worktree y la rama que llevan el número del issue; si solo está la rama
     `issue_<nnn>_<titulo_acortado>` en `origin`, crea antes su worktree;
   - la rama del issue tiene que estar limpia (lo pendiente se commitea antes con
     `/do-git-commit` en el worktree);
   - con `git-manager.sh update`, junta lo último de `origin/develop` en la rama del issue **dentro
     del worktree** (los conflictos los resuelve allí un subagente, nunca en develop; ver
     «Conflictos»);
   - con `git-manager.sh close`, hace un squash: todos los commits de la rama se quedan en **un solo
     commit** en develop, `<tipo>(#<nnn>):<título del issue>`, con el tipo sacado de la etiqueta del
     issue; lo sube sin forzar y borra el worktree y la rama (local y en `origin`);
   - cierra el issue.

   El squash se hace en un worktree temporal sobre `origin/develop`: los cambios sin commitear de la
   carpeta principal no se tocan y sus commits sin subir no entran. Su develop solo avanza si la
   carpeta está limpia y se puede sin juntar historias.

Los pasos 1 a 3 también los puede hacer un agente en GitHub, con agent-cloud
(`/do-plan-aplicar` en cloud): si se lanza desde develop, crea el issue y su rama, solo en
`origin` y sin worktree, y deja en ella sus commits. No cierra el issue: se termina igual, con
`/do-git-issue-close`.

## Reglas comunes

- **Develop siempre igual.** Con los dos modos, en develop queda un commit por issue con el formato
  `<tipo>(#<nnn>):<título del issue>` y el issue cerrado. En la rama del issue los commits llevan
  solo la descripción, y desaparecen con el squash.
- **Tipos:** `feat` (funcionalidad nueva o cambio de funcionalidad), `fix` (arreglo de un error) y,
  si no, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci` o `chore`. Va como etiqueta del
  issue al crearlo.
- **Títulos y descripciones:** en infinitivo, primera letra en mayúscula y sin punto final
  («Crear una nueva pantalla de login»).
- **Dónde se lanza cada skill:**

  | Skill                 | Carpeta                       | Rama                              |
  |-----------------------|-------------------------------|-----------------------------------|
  | `do-git-issue-create` | principal                     | develop                           |
  | `do-git-commit`       | principal o worktree          | develop (modo `simple`) o la del issue (modo `completo`) |
  | `do-git-issue-close`  | principal                     | develop                           |
  | `do-git-update`       | principal o worktree          | develop (modo `rebase`) o la del issue (modo `merge`) |

- **Ponerse al día: `do-git-update`.** Trae a la rama actual lo último de `origin/develop` y hace
  push de la rama. Exige que no haya nada pendiente de commitear (ni siquiera ficheros sin
  seguimiento) y no hace stash. Según la rama:
  - **Rama de un issue → `merge` normal** de `origin/develop`. Su rama ya está subida y sus
    commits no se reescriben (no se fuerza nunca); los conflictos se resuelven en la rama del
    issue y no en develop. El commit de merge desaparece con el squash de `do-git-issue-close`. En
    el worktree de un issue lo hace con `git-manager.sh update`.
  - **develop → `rebase` sobre `origin/develop`.** Sus commits locales no están subidos, así que
    se reescriben sin problema y quedan después de los de `origin`: develop sigue siendo una línea
    recta, sin commits de merge.
- **Crear issues solo en develop.** `do-git-commit` nunca crea issues en un worktree ni en una rama
  con un número en su nombre. Si una rama con número está en la carpeta principal (no en un
  worktree), pregunta antes, porque `do-git-issue-close` solo la encontraría si se llama
  `issue_<nnn>_<titulo_acortado>` y está en `origin`.
- **Siempre lo último de develop.** Antes de crear o juntar nada se baja lo último de `origin`. En
  el modo simple, `do-git-commit` lo hace con `git pull --ff-only`: si develop tiene commits sin
  subir y se ha separado de `origin`, se para. En el modo completo se trabaja sobre
  `origin/develop`.
- **El git de las ramas de issue lo hace `git-manager.sh`**, que deja el instalador del kit: crear la
  rama y su worktree, traerles develop, el squash y el borrado. Nunca fuerza nada.
- **Nada sin OK.** Antes de crear issues, commits o borrar nada, se enseña al usuario lo que se va
  a hacer y se espera su OK.
- **Conflictos: los resuelve un subagente.** Cuando un merge o un rebase da conflictos, el skill no
  se para: lanza un subagente (el prompt está en `agentes/resolver-conflictos.md`, dentro de la
  carpeta del skill) que busca qué pretendía cada lado (commits, issues, planes y wiki), conserva
  las dos intenciones, no inventa nada y lanza las comprobaciones del proyecto. El subagente solo
  edita ficheros: lo que toca git lo hace el skill. Luego el skill enseña una tabla con cómo ha
  resuelto cada trozo y pregunta qué hacer:
  - **Continuar**: termina la operación (`git-manager.sh update --continue`, `git merge --continue`
    o `git rebase --continue`) y todo lo que le faltaba al skill (el push, cerrar issues, borrar el
    worktree...). En un rebase se pregunta en cada parada.
  - **Abortar**: aborta el merge o el rebase y deshace lo que había hecho el skill, salvo lo que ya
    esté subido a `origin`. Cada `SKILL.md` tiene su sección «Conflictos» con lo que hace en cada
    sitio.
  - **Cambiar algo**: un subagente nuevo rehace la resolución con lo que pida el usuario.

  Nunca se fuerza nada (ni un `push --force`) para resolver un conflicto.
- **Ante cualquier otro problema, se para y se avisa.** Los skills no fuerzan nada y no arreglan el
  login de `gh`/`glab` (se remite a `gh auth login` o `glab auth login`).
