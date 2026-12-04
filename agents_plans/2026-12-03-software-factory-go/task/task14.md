---
type: tecnico
title: Tarea 14 · Paquete git (clon y lectura)
description: Repo sobre exec de git con el token solo en el entorno de cada orden y la rama de desarrollo como única rama local; Clone (--branch), Open, Fetch, RevParse, IsAncestor, SwitchDev, Detach, ResetHard, Log, DiffStat, ChangedFiles, HasFile, Dirs y RemoteError.
---

# Tarea 14 · Paquete `git`: clon y órdenes de lectura

## Objetivo

Manejar el clon propio del Engine con el git del sistema. El token no queda nunca en `.git/config`, ni en la URL, ni en `ps`.

## Depende de

Tareas 02 (`config.Secret`, `config.Author`) y 04 (`proc`).

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): `Repo` en `git.go`, implementada por `repo`; `Open` y `Clone` reciben el `proc.Runner` y devuelven `Repo`. Todas las órdenes git se lanzan con ese `Runner`.

En `engine/internal/git/` (arquitectura §3.9):

```go
type repo struct { run proc.Runner; dir string; env []string }
type Commit struct{ SHA, Subject string }
// dev es la rama de desarrollo ("rama"): la única rama local del clon.
func Open(run proc.Runner, dir, dev string, token config.Secret, author config.Author) Repo
func Clone(ctx context.Context, run proc.Runner, url, dir, dev string, token config.Secret, author config.Author) (Repo, error) // clone --branch <dev>
func (r *repo) Fetch(ctx context.Context, remote string, refspecs ...string) error   // con --prune
func (r *repo) RevParse(ctx context.Context, rev string) (string, error)
func (r *repo) IsAncestor(ctx context.Context, a, b string) (bool, error)  // merge-base --is-ancestor: rc 1 = false
func (r *repo) SwitchDev(ctx context.Context) error             // switch <rama> y merge --ff-only origin/<rama>
func (r *repo) Detach(ctx context.Context, rev string) error    // switch --detach <rev>: trabajar sobre origin/issue-N sin rama local
func (r *repo) ResetHard(ctx context.Context, rev string) error // solo con HEAD en la rama de desarrollo (si no, error): deshacer un squash sin subir
func (r *repo) Log(ctx context.Context, rng string) ([]Commit, error)
func (r *repo) DiffStat(ctx context.Context, rng string) (string, error)
func (r *repo) ChangedFiles(ctx context.Context, from, to string) ([]string, error)
func (r *repo) HasFile(ctx context.Context, rev, path string) (bool, error) // cat-file -e
func (r *repo) Dirs(ctx context.Context, rev, path string) ([]string, error) // ls-tree -d: carpetas de planes del issue

// RemoteError: fallo de red o de autenticación contra GitHub (infraestructura, arquitectura §7).
type RemoteError struct{ /* orden y causa; con Unwrap */ }
```

- **Token** (decisión 18): cada orden lleva en el entorno:
  - `GIT_CONFIG_COUNT=1`;
  - `GIT_CONFIG_KEY_0=http.https://github.com/.extraheader`;
  - `GIT_CONFIG_VALUE_0=Authorization: Basic <base64("x-access-token:"+token)>`;
  - además `GIT_TERMINAL_PROMPT=0`.

  Nunca va en los argumentos.
- **Autor**: `GIT_AUTHOR_NAME/EMAIL` y `GIT_COMMITTER_NAME/EMAIL` con `author`. No se toca la configuración global.
- **Rama de desarrollo** (arquitectura §3.9, decisión 26): `Repo` la conoce desde `Open`/`Clone`. `Clone` hace `git clone --branch <rama>`, sin `--single-branch` (el refspec de `origin` sigue trayendo todas las ramas), así que la rama por defecto de GitHub no queda como rama local. `ResetHard` comprueba antes que HEAD está en la rama de desarrollo; si no, devuelve un error y no toca nada.
- La URL del remoto `origin` es `https://github.com/<dueño>/<repo>.git`, sin credenciales. Para las pruebas, `Clone` acepta cualquier URL (un repositorio bare local).
- Cada orden lleva un límite propio (5 min; arquitectura §8). Pasarlo es un error de infraestructura.
- **Sin reescribir la historia** (principio 12, decisión 22): ninguna orden lleva `-f`, ninguna opción que empiece por `--force`, un refspec propio con `+`, `branch -D` ni `switch -C`. Las refs `origin/*` se quedan con el refspec por defecto de git: solo reflejan GitHub. El git del host no hace `clean`: eso solo pasa dentro del sandbox (tarea 21). **El clon no tiene ramas locales `issue-N`** (arquitectura §3.9): se trabaja sobre `origin/issue-N` con `Detach` y se sube con `Push("HEAD", "issue-N")` (tarea 15). La única rama local es la de desarrollo, y `SwitchDev` vuelve a ella tirando lo que quede en HEAD separado.
- **Errores** (arquitectura §3.9): un fallo de red o de autenticación contra GitHub en las órdenes que hablan con el remoto (`Clone`, `Fetch`) se devuelve como `*RemoteError`, para que `factory` reintente la operación. El resto es un error normal.
- Los errores llevan contexto (`git fetch origin: ...`) y nunca el entorno.

## Fuera de esta tarea

- Merge, squash, push, conflictos y remoto del sandbox (tarea 15).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/git/...
golangci-lint run
```

Con git real: un repositorio bare como «origin» y clones en `t.TempDir()`.

- [x] `git.go` solo tiene `Repo`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [x] `Clone` y `Fetch` funcionan contra el bare local.
- [x] `Clone` con `--branch`: con un bare cuya rama por defecto no es la de desarrollo, `git branch` solo lista la de desarrollo, HEAD está en ella y `origin/*` trae todas las ramas.
- [x] Tras `Clone`, ni `.git/config` ni `git remote -v` contienen el token: se comprueba leyendo el fichero con un token falso conocido.
- [x] El token falso está en el entorno de la orden y no en sus argumentos. Se prueba con un `git` falso al principio del `PATH` que vuelca `$@` y el entorno.
- [x] Los commits hechos por el `Repo` (en la tarea 15) llevan el autor dado. Aquí se comprueba con una orden de prueba.
- [x] `Detach(origin/x)` deja HEAD separado sin crear ninguna rama local; `SwitchDev` vuelve a la rama de desarrollo y la pone al día con `merge --ff-only`.
- [x] Tras cualquier secuencia de órdenes de `Repo`, `git branch` solo lista la rama de desarrollo.
- [x] `ResetHard` con HEAD separado (tras `Detach`) da error y no mueve nada; con HEAD en la rama de desarrollo la deja en `rev`.
- [x] `IsAncestor` da true, false y error (rev inexistente) en sus tres casos.
- [x] `Log`, `DiffStat`, `ChangedFiles`, `HasFile` y `Dirs` sobre una historia preparada.
- [x] `Fetch` contra un remoto que no responde (por ejemplo `http://127.0.0.1:1/x.git`) da `*RemoteError` (`errors.As`).

## Cambios respecto al plan

- **Cómo llega el límite vencido** (de la tarea 04): si una orden pasa su límite, `proc.Run` devuelve un error sin tipo («<orden> pasó el límite de <Limit>»), con `Result.LimitHit`, y nunca `*proc.ExitError`. Para que sea infraestructura, como pide arriba, `git` lo convierte, mirando `LimitHit`, en un error que `classify` (tarea 25, arquitectura §7 clase 2) reconozca con `errors.As`/`errors.Is`: `classify` no ve el `Result`. Qué error es se decide al hacer esta tarea.
  - **Decidido** (por consenso en un debate): un centinela `git.ErrLimit`, envuelto con la orden («git fetch --prune origin: pasó el límite de 5m0s»), para **todas** las órdenes git, también las que hablan con el remoto, y mirado antes que el texto o el código de salida. No es `*RemoteError`: este sigue siendo solo un fallo de red o de autenticación (especificación §6.9, arquitectura §3.9). Un `Clone`/`Fetch` colgado da `ErrLimit`; uno que falla al momento por red, `*RemoteError`. Afecta a la tarea 25 (`classify` reconoce `git.ErrLimit` como «los límites de las órdenes cortas») y a la 24 (en el clon del arranque, `*git.RemoteError` **o** `git.ErrLimit` es infraestructura).
- **El git del Engine no lee la configuración de la persona** (decidido por consenso en un debate; concreta «No se toca la configuración global»: ni se escribe ni se lee). El Engine corre con el usuario de la persona, y su `credential.helper` (en esta máquina, `store`) o un `GIT_ASKPASS` heredado subirían como la persona si GitHub rechaza el token; sus ganchos, firma, `autocrlf` o `insteadOf` cambiarían lo que hace git. Cada orden lleva además `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_ASKPASS=` (vacía) y `LC_ALL=C` (los errores se clasifican por el texto de git, que sin eso sale en español), y `GIT_CONFIG_COUNT=3`: a la cabecera del token se añaden `core.excludesFile=/dev/null` y `core.attributesFile=/dev/null`, porque `~/.config/git/ignore` y `attributes` se leen aunque se aísle la configuración. Donde arquitectura §3.9 y esta tarea dicen `GIT_CONFIG_COUNT=1`, ahora es 3; la decisión 18 (el token en `GIT_CONFIG_*`) no cambia. También va `GIT_CONFIG_PARAMETERS=` (vacía), para que no entre la configuración de un `git -c` que lance el Engine. `GIT_CONFIG_GLOBAL` pide git ≥ 2.32 (no 2.31 como dice arquitectura §3.9): con uno más viejo se ignora sin avisar y se volvería a leer la configuración de la persona.

- **Variables heredadas que dicen a git qué repositorio usar** (decidido por consenso en un debate): `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` y las demás de `git rev-parse --local-env-vars`, más `GIT_NAMESPACE`, llegan a cada orden porque `proc` añade `Cmd.Env` a `os.Environ()`. Con `GIT_DIR` puesta (un `go test` o un Engine lanzado desde un gancho de git o un `rebase -x`), las órdenes irían a ese repositorio y no al clon; vaciarlas no sirve (`GIT_DIR=` vacía también rompe git). Pasó de verdad al revisar esta tarea: un `go test` con `GIT_DIR` apuntando a agent-kit escribió commits en él. `git` gana `ClearInheritedRepo() ([]string, error)`, que las quita del entorno del proceso (`os.Unsetenv`) y devuelve sus nombres; es solo para el arranque. `Repo` no lanza git si alguna sigue puesta (error sin clase que dice el nombre, nunca el valor). `proc` no cambia. La llaman `main` (tarea 24) y el `TestMain` de cada paquete que pruebe con git real (`git` ya; `factory`, tarea 23).

## Referencias

- `../arquitectura.md` §1 (principio 12), §3.9, §7 (infraestructura), §10, decisiones 18, 22 y 26, «Descartado» (go-git, `-c http.extraHeader`, `GIT_ASKPASS`).
- `../especificacion.md` §2.2 (sin secretos en el clon), §6.1.4 (clon), §8.4 (una sola rama local), decisión 39.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
