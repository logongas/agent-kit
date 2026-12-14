---
description: Qué hay que respetar al lanzar git desde el Engine o sus pruebas (nunca con variables GIT_* que elijan repositorio, TestMain con ClearInheritedRepo, sin la configuración de la persona, LC_ALL=C, nada se fuerza), qué hace Local, el git de una carpeta (clon o worktree) que solo escribe en local, sin ganchos ni fsmonitor, y no baja de lo publicado, cómo se clasifican sus errores (ErrLimit, RemoteError, ErrSeveralBranches, el error sin clase que es un clon roto), el techo del repositorio y cómo se comporta de verdad git en lo que condiciona el código (.git roto, config --local, clone en una carpeta vacía, operaciones a medias, el 128 de merge-base --is-ancestor con un commit que el clon no tiene y el 1 de rev-parse --verify).
---

# El git del Engine (paquete git)

Qué hace el paquete y por qué (el token en el entorno, sin reescribir la historia publicada) está en
[`doc.go`](/software-factory/engine/internal/integraciones/git/doc.go). Aquí va lo que no se ve ahí.

El paquete tiene [`Local`](#local-el-git-de-una-carpeta), el git de una carpeta (el clon del Engine o el
worktree de un issue), que solo escribe en local, y la función `RemoteSHA`, que pregunta a un repositorio por
su URL, sin clon. Lo usa `managers/workspace`. Lo que sube a GitHub, lo que toca la rama de desarrollo y los
merges son de [`gitmanager`](../gitmanager/gitmanager.md) (ADR-12 de [ADR.md](ADR.md)).

`NewLocal` y `RemoteSHA` reciben un `git.Runner` (alias de `proc.Runner`) y un `git.Token` (alias de
`secret.Secret`): quien usa el paquete no necesita importar `proc` ni `secret` solo para pasarlos
(ADR-06 de [`comun/ADR.md`](../../comun/ADR.md)). Son los mismos tipos: un `proc.Runner` y un `secret.Secret` valen.

## Nunca con variables `GIT_*` que elijan el repositorio

`proc` añade `Cmd.Env` a `os.Environ()`, así que cada orden git hereda el entorno del proceso. Con
`GIT_DIR`, `GIT_INDEX_FILE`, `GIT_WORK_TREE`… puestas (las de `git rev-parse --local-env-vars`,
más `GIT_NAMESPACE`), git trabaja en **ese** repositorio y no en el de su carpeta.

- **No se lanzan las pruebas ni el Engine con esas variables**, tampoco para «arreglar» algo del
  git de agent-kit. Un `GIT_DIR=$PWD/../.git GIT_INDEX_FILE=$PWD/../.git/index go test
  ./engine/internal/integraciones/git/` hizo que los helpers de las pruebas, que lanzan git en carpetas
  temporales, escribieran 18 commits «inicio» en el repositorio de agent-kit y dejaran su índice
  con solo un `README.md`. El árbol de trabajo no se tocó.
- **Si vuelve a pasar**: `git reset -q <último commit bueno>` (mixed: mueve la rama y rehace el
  índice sin tocar el árbol). Mientras no se arregle, **nada de `git clean`**: con ese índice todo
  sale como sin seguimiento y un `git clean -fd` lo borraría.
- **Un paquete nuevo que pruebe con git real** lleva un `TestMain` que llama a `git.ClearInheritedRepo()`
  y, si da error, lo escribe en `os.Stderr` y sale con 1 sin `m.Run`, como
  [`main_test.go`](/software-factory/engine/internal/integraciones/git/main_test.go). `main` tiene que
  llamarla lo primero, antes de lanzar nada. Sin eso el paquete se niega a lanzar git (ADR-03 de
  [ADR.md](ADR.md)), pero los helpers de las pruebas que lanzan git con `proc` directamente no tienen esa
  protección.
- El error del paquete y lo que se apunte en el log dicen el **nombre** de la variable, nunca su
  valor: un `GIT_CONFIG_PARAMETERS` heredado puede llevar un token.
- `TestInheritedRepoVarsAreGits` compara la lista con la del git instalado: si falla tras
  actualizar git, se añaden las variables nuevas.

## Sin la configuración de la persona

El Engine corre con el usuario de la persona. Cada orden lleva el entorno de `environment` en
[`command.go`](/software-factory/engine/internal/integraciones/git/command.go) para que solo cuenten el
`.git/config` del repositorio y ese entorno (ADR-02):

- En esta máquina `~/.gitconfig` tiene `credential.helper=store`: si GitHub rechazara el token,
  git subiría con las credenciales de la persona.
- **Al añadir una opción de git que haga falta** (proxy, CA, `core.*`…), va en el entorno de
  `environment` (subiendo `GIT_CONFIG_COUNT`, también el que repite `NewLocal`) o en la orden con `-c`,
  nunca en la configuración global. El proxy y la CA ya llegan por el entorno (`https_proxy`,
  `GIT_SSL_CAINFO`).
- Pide git ≥ 2.32 por `GIT_CONFIG_GLOBAL` (con uno más viejo se ignora sin avisar); la máquina ya
  pide 2.38 por git-manager.
- Los helpers de las pruebas (`setupGit`) usan el mismo `environment`: así la configuración de
  quien lanza las pruebas no cambia lo que preparan.
- **El techo** (`GIT_CEILING_DIRECTORIES`, la carpeta que contiene la de `Local`) no va en
  `environment` sino en `newWorkdir`, al crear el `Local`, porque depende de la carpeta: una orden
  sobre ella que no vaya por él no lo lleva, y con un `.git` roto iría contra el repositorio de más arriba (ver
  [Cómo se comporta de verdad git](#cómo-se-comporta-de-verdad-git)).

## Nada se fuerza

Una orden del paquete no puede llevar `-f`, ninguna opción que empiece por `--force`, un refspec
propio con `+`, `branch -D` ni `switch -C`. Lo vigila una prueba (ver [Pruebas](#pruebas)), no el linter. Lo
que haría falta con `git clean -f` se hace con `-c clean.requireForce=false clean` (`Local.Clean`).

## Local, el git de una carpeta

`NewLocal(run, dir, token, author)`, con `dir` absoluta: la raíz del clon o de un worktree, que puede no
existir todavía si se va a clonar en ella. Para leer vale un `author` vacío. Va sin ganchos ni fsmonitor
(ADR-13). Cada método y sus errores están en
[`local.go`](/software-factory/engine/internal/integraciones/git/local.go),
[`worktree.go`](/software-factory/engine/internal/integraciones/git/worktree.go) (lo que se usa en el worktree
en el que ha trabajado un agente) y [`read.go`](/software-factory/engine/internal/integraciones/git/read.go)
(las lecturas: `RevParse`, `Log`, `ChangedFiles`, `Dirs`…). `ConflictMarkers` (ADR-07) está en el paquete, pero
el Engine no lo usa: los bloques de conflicto los dice git-manager.

| Método | Qué hay que respetar |
|---|---|
| `Clone(url, rama)` | Deja `rama` como única rama local, en ella. La URL queda como la de `origin`: sin credenciales |
| `Fetch` | Con `--prune`: las ramas `origin/*` borradas en GitHub desaparecen |
| `HeadBranch` | `""` con HEAD separado |
| `RemoteIssueBranch(n)` | La rama `issue_<n>_*` de `origin` según el último `Fetch`, o `""`. Con varias, `ErrSeveralBranches`: el Engine no elige |
| `MergeInProgress` | Se pregunta a git por `MERGE_HEAD`, porque en un worktree `.git` es un fichero |
| `InProgress` | El merge, rebase (también `git am`), cherry-pick (también un revert o una secuencia) o bisect a medias, o `""` |
| `WorkingChanges` | También los sin seguir, uno a uno, y las dos rutas de un renombrado; los ignorados no. Con un merge a medias salen además los que trae y los que chocan |
| `CommitAll(msg, allowEmpty)` | Sin cambios devuelve `""` sin commit, salvo con `allowEmpty`. Con un merge a medias, error sin tocar nada |
| `CommitDir(msg, carpeta)` | `CommitAll` solo con los cambios de esa carpeta; los demás se quedan sin commitear |
| `ResetTo(sha)` | Error sin tocar nada con HEAD separado, sin `origin/<rama>` o con un `sha` que no la tiene en su historia. Deshace un merge a medias. No borra los ficheros sin seguir |
| `Clean` | Los cambios de los seguidos, preparados o no, y lo sin seguir; lo ignorado se queda (`node_modules`, `target`). Con un merge a medias, error sin tocar nada |
| `Switch(rama)` | Para lo que deja un agente que ha cambiado de rama o separado HEAD: olvida lo que haya a medias, tira los cambios y lo sin seguir y cambia de rama. No mueve ninguna rama |
| `StageAll` | `git add -A` sin commit: lo que ha cambiado quien resuelve un merge entra en su commit |
| `MergeChanges(rev)` | Los ficheros que no están ni como en HEAD ni como en `rev`: con un merge de `rev` a medias, los que ha puesto quien lo resuelve. Compara con una copia del índice, sin tocar el de la carpeta |
| `Worktrees` | La carpeta principal la primera, y también los worktrees borrados a mano sin quitarlos de git |

`ResetTo` y `HasCommit` de `origin/<rama>` miran las refs del clon: quien necesite lo último de GitHub llama
antes a `Fetch`. `Clean` usa `reset --hard` y no `checkout -- .`, que deja lo preparado con `git add` y lo
commitearía la sesión siguiente.

`RemoteSHA` se queda solo con la línea de la ref exacta, porque el patrón de `ls-remote` casa con el final de
la ref. Saber si una rama existe es cosa de git, no de GitHub: la función `git.RemoteSHA` pregunta por la URL
sin clon (la orden se lanza desde `/`, que no es ningún repositorio) y el método `RemoteSHA`, a `origin` desde
la carpeta.

## Errores

- **Límite vencido** (5 min por orden): error que envuelve `git.ErrLimit`, en cualquier orden,
  también `Clone` y `Fetch`. Se mira antes que el texto o el código de salida (ADR-01).
- **`*RemoteError`**: solo en las órdenes que hablan con el remoto, y solo si stderr trae uno de
  los textos de `isRemoteFailure` en
  [`errors.go`](/software-factory/engine/internal/integraciones/git/errors.go). El código de salida no sirve:
  git sale con 128 casi siempre (ADR-06). `Repository not found` no está en la lista: es un error sin
  clase.
- Un `fetch` de una rama que no existe en el remoto es un error sin clase, no `*RemoteError`.
- **`ErrSeveralBranches`**: el issue tiene más de una rama `issue_<n>_*` en `origin`.
- **`LC_ALL=C` es obligatoria**: con `LANG=es_ES` git escribe los errores en español y la
  clasificación por texto falla.
- **Un error sin clase al abrir o traer el clon en el arranque es un clon roto**:
  `managers/workspace` vacía la carpeta y vuelve a clonar una vez, y la segunda es fatal (ADR-01 de
  [`managers/workspace/ADR.md`](../../managers/workspace/ADR.md)). Por eso, en las órdenes que hablan con el
  remoto, un fallo que no es del clon tiene que salir como `*RemoteError` o `ErrLimit`. `OriginURL` sin
  `origin` da un error sin clase a propósito: un clon sin `origin` se arregla volviendo a clonar.

## Cómo se comporta de verdad git

- Con un `.git` roto o vacío en la carpeta, git no da «no es un repositorio»: busca uno hacia
  arriba y, si la carpeta está dentro de otro repositorio, la orden va contra ese. Lo corta
  `GIT_CEILING_DIRECTORIES` con la carpeta de encima.
- `git config --local --get <clave>` sale con 1 si falta la clave y con 128 si no está en un
  repositorio: solo el 1 es «no está».
- `git clone` funciona en una carpeta que ya existe si está vacía; con algo dentro falla. Por eso el
  arreglo del clon la vacía por dentro y clona en ella.
- `~/.config/git/ignore` y `~/.config/git/attributes` se leen **aunque** `GIT_CONFIG_GLOBAL=/dev/null`:
  son el valor por defecto de `core.excludesFile` y `core.attributesFile`, por eso se apagan aparte.
- `GIT_TERMINAL_PROMPT=0` no corta `credential.helper`, `GIT_ASKPASS` ni `SSH_ASKPASS`. Con
  `GIT_ASKPASS=` vacía git no prueba `core.askPass` ni `SSH_ASKPASS`.
- `GIT_DIR=` vacía no equivale a quitarla: git la toma como el repositorio y falla.
- `git branch` lista `(HEAD detached at …)` como si fuera una rama: para ver las ramas locales se
  usa `git for-each-ref refs/heads/`.
- `git reset --hard <rev>` da «ambiguous argument» si en la raíz hay un fichero que se llama como
  `rev`: va con `--` detrás.
- `git cat-file -e <rev>:<ruta>` sale con 128 tanto si falta el fichero como si falta `rev`; por
  eso `HasFile` resuelve antes el `rev`.
- `git ls-tree -d <rev> -- p` lista `p` misma; con `p/`, lo que hay dentro.
- `git diff --stat` sin ancho abrevia con `...` las rutas largas (de ahí `--stat=200`), y sin
  `core.quotePath=false` escribe las rutas con acentos entre comillas y con escapes octales.
- Con detección de renombrados, `git diff --name-only` da solo la ruta nueva de un fichero movido
  (ADR-04).
- Operaciones a medias (git 2.53), que condicionan `Switch`: `merge --abort` y `cherry-pick --abort` salen
  con 128 si se ha cambiado un fichero que el merge trajo sin conflicto, así que se olvidan con `--quit` y
  después `reset --hard`; `reset --hard` quita `MERGE_HEAD` y `CHERRY_PICK_HEAD`, pero no `.git/sequencer`, y
  con ella `switch` se niega; `rebase --quit` no olvida un `git am` a medias, que también deja `rebase-apply`
  (hace falta `am --quit`); un rebase parado en un conflicto deja HEAD separado.
- `clean -d` sin forzar no borra un repositorio git anidado.
- Si se mata `git merge` mientras corre el hook `pre-merge-commit`, **no** queda `MERGE_HEAD`: git lo escribe
  al volver el hook. Quedan HEAD sin mover y el índice con el merge, que deshace `Clean` (git 2.43).
- `git merge-base --is-ancestor a b` sale con 1 si `a` no está en la historia de `b`, pero con 128
  si el clon no tiene el commit `a`: no es un «no» sino un error. Por eso `IsAncestor` da error con
  un rev que no existe, y con un SHA que viene de fuera (el de una marca) se pregunta antes
  `HasCommit` (ADR-06 de [`managers/workspace/ADR.md`](../../managers/workspace/ADR.md)).
- `git rev-parse --verify --quiet <rev>^{commit}` sale con 1, sin escribir nada, justo cuando el
  objeto o la ref no existen: ese 1 es el «no» de `HasCommit`, que acepta un SHA o una ref. Con la
  ref de una rama remota (`refs/remotes/origin/issue_<n>_<slug>`) dice si el clon tiene esa rama sin tomar un
  error del clon por «no existe».
- `git ls-tree` toma las rutas literalmente (`c*` no expande); `--literal-pathspecs` no cambia
  nada ahí. `git cat-file --batch -Z` pide git 2.42 (la máquina pide 2.38).
- `git ls-remote origin refs/heads/<rama>` casa con el final de la ref: también saca
  `refs/heads/x/refs/heads/<rama>`.

## Pruebas

- Con git real: un bare como «origin» y clones en `t.TempDir()`. Las de `Local`
  ([`local_test.go`](/software-factory/engine/internal/integraciones/git/local_test.go)) usan además un
  worktree del clon, como el que crea git-manager.
- El límite de 5 min no se provoca con git real: se prueba la función pura `cmdError` con el
  `proc.Result` que da `proc` al vencer (`proc` no se falsea: se prueba con procesos reales).
- Lo que va en el entorno o en los argumentos se mira con un `git` falso al principio del `PATH`
  que vuelca `$@` y `env` y lanza el siguiente git del `PATH` (`fakeGit`).
- **Nada se fuerza** (ADR-11): `TestMain` pone primero en el `PATH` un `git` que registra los
  argumentos de cada orden y lanza el de verdad, y después de `m.Run` falla si alguna fuerza algo
  (`forced` en [`forced_test.go`](/software-factory/engine/internal/integraciones/git/forced_test.go)). De ahí:
  - Lo que prepara una prueba (commits, ramas, bares…) se lanza con `setupGit`, que usa `realGit` y no se
    registra. Si una prueba nueva lanza git de otra forma, lo que haga para prepararse cuenta como si fuera
    del paquete.
  - Solo se comprueba si todas las pruebas pasan, y solo con las órdenes de las pruebas lanzadas:
    con `-run` se mira una parte.
- Que no se lee la configuración de la persona se prueba con `HOME`, `XDG_CONFIG_HOME` y
  `GIT_ASKPASS` en carpetas temporales y un servidor que responde 401. Hay que poner
  `NO_PROXY=*`: con un proxy el 401 no llegaría y la prueba aprobaría en falso.
