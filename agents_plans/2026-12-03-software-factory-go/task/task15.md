---
type: tecnico
title: Tarea 15 · Paquete git (merge, squash, push y sandbox)
description: MergeConflicts con merge-tree, Merge, MergeAbort, MergeInProgress, SquashCommit con ficheros extra y ErrEmptySquash, Push con ErrRejected y PushRefusedError, RemoteSHA, borrar ramas, ConflictMarkers con bloques completos, FetchSandbox con --refmap= y la prueba «nada se fuerza».
---

# Tarea 15 · Paquete `git`: merge, squash, push y remoto del sandbox

## Objetivo

Completar las órdenes de git que cambian el clon: traer la rama de desarrollo, el squash del cierre, subir solo con avance rápido, comprobar marcas de conflicto y traer commits del sandbox.

## Depende de

Tarea 14.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): los métodos de esta tarea se añaden también a la interfaz `Repo` de `git.go` (tarea 14).

En `engine/internal/git/`:

```go
var ErrRejected = errors.New("push rechazado")       // no es de avance rápido: alguien ha subido antes
var ErrEmptySquash = errors.New("nada que fusionar") // SquashCommit sin cambios
// PushRefusedError: GitHub rehúsa el push por otro motivo (protección de rama, hook pre-receive,
// cambio en .github/workflows/ sin el scope workflow). Msg es el mensaje de GitHub.
type PushRefusedError struct{ Branch, Msg string }
func (r *repo) MergeConflicts(ctx context.Context, ours, theirs string) ([]string, error) // merge-tree --write-tree --name-only: ficheros en conflicto; vacío = limpio
func (r *repo) Merge(ctx context.Context, rev, msg string) error                   // --no-ff -m msg
func (r *repo) MergeAbort(ctx context.Context) error
func (r *repo) MergeInProgress() bool                                              // existe MERGE_HEAD
func (r *repo) SquashCommit(ctx context.Context, rev, msg string, extra map[string][]byte) (string, error) // merge --squash <rev> (origin/issue-N) sobre la rama de desarrollo
func (r *repo) Push(ctx context.Context, rev, branch string) error                 // solo avance rápido; ErrRejected o *PushRefusedError
func (r *repo) RemoteSHA(ctx context.Context, branch string) (string, error)      // ls-remote: ¿el push ya entró? "" si la rama no existe
func (r *repo) DeleteRemoteBranch(ctx context.Context, branch string) error
func (r *repo) ConflictMarkers(ctx context.Context, rev string, files []string) ([]string, error) // solo bloques completos
func (r *repo) FetchSandbox(ctx context.Context, sandbox, branch string) (string, error) // fetch --refmap= sandbox-<n> refs/heads/<branch>; SHA de FETCH_HEAD, sin tocar ninguna ref
```

- **Sin forzar nada** (principio 12, decisión 22): ninguna orden lleva `-f`, ninguna opción que empiece por `--force` (en ningún subcomando), un refspec propio con `+`, `branch -D` ni `switch -C`. Si algo solo saldría así, quien llama descarta ese trabajo: perder código es aceptable; romper la coherencia, no.
- `MergeConflicts` no toca el árbol ni el índice: `git merge-tree --write-tree --name-only ours theirs`. rc 0 = limpio (lista vacía); rc 1 = conflicto, y devuelve los ficheros en conflicto (sin repetir), que la ronda `conflictos` «al cerrar» pone en el comentario. Otro código es error.
- `SquashCommit`:
  - comprueba antes que HEAD está en la rama de desarrollo (si no, error);
  - `git merge --squash <rev>` (`origin/issue-N`);
  - escribe los `extra` (ruta relativa → contenido; la copia de la telemetría) y los añade;
  - un commit con `msg` y el autor del `Repo`;
  - devuelve el SHA;
  - si no hay nada que fusionar (índice vacío salvo los extra), no hace commit y devuelve `ErrEmptySquash` (envuelto), para que `factory` mire si es un cierre cortado (especificación §6.5.2).
- `Push`:
  - `git push origin <rev>:refs/heads/<branch>`, sin más opciones: solo avance rápido;
  - se separa por el texto de git: `[rejected] ... (non-fast-forward)` o `(fetch first)` es `ErrRejected`, envuelto (alguien ha subido antes);
  - `[remote rejected]` (protección de rama, hook, falta del scope `workflow`) es `*PushRefusedError` con la rama y el mensaje de GitHub; `factory` lo convierte en fallo sin reintentar (especificación §6.9, decisión 45);
  - un fallo de red o de autenticación es `*RemoteError` (tarea 14), y cualquier otro fallo es otro error;
  - se puede repetir: antes de reintentar, quien llama mira `RemoteSHA` y, si el remoto ya está en el SHA que se subía, la operación está hecha (arquitectura §3.9, §7).
- `RemoteSHA`: `git ls-remote origin refs/heads/<branch>`; devuelve el SHA de la rama en GitHub, o "" si la rama no existe. Un fallo de red es `*RemoteError`.
- `DeleteRemoteBranch` es `git push origin --delete <branch>`, sin más. Es idempotente: una rama que ya no existe no es error (arquitectura §7). Un fallo de red de `DeleteRemoteBranch` es `*RemoteError`.
- No hay `DeleteBranch`: el clon no tiene ramas locales `issue-N` (arquitectura §3.9), así que no hay nada local que borrar.
- `ConflictMarkers`: busca en esos ficheros, en `rev`, **bloques completos**: una línea que empieza por `<<<<<<< `, después una `=======` y después una que empieza por `>>>>>>> `, en ese orden (especificación §6.7, decisión 48). Una línea `=======` suelta (un subrayado de Markdown) no cuenta. Devuelve `fichero:línea` del inicio de cada bloque. Lee con `git show rev:fichero`, sin tocar el árbol.
- `FetchSandbox`:
  - `git fetch --refmap= sandbox-<nombre> refs/heads/<branch>` y lee `FETCH_HEAD`. Sin `--refmap=`, git actualizaría también `refs/remotes/sandbox-<nombre>/<branch>` con el refspec del remoto, que lleva `+` (comprobado en la máquina; arquitectura decisión 27). Con `--refmap=` vacío no se toca ninguna ref, así que un descarte en el sandbox (`ResetTo`) nunca obliga a actualizar una ref a la fuerza;
  - devuelve ese SHA;
  - nunca hace fetch en una rama sacada (arquitectura §10).
  - `Wake` (sandbox) es responsabilidad de quien llama.

## Fuera de esta tarea

- La secuencia del cierre (tarea 31).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/git/...
golangci-lint run
```

Con git real en `t.TempDir()`:

- [x] Los métodos nuevos están en la interfaz `Repo`.
- [x] `MergeConflicts` da una lista vacía con cambios en ficheros distintos y los ficheros en conflicto (sin repetir) cuando chocan; el árbol y el índice siguen limpios después.
- [x] `Merge` con conflicto deja `MergeInProgress()` true, y `MergeAbort` lo deja en false.
- [x] `SquashCommit` con un fichero extra: un solo commit con los cambios de la rama más el extra, con el mensaje y el autor dados. Sin cambios da `errors.Is(err, ErrEmptySquash)` y no deja commit. Con HEAD separado da error.
- [x] **Push rechazado**: otro clon sube antes; `Push` da `errors.Is(err, ErrRejected)`.
- [x] **Push rehusado**: un hook `pre-receive` del bare que sale con 1 y escribe un mensaje; `Push` da `*PushRefusedError` (`errors.As`) con ese mensaje, y no `ErrRejected`.
- [x] `Push(rev, branch)` sube un SHA que no es la punta de ninguna rama local a `refs/heads/<branch>`.
- [x] Tras un `Push` bueno, `RemoteSHA` da el SHA subido; de una rama que no existe da "" sin error; con un remoto que no responde, `Push` y `RemoteSHA` dan `*RemoteError`.
- [x] `DeleteRemoteBranch` funciona, y repetido sobre una rama ya borrada no da error.
- [x] Merge en HEAD separado sobre `origin/issue-N` y `Push("HEAD", "issue-N")`: la rama remota avanza y `origin/issue-N` queda al día, sin crear ninguna rama local.
- [x] `ConflictMarkers` encuentra un bloque completo; no cuenta una línea `=======` suelta ni un `<<<<<<< ` sin cierre; nada en un commit limpio.
- [x] `FetchSandbox`: un segundo repositorio añadido como remoto `sandbox-x` (con el refspec por defecto, que lleva `+`) con commits en `issue-3` devuelve su SHA y no crea ni mueve ninguna ref (`git for-each-ref` igual antes y después; no existe ninguna `refs/remotes/sandbox-*`).
- [x] Tras un descarte en el sandbox (`reset --hard` a un commit anterior en `sandbox-x`), el siguiente `FetchSandbox` funciona sin forzar y devuelve el SHA nuevo.
- [x] **Nada se fuerza** (arquitectura §13): una prueba registra las órdenes que lanza `Repo` durante todas las pruebas de `git` (tareas 14 y 15) y falla si alguna lleva `-f` o una opción que empiece por `--force` en cualquier subcomando, un refspec propio que empiece por `+`, `branch -D` o `switch -C`, o si `FetchSandbox` no lleva `--refmap=`.

## Referencias

- `../arquitectura.md` §1 (principio 12), §3.9, §7 (operaciones repetibles), §10, §13 («Nada se fuerza»), decisiones 22, 27 y 33.
- `../especificacion.md` §6.2.8, §6.5, §6.7, §6.9, §7 (push), §8.4, decisiones 39, 45 y 48.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
