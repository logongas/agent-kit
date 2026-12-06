---
description: Qué hay que respetar al lanzar git desde el Engine o sus pruebas (nunca con variables GIT_* que elijan repositorio, TestMain con ClearInheritedRepo, sin la configuración de la persona, LC_ALL=C, nada se fuerza), cómo deshacer un merge o un squash a medias y añadir los extra, cómo se clasifican sus errores (ErrLimit, RemoteError, ErrRejected, PushRefusedError, el error sin clase que es un clon roto), el techo del repositorio, en qué estados falla SwitchDev y cómo se comporta de verdad git en lo que condiciona el código (.git roto, config --local, clone en una carpeta vacía, un pre-merge-commit que falla o que se mata, el 128 de merge-base --is-ancestor con un commit que el clon no tiene y el 1 de rev-parse --verify).
---

# El git del Engine (paquete git)

Qué hace el paquete y por qué (token en el entorno, sin reescribir la historia, la rama de
desarrollo como única rama local, el techo del repositorio) está en
[`doc.go`](/software-factory/engine/internal/integraciones/git/doc.go). Aquí va lo que no se ve ahí.

`Open` y `Clone` reciben un `git.Runner` (alias de `proc.Runner`) y un `git.Token` (alias de
`secret.Secret`): quien abre o clona un repositorio con git no necesita importar `proc` ni `secret`, y
`managers/workspace` no los importa (ADR-06 de [`comun/ADR.md`](../../comun/ADR.md)). Son los mismos tipos: un
`proc.Runner` y un `secret.Secret` valen.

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
- **Un paquete nuevo que pruebe con git real** (`factory`, `managers/sandboxes`…) lleva un `TestMain` que
  llama a `git.ClearInheritedRepo()` y, si da error, lo escribe en `os.Stderr` y sale con 1 sin
  `m.Run`, como [`main_test.go`](/software-factory/engine/internal/integraciones/git/main_test.go). `main` tiene
  que llamarla lo primero, antes de lanzar nada. Sin eso `Repo` se niega a lanzar git (ADR-03 de [ADR.md](ADR.md)), pero los
  helpers de las pruebas que lanzan git con `proc` directamente no tienen esa protección.
- El error de `Repo` y lo que se apunte en el log dicen el **nombre** de la variable, nunca su
  valor: un `GIT_CONFIG_PARAMETERS` heredado puede llevar un token.
- `TestInheritedRepoVarsAreGits` compara la lista con la del git instalado: si falla tras
  actualizar git, se añaden las variables nuevas.

## Sin la configuración de la persona

El Engine corre con el usuario de la persona. Cada orden lleva el entorno de `environment` en
[`repo.go`](/software-factory/engine/internal/integraciones/git/repo.go) para que solo cuenten el `.git/config`
del clon y ese entorno (ADR-02):

- En esta máquina `~/.gitconfig` tiene `credential.helper=store`: si GitHub rechazara el token,
  git subiría con las credenciales de la persona.
- **Al añadir una opción de git que haga falta** (proxy, CA, `core.*`…), va en el entorno de
  `environment` (subiendo `GIT_CONFIG_COUNT`) o en la orden con `-c`, nunca en la configuración
  global. El proxy y la CA ya llegan por el entorno (`https_proxy`, `GIT_SSL_CAINFO`).
- Pide git ≥ 2.32 por `GIT_CONFIG_GLOBAL` (con uno más viejo se ignora sin avisar); la máquina ya
  pide 2.38 por `merge-tree --write-tree`.
- Los helpers de las pruebas (`setupGit`) usan el mismo `environment`: así la configuración de
  quien lanza las pruebas no cambia lo que preparan.
- **El techo** (`GIT_CEILING_DIRECTORIES`, la carpeta que contiene el clon) no va en
  `environment` sino al crear el `Repo` (`Open` y `Clone`), porque depende del clon: una orden sobre el clon que no
  vaya por `Repo` no lo lleva, y con un `.git` roto iría contra el repositorio de más arriba (ver
  [Cómo se comporta de verdad git](#cómo-se-comporta-de-verdad-git)).

## Nada se fuerza

Una orden de `Repo` no puede llevar `-f`, ninguna opción que empiece por `--force`, un refspec
propio con `+`, `branch -D` ni `switch -C`, y `FetchSandbox` va con `--refmap=`. Lo
vigila una prueba (ver [Pruebas](#pruebas)), no el linter. Al tocar o añadir una orden:

- Una rama remota se nombra con la ref entera (`refs/heads/<rama>`), también en `push --delete`:
  con el nombre corto, una etiqueta que se llame igual que la rama sería ambigua (ADR-10 de
  [ADR.md](ADR.md)).
- Lo que haría falta con `git add -f` se hace con `git update-index --add` (ADR-08).

## Merge, squash y conflictos

- **Deshacer lo que queda a medias**: un `Merge` con conflicto deja `MERGE_HEAD` y se deshace con
  `MergeAbort` antes de `SwitchDev` (ADR-05). Un `SquashCommit` que falla después del
  `merge --squash` (un conflicto, un extra que no se puede escribir) deja el índice y el árbol a
  medias **sin** `MERGE_HEAD`: `MergeAbort` falla, y se deshace con `ResetHard`.
- **`SwitchDev` falla en estados que deja el propio Engine**: con ese squash a medias en la rama de
  desarrollo, y con HEAD separado cuando la rama de desarrollo local ya no es antecesora de
  `origin/<rama>` (reescrita en GitHub), porque el `merge --ff-only` no puede avanzar. Por eso su
  error no se toma por un clon roto: `ResetHard origin/<rama>` deja bien los dos (ADR-01 de `managers/workspace/ADR.md` de
  [ADR.md](ADR.md)).
- «Nada que fusionar» (`ErrEmptySquash`) se mira justo después del `merge --squash` y antes de
  escribir los extra: los extra solos nunca hacen un commit, y con ese error no queda nada que
  deshacer.
- Los extra (la copia de la telemetría) se escriben con `os.Root` y se añaden con
  `git update-index --add`, nunca con `git add` (ADR-08): el `.gitignore` del proyecto puede
  ignorar la ruta (`*.jsonl`) y el `-f` está prohibido.
- `MergeConflicts` solo toma como conflicto un 1 **con** salida: un rev que no existe también
  sale con 1, sin escribir nada, y sería una fusión «limpia».
- `ConflictMarkers` lee con `ls-tree -r -z` y `cat-file blob`, no con `git show rev:fichero`
  (ADR-07). Un rev que no existe es error, no «sin bloques»: un «sin bloques» de más daría por
  resuelto un conflicto. Los `\r` del final de línea se ignoran, para que un fichero con CRLF
  cuente.

## Push y ramas remotas

- `pushError` mira los rechazos (`[rejected]`, `[remote rejected]`) **antes** que los textos de
  red de `isRemoteFailure`: el mensaje de un hook lo escribe quien quiere y puede llevar uno de
  esos textos.
- `PushRefusedError.Msg` sale de `Result.Stderr` entero, no de `ExitError.Stderr`, que guarda solo
  las 20 últimas líneas: las líneas `remote:` llegan antes que la del rechazo y un mensaje de
  GitHub puede ser más largo (ADR-09). Quien necesite stderr entero lanza la orden con `runGit`.
- `RemoteSHA` se queda solo con la línea de la ref exacta: el patrón de `ls-remote` casa con el
  final de la ref.

## Errores

- **Límite vencido** (5 min por orden): error que envuelve `git.ErrLimit`, en cualquier orden,
  también `Clone` y `Fetch`. Se mira antes que el texto o el código de salida (ADR-01).
- **`*RemoteError`**: solo en las órdenes que hablan con el remoto, y solo si stderr trae uno de
  los textos de `isRemoteFailure` en
  [`errors.go`](/software-factory/engine/internal/integraciones/git/errors.go). El código de salida no sirve:
  git sale con 128 casi siempre (ADR-06).
- Un `fetch` de una rama que no existe en el remoto es un error sin clase, no `*RemoteError`.
- **Push**: `ErrRejected` es solo `[rejected]` con `(non-fast-forward)` o `(fetch first)`;
  `[remote rejected]` con cualquier motivo es `*PushRefusedError`; un `[rejected]` con otro motivo
  es un error sin clase.
- `DeleteRemoteBranch` es idempotente porque reconoce `remote ref does not exist` en stderr.
- **`LC_ALL=C` es obligatoria**: con `LANG=es_ES` git escribe los errores en español y la
  clasificación por texto falla.
- **Un error sin clase al abrir, traer o limpiar el clon en el arranque es un clon roto**:
  `managers/workspace` vacía la carpeta y vuelve a clonar una vez, y la segunda es fatal (ADR-01 de `managers/workspace/ADR.md`). Por eso, en las órdenes que hablan con el remoto, un fallo que no es del clon
  tiene que salir como `*RemoteError` o `ErrLimit`. `OriginURL` sin `origin` da un error sin clase
  a propósito: un clon sin `origin` se arregla volviendo a clonar.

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
- `git add` de una ruta ignorada (por el `.gitignore` del proyecto o por `core.excludesFile`) sale
  con error aunque el fichero exista; `git update-index --add` la añade sin mirar los ignorados.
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
- Un hook `pre-merge-commit` que falla deja el merge a medias, con `MERGE_HEAD` y el índice
  preparado, y `git merge` sale con 1, como un conflicto: se deshace con `MergeAbort`. Así que un
  `Merge` puede fallar aunque `merge-tree` lo dé por limpio, porque `merge-tree` no lanza hooks
  (git 2.43).
- Si se mata `git merge` mientras corre el hook `pre-merge-commit` (la parada a mitad del merge en
  el host), **no** queda `MERGE_HEAD`: git lo escribe al volver el hook. Quedan HEAD sin mover y el
  índice con el merge, que deshacen `SwitchDev` y `ResetHard` sin `MergeAbort`, que fallaría (git
  2.43).
- `git merge-base --is-ancestor a b` sale con 1 si `a` no está en la historia de `b`, pero con 128
  si el clon no tiene el commit `a`: no es un «no» sino un error. Por eso `IsAncestor` da error con
  un rev que no existe, y con un SHA que viene de fuera (el de una marca) se pregunta antes
  `HasCommit` (ADR-06 de `managers/workspace/ADR.md`).
- `git rev-parse --verify --quiet <rev>^{commit}` sale con 1, sin escribir nada, justo cuando el
  objeto o la ref no existen: ese 1 es el «no» de `HasCommit`, que acepta un SHA o una ref. Con la
  ref de una rama remota (`refs/remotes/origin/issue-N`) dice si el clon tiene esa rama sin tomar un
  error del clon por «no existe» (ADR-06 de `managers/sandboxes/ADR.md`).
- `git merge-tree --write-tree` sale con 1 tanto si hay conflicto como si un rev no existe
  (`not something we can merge`); en el segundo caso no escribe nada en stdout.
- Con `--name-only`, `merge-tree` lista cada fichero en conflicto una sola vez aunque tenga varias
  entradas. Con `-z` y sin `--no-messages`, los mensajes salen en un formato con NUL difícil de
  leer; con `--no-messages -z` la salida es `árbol\0fichero\0…`.
- `git ls-tree` toma las rutas literalmente (`c*` no expande); `--literal-pathspecs` no cambia
  nada ahí. `git cat-file --batch -Z` pide git 2.42 (la máquina pide 2.38).
- `git ls-remote origin refs/heads/<rama>` casa con el final de la ref: también saca
  `refs/heads/x/refs/heads/<rama>`.
- `git push origin <rev>:refs/heads/<rama>` actualiza `refs/remotes/origin/<rama>` aunque `rev`
  sea el HEAD separado o un SHA suelto, y `push --delete` borra también esa ref de seguimiento.
- `git push --delete` de una rama que no existe en el remoto sale con error y
  `remote ref does not exist` en stderr.
- Las líneas `remote:` de un push llegan con espacios de relleno al final, y antes de la línea
  `[remote rejected]`.
- `git fetch --refmap= sandbox-<n> refs/heads/<rama>` no toca ninguna ref aunque el remoto tenga
  el refspec por defecto con `+`, y sigue funcionando después de un `reset --hard` hacia atrás en
  el sandbox.

## Pruebas

- Con git real: un bare como «origin» y clones en `t.TempDir()`.
- El límite de 5 min no se provoca con git real: se prueba la función pura `cmdError` con el
  `proc.Result` que da `proc` al vencer (`proc` no se falsea: se prueba con procesos reales).
- Lo que va en el entorno o en los argumentos se mira con un `git` falso al principio del `PATH`
  que vuelca `$@` y `env` y lanza el siguiente git del `PATH` (`fakeGit`).
- **Nada se fuerza** (ADR-11): `TestMain` pone primero en el `PATH` un `git` que registra los
  argumentos de cada orden y lanza el de verdad, y después de `m.Run` falla si alguna fuerza algo
  (`forced` en [`forced_test.go`](/software-factory/engine/internal/integraciones/git/forced_test.go)). De ahí:
  - Lo que prepara una prueba (commits, ramas, bares, un `reset --hard` en el sandbox…) se lanza
    con `setupGit`, que usa `realGit` y no se registra. Si una prueba nueva lanza git de otra
    forma, lo que haga para prepararse cuenta como si fuera de `Repo`.
  - Solo se comprueba si todas las pruebas pasan, y solo con las órdenes de las pruebas lanzadas:
    con `-run` se mira una parte.
  - No ve un `--refmap=+…`.
- **Push rehusado**: un `pre-receive` en el bare que escribe un mensaje y sale con 1 hace lo mismo
  que una protección de rama de GitHub (`[remote rejected] … (pre-receive hook declined)`).
- Que no se lee la configuración de la persona se prueba con `HOME`, `XDG_CONFIG_HOME` y
  `GIT_ASKPASS` en carpetas temporales y un servidor que responde 401. Hay que poner
  `NO_PROXY=*`: con un proxy el 401 no llegaría y la prueba aprobaría en falso.
