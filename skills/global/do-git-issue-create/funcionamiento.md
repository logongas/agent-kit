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
   - guarda en un stash los cambios sin commitear de develop, si los hay;
   - baja lo último de develop;
   - crea el issue con su título, su descripción (`**Problema:**` / `**Solución:**`) y la etiqueta
     de su tipo;
   - crea la rama `issue_<nnn>_<titulo_acortado>` y su worktree en
     `../<repositorio>-wt-issue_<nnn>_<titulo_acortado>`, lo prepara (`npm ci`) y sube la rama;
   - vuelve a poner los cambios del stash.
2. **Trabajar** — en el worktree. La carpeta principal sigue en develop y se puede seguir usando el
   modo simple a la vez.
3. **Commitear** — `/do-git-commit` en el worktree (modo `completo`), las veces que haga falta:
   - commits con **solo la descripción** (sin tipo ni número de issue);
   - push de la rama del issue;
   - **nunca** crea ni cierra issues.
4. **Terminar** — `/do-git-issue-close [<nnn>]`, desde la carpeta principal en develop (si no se
   da el número, enseña los worktrees de issues abiertos y pregunta cuál):
   - busca el worktree y la rama que llevan el número del issue, se llamen como se llamen;
   - la rama del issue tiene que estar limpia (lo pendiente se commitea antes con
     `/do-git-commit` en el worktree);
   - guarda en un stash los cambios sin commitear de develop, si los hay;
   - baja lo último de develop;
   - si develop ha avanzado, lo junta en la rama del issue **dentro del worktree** (los conflictos
     los resuelve allí un subagente, nunca en develop; ver «Conflictos»);
   - hace un squash: todos los commits de la rama se quedan en **un solo commit** en develop,
     `<tipo>(#<nnn>):<título del issue>`, con el tipo sacado de la etiqueta del issue;
   - hace push de develop, cierra el issue y borra el worktree y la rama (local y en `origin`);
   - vuelve a poner los cambios del stash.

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
    issue y no en develop. El commit de merge desaparece con el squash de `do-git-issue-close`.
  - **develop → `rebase` sobre `origin/develop`.** Sus commits locales no están subidos, así que
    se reescriben sin problema y quedan después de los de `origin`: develop sigue siendo una línea
    recta, sin commits de merge.
- **Crear issues solo en develop.** `do-git-commit` nunca crea issues en un worktree ni en una rama
  con un número en su nombre. Si una rama con número está en la carpeta principal (no en un
  worktree), pregunta antes, porque `do-git-issue-close` no la encontraría.
- **Siempre lo último de develop.** Antes de crear o juntar nada se baja lo último con
  `git pull --ff-only`. Si develop tiene commits sin subir y se ha separado de `origin`, se para.
- **Stash automático** en `do-git-issue-create` y `do-git-issue-close`: los cambios sin commitear de
  develop se guardan **todos** (también los ficheros sin seguimiento) y se vuelven a poner al
  terminar o cuando el skill se para. Si el `pop` da conflictos, el stash no se borra.
- **Nada sin OK.** Antes de crear issues, commits o borrar nada, se enseña al usuario lo que se va
  a hacer y se espera su OK.
- **Conflictos: los resuelve un subagente.** Cuando un merge, un rebase o un `stash pop` da
  conflictos, el skill no se para: lanza un subagente (el prompt está en
  `agentes/resolver-conflictos.md`, dentro de la carpeta del skill) que busca qué pretendía cada
  lado (commits, issues, planes y wiki), conserva las dos intenciones, no inventa nada y lanza las
  comprobaciones del proyecto. El subagente solo edita ficheros: lo que toca git lo hace el skill.
  Luego el skill enseña una tabla con cómo ha resuelto cada trozo y pregunta qué hacer:
  - **Continuar**: termina la operación (`merge --continue`, `rebase --continue`...) y todo lo que
    le faltaba al skill (el push, cerrar issues, borrar el worktree, el `stash pop`...). En un
    rebase se pregunta en cada parada.
  - **Abortar**: aborta el merge o el rebase y deshace lo que había hecho el skill, salvo lo que ya
    esté subido a `origin`. En un `stash pop` solo se deshace el pop y el stash se queda. Cada
    `SKILL.md` tiene su sección «Conflictos» con su tabla de qué hace en cada sitio.
  - **Cambiar algo**: un subagente nuevo rehace la resolución con lo que pida el usuario.

  Nunca se fuerza nada (ni un `push --force`) para resolver un conflicto.
- **Ante cualquier otro problema, se para y se avisa.** Los skills no fuerzan nada y no arreglan el
  login de `gh`/`glab` (se remite a `gh auth login` o `glab auth login`).
