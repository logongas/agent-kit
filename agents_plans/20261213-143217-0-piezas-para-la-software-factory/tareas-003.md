---
description: Fase 3 - la carpeta git-manager/ con git-manager.sh (start, status, update con --continue y --abort, push, close repetible con --verificar y --fichero, remove), sus tests con repositorios git reales, el instalador que la enlaza siempre y su documentación.
---

# Fase 3 · git-manager

Al acabar existe `git-manager/git-manager.sh`, que el instalador enlaza siempre en `~/.local/bin`. Hace el git de
las ramas de issue para quien lo llame (los skills `do-git-*` y, más adelante, la Software Factory). No sabe nada
de sus llamadores ni de GitHub o GitLab: solo git. Todavía no lo usa nadie; eso es la fase 4.

**Convenciones**, copiadas de `github/` (`github/github-issue.sh` y `github/lib/common.sh`):
- `#!/usr/bin/env bash`, `set -euo pipefail` y `root="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"`.
- La implementación va en `git-manager/lib/` (regla «la raíz solo dice qué se lanza» del `AGENTS.md` raíz), con
  prefijo `gmc_` para funciones y `GMC_` para variables.
- `--help` por subcomando, `--json` en una línea, errores `git-manager.sh: error: ...` en stderr y comentarios del
  código en inglés.
- Necesita bash 4 y git 2.38 o posterior (por `git merge-tree --write-tree`). Si falta alguno, sale con 5.

**Referencias de lo que hace hoy la SF, para copiar la lógica, no el código:**
- `software-factory/engine/internal/integraciones/git/`:
  - `merge.go`: `MergeConflicts`, `SquashCommit`, `ConflictMarkers` (un bloque es `<<<<<<< ` al principio de
    línea, una línea exacta `=======` y `>>>>>>> ` al principio de línea);
  - `remote.go`: clasificación de errores de push, `RemoteSHA` y `DeleteRemoteBranch`;
  - `repo.go`: el entorno y el token;
  - `inherited.go`.
- `software-factory/engine/internal/managers/workspace/`: `conflict.go` y `commits.go`.
- `software-factory/engine/internal/factory/finish.go`: `checkClose` y `pushedClose`, en `respond.go`.

**Qué hacen hoy los skills:** `skills/global/do-git-issue-create/SKILL.md`, `do-git-update/SKILL.md` y
`do-git-issue-close/SKILL.md`.

## La interfaz (contrato de esta fase)

**Opciones globales**, en cualquier posición:
- `--repo DIR`: la carpeta principal del repositorio. Por defecto, la del directorio actual: la primera entrada de
  `git worktree list`, así que vale lanzarlo desde un worktree.
- `--base RAMA`: por defecto, `ramaPrincipalDesarrollo` del `agents.config.json` de la carpeta principal (leída con
  `sed`, como `human-markdown/lib/pre-commit`), y si no está, `develop`.
- `--token T`, o la variable `GIT_MANAGER_TOKEN`.
- `--json` y `-h`/`--help`.

**Entorno de cada llamada a git:**
- `LC_ALL=C`, para leer los mensajes de git.
- `GIT_TERMINAL_PROMPT=0` si hay token.
- Al arrancar se quitan `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` y similares heredados.
- Con token, la cabecera de autorización va solo por `GIT_CONFIG_COUNT/KEY_n/VALUE_n`, con
  `http.<esquema>://<host de origin>/.extraheader`:
  - en GitHub, `Authorization: Basic base64(x-access-token:<token>)`;
  - en un host que contenga `gitlab`, `Basic base64(oauth2:<token>)`, apuntado en la wiki como no comprobado.

  El token nunca va en argv ni en ficheros, y todo mensaje de error lo tapa.

**El issue `N`:**
- Su rama es `issue_<N>_<slug>`.
- Su worktree se encuentra como en los skills: entre las entradas de `git worktree list --porcelain` (menos la
  principal), la que tiene `N` como número aislado (sin dígitos pegados) en el nombre de la carpeta y en el de la
  rama.
- Si no hay ninguna, sale con 3; si hay varias, con 2, listándolas.

**Códigos de salida:**

| Código | Significado |
|---|---|
| 0 | Bien |
| 1 | Error de git no clasificado |
| 2 | Uso |
| 3 | No encontrado |
| 4 | Autenticación o permisos |
| 5 | Falta un requisito |
| 10 | Hay conflictos |
| 11 | La rama base no está dentro del issue |
| 12 | Origin se ha movido: push rechazado, o la rama remota tiene commits que no están en local |
| 13 | La verificación ha fallado |
| 14 | No hay nada que fusionar |
| 15 | El worktree no está limpio |
| 16 | El squash ya está publicado pero no es igual que el issue |

**Nunca** `--force`, `--force-with-lease`, `+refspec`, `rebase`, `reset --hard` de algo publicado ni `switch -C`.
`branch -D` solo para la rama local del issue, en `close` (tras comprobar el squash) y en `remove`.

## Tareas

- [✅] **Esqueleto.**
  - `git-manager/git-manager.sh` (ejecutable) y `git-manager/lib/common.sh`, con:
    - las opciones globales y la base;
    - el token y el entorno;
    - errores, códigos y requisitos;
    - la búsqueda del worktree de un issue;
    - el detector de bloques de conflicto.
  - `main` con `case` de subcomandos y `help`.
  - `git-manager/README.md`, en español: requisitos, opciones, la tabla de subcomandos, los códigos, ejemplos y cómo
    se prueba.
  - Tests en `git-manager/tests/` con `unittest`. Cada test crea en una carpeta temporal un repositorio «origin»
    desnudo y un clon con la rama base. Así se prueba con git de verdad, sin red, y se lanza la orden como
    subproceso.
  - Hecho cuando `git-manager.sh --help` funciona y pasan los tests del esqueleto: la base por config y por
    defecto, la búsqueda por número (0, 1 y varias) y que el token no aparece en ningún mensaje.
- [✅] **`start N SLUG [--carpeta DIR]`.**
  1. Valida que `SLUG` es `[a-z0-9_]+`; si no, sale con 2.
  2. `fetch`.
  3. Crea la rama, según el caso:
     - si `issue_N_SLUG` existe en origin, crea el worktree sobre ella;
     - si existe solo en local, la usa;
     - si no existe, `git worktree add -b <rama> <ruta> origin/<base>` y `push -u`.
  4. La ruta es `<DIR>/<carpeta del repo>-wt-<rama>`, con `DIR` por defecto la carpeta padre del repositorio. Si
     ya hay un worktree de ese issue, no hace nada.
  5. No toca la carpeta principal.

  Salida: la ruta del worktree; `--json`: `{rama, worktree, sha, creada}`. Tests: nueva, ya existe en origin, ya
  existe el worktree, slug malo. Hecho cuando pasan.
- [✅] **`status N [--desde SHA] [--contiene SHA]`.**
  - Hace `fetch` y da en JSON:
    - `rama` y `worktree`;
    - `limpio`: si `status --porcelain` está vacío;
    - `merge_en_curso`;
    - `por_delante` y `por_detras` respecto a `origin/<rama>` (`null` si no existe);
    - `base_dentro`: si `origin/<base>` es ancestro de la rama;
    - `conflictos`: la lista que prevé `git merge-tree --write-tree --name-only` con `origin/<base>`, o `[]`.
  - Con `--desde SHA`, añade `desciende_de` (el SHA existe y es ancestro de HEAD; comprobar antes que el commit
    existe).
  - Con `--contiene SHA`, añade `contiene`.
  - Con cualquiera de los dos, añade `bloques`: los bloques de conflicto (`fichero:línea`) que quedan en los
    ficheros cambiados desde `--desde`, sin contar los que son iguales que en `--contiene`.
  - Texto: una línea por campo. Tests para cada campo. Hecho cuando pasan.
- [✅] **`update N`, `update N --continue` y `update N --abort`.**
  - **`update N`:**
    1. Si el worktree no está limpio, sale con 15.
    2. `fetch`.
    3. Si `origin/<rama>` tiene commits que no están en local, hace un avance rápido si se puede; si han
       divergido, sale con 12.
    4. Si la base ya está dentro, sale con 0 («nada que traer»).
    5. Si `merge-tree` no prevé conflictos, `merge --no-edit origin/<base>` en el worktree y push.
    6. Si los prevé, lanza ese merge, lo deja a medias y sale con 10. En `--json`: `{conflictos:[ficheros]}`.
  - **`--continue`:**
    1. Exige un merge en curso; si no lo hay, sale con 2.
    2. Comprueba que en los ficheros en conflicto (`git diff --name-only --diff-filter=U`) no quedan bloques. Si
       quedan, sale con 10 y los lista.
    3. `git add` de esos ficheros, `commit --no-edit` y push.
  - **`--abort`:** `merge --abort`.
  - El push sigue la tarea `push`.
  - Tests: nada que traer, merge limpio, conflicto, `--continue` con bloques, `--continue` bien, `--abort`, worktree
    sucio, origin divergido. Hecho cuando pasan.
- [✅] **`push N`.**
  - Sube la rama del issue: `push origin <rama>:refs/heads/<rama>`, o `-u` si no existe en origin.
  - Si `ls-remote` ya da ese SHA, no hace nada.
  - Si lo rechazan por no ser un avance rápido, sale con 12.
  - Clasifica los errores leyendo stderr, como `remote.go` de la SF:
    - un rechazo del servidor (protección de rama o hook) sale con 1, con las líneas `remote:` en el mensaje;
    - un fallo de red o de autenticación, con 4.
  - Tests. Hecho cuando pasan.
- [✅] **`close N -m MENSAJE [--fichero DESTINO=ORIGEN]... [--verificar ORDEN]`.**
  1. Si el worktree no está limpio, sale con 15.
  2. Sube la rama del issue como `push`; si origin tiene commits que no están en local, sale con 12.
  3. `fetch`. Si `origin/<base>` no es ancestro de la rama, sale con 11.
  4. **Repetible**: busca en `origin/<base>`, desde el `merge-base`, un commit con ese mensaje cuyo árbol sea el de
     la rama, sin contar los `--fichero`. Si lo hay, salta al paso 9.
  5. Crea un worktree temporal desacoplado en `origin/<base>`, hace `merge --squash <rama>` y, si no hay cambios,
     sale con 14.
  6. Copia cada `ORIGEN` a `DESTINO` (ruta relativa al repositorio) y hace `git update-index --add -- DESTINO`.
     Después hace el commit con `MENSAJE`.
  7. Con `--verificar`, lanza `sh -c ORDEN` en el worktree temporal, con `GIT_MANAGER_WORKTREE=<ruta>` y
     `GIT_MANAGER_SQUASH=<sha>` en el entorno. Si no sale con 0, borra el worktree temporal y sale con 13 sin
     subir nada.
  8. `push origin <sha>:refs/heads/<base>`. Si lo rechazan, sale con 12 (quien llama lanza `update` y repite).
  9. Comprobación: `git diff --name-only --no-renames <squash> <rama>`, sin los `DESTINO`, tiene que salir vacío.
     Si no, sale con 16 y la lista. Ya está publicado y no se deshace.
  10. Limpieza:
      - borra la rama remota solo si `ls-remote` da el SHA comprobado;
      - `git worktree remove` del worktree del issue, sin forzar: si quedan ficheros sin seguir, sale con 15 y los
        lista;
      - `branch -D` de la rama local;
      - borra el worktree temporal;
      - si la carpeta principal está en la base y limpia, avanza su rama base con `merge --ff-only origin/<base>`;
        si no, lo avisa en stderr.

  Salida: el SHA del squash; `--json`: `{squash, rama, rama_remota_borrada, base_local_actualizada}`.

  Tests: bien, base fuera (11), rechazo (12, simulado con un commit en origin entre pasos), verificar falla (13 y
  nada subido), nada que fusionar (14), fichero extra en el squash, repetir tras un corte después del push, rama
  remota movida (no se borra) y carpeta principal sucia (no se toca). Hecho cuando pasan.
- [✅] **`remove N [--conservar-remota]`.**
  - `git worktree remove` sin forzar (si quedan ficheros sin seguir, sale con 15).
  - `branch -D` de la rama local.
  - Salvo con `--conservar-remota`, `push origin --delete` de la rama (que no exista no es un error).
  - Tests. Hecho cuando pasan.
- [✅] **El instalador.**
  - En `bin/lib/agent-kit-install.py`, una sección `# ---------- git-manager ----------` junto a la de github, con
    `instalar_git_manager()`, que hace `enlazar_lanzador("git-manager.sh", KIT / "git-manager" / "git-manager.sh",
    "")` si el fichero existe.
  - Se llama desde `main` justo después de `instalar_github()`, siempre.
  - Se actualiza el docstring del módulo, que dice qué órdenes deja siempre.
  - Tests en `bin/tests/test_agent_kit_install.py`, copiando la clase `GithubTest`: deja el enlace con
    `--solo-global`, un fichero real en su sitio se deja y se avisa, y en Windows solo el enlace para Git Bash, sin
    `.cmd`.
  - Hecho cuando `python3 -m unittest discover -s bin/tests` pasa.
- [✅] **Documentación del kit.**
  - `AGENTS.md` raíz:
    - la línea de `git-manager/` en «Estructura»;
    - un punto «git-manager» como el de «github»;
    - `git-manager/` en la lista de herramientas de la decisión de `lib/`;
    - en «Windows», el enlace `git-manager.sh` para Git Bash.
  - `INSTALACION.md`: dónde dice qué órdenes deja siempre, la lista de Windows y el árbol.
  - `git-manager/AGENTS.md` no hace falta: `github/` tampoco lo tiene.
- [✅] **Comprobar que todo funciona.**
  - `python3 -m unittest discover -s git-manager/tests` y `python3 -m unittest discover -s bin/tests` pasan
    enteros.
  - `bash -n git-manager/git-manager.sh git-manager/lib/*.sh` no da errores.
  - Una prueba a mano en una carpeta temporal, con un origin desnudo: `start`, un commit, `update`, `close -m ...
    --verificar true`.
  - `agent-kit-install.sh --solo-global` deja `~/.local/bin/git-manager.sh` apuntando al kit.
