---
type: tecnico
title: Tarea 21 · Paquete sandbox (preparar, copiar y git dentro)
description: Prepare todo o nada con red por sandbox y GitHub denegado, identidad y el clon siempre en ref con ResetTo; Copy por tar; Head, GitState, CommitLeftovers, ResetTo, StartMerge, MergeInProgress y AbortMerge.
---

# Tarea 21 · Paquete `sandbox`: preparar, copiar y git dentro del sandbox

## Objetivo

Dejar un sandbox de issue listo para una sesión:

- creado;
- con su red y **sin GitHub**;
- con identidad de git;
- con el clon exactamente en `origin/issue-N`, sea cual sea el estado en que estaba.

También copiar el Brain y la entrada, y hacer dentro las operaciones de git que necesita el Engine.

## Depende de

Tarea 20.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): los métodos de esta tarea se añaden también a la interfaz `Sandboxes` de `sandbox.go` (tarea 20).

En `engine/internal/sandbox/`:

```go
func (s *sandboxes) SetTemplate(tag string)
func (s *sandboxes) Prepare(ctx context.Context, name, branch, ref string) error
func (s *sandboxes) Copy(ctx context.Context, name string, tar io.Reader, clean []string) error
func (s *sandboxes) Head(ctx context.Context, name string) (string, error)
func (s *sandboxes) GitState(ctx context.Context, name string) (GitState, error) // rama sacada y operación a medias
func (s *sandboxes) CommitLeftovers(ctx context.Context, name, msg, emptyMsg, since string) error // emptyMsg "": sin commit vacío
func (s *sandboxes) ResetTo(ctx context.Context, name, branch, sha string) error

type GitState struct { Branch string; InProgress string } // Branch "": HEAD separado; InProgress: "" | rebase | merge | cherry-pick
func (s *sandboxes) StartMerge(ctx context.Context, name, devSHA string) error
func (s *sandboxes) MergeInProgress(ctx context.Context, name string) (bool, error) // ¿hay MERGE_HEAD en el clon?
func (s *sandboxes) AbortMerge(ctx context.Context, name string) error             // merge --abort si hay MERGE_HEAD; si no, nada
```

- **`Prepare`** (especificación §8.2, §8.4, decisión 42; arquitectura §3.11, decisión 28):
  - si no existe (mirado con `sbx ls`), `sbx --no-input create --clone --name <n> -t <plantilla> --pull never --no-progress claude <workspace>`;
  - **siempre**, también si ya existía (un sandbox que una caída dejó a medias queda completo, y un cambio de `red` llega sin borrar nada):
    - red: `sbx policy allow network --sandbox <n> <host>` solo para los hosts de `red` que falten (`sbx policy ls <n> --json`);
    - `sbx policy deny network --sandbox <n>` para `github.com`, `*.github.com`, `*.githubusercontent.com` y `api.github.com`, salvo las que ya estén;
    - identidad: `git config --global user.name factory` y `user.email factory@localhost`;
  - clon: `git fetch /run/sandbox/source <ref>` y `ResetTo(name, branch, FETCH_HEAD)`. **Nunca** `merge --ff-only`: si la persona ha borrado o rehecho `issue-N`, o una vuelta cortada dejó un rebase a medias, otra rama sacada o HEAD separado, el sandbox vuelve a `ref` sin fallo. Fuera de una vuelta no hay nada pendiente de subir (especificación §8.8);
  - `ref` es `refs/remotes/origin/issue-N` para el sandbox del issue (el clon del Engine no tiene ramas locales `issue-N`), y para la red de seguridad `refs/remotes/origin/issue-N` o `refs/heads/<rama>` (la rama de desarrollo local con el squash sin subir, en el cierre);
  - **todo o nada**: si algo falla después de un `create` hecho en esta llamada, se borra con `Remove`;
  - si `Prepare` falla, o una orden da `ErrUnavailable` (125), `factory` llama a `Exists` (tarea 20) para saber si es fallo del issue (sbx responde, exista el sandbox o no) o infraestructura (sbx no responde).
- **`Copy`**:
  - `sbx exec -i <n> sh -c 'cd ~ && rm -rf "$@" && tar -xf -' sh <clean...>` con el tar por stdin;
  - `clean` es la lista de carpetas a vaciar antes (`.claude/skills`, `.claude/agents`, `factory`).
- **Git dentro**: guiones `sh -c '...' sh "$1" ...` cortos con argumentos, nunca interpolando datos en el guion, en la carpeta del clon del sandbox:
  - `Head`: `git rev-parse HEAD`;
  - `GitState`: la rama sacada (`git symbolic-ref --short -q HEAD`; "" con HEAD separado) y la operación a medias: `rebase` (existe `rebase-merge` o `rebase-apply`), `merge` (`MERGE_HEAD`), `cherry-pick` (`CHERRY_PICK_HEAD`) o "". `land` lo usa tras cada sesión: fuera de `issue-N` o con algo a medias es «estado de git inválido» (especificación §4.7, decisión 42);
  - `CommitLeftovers`:
    - si hay cambios sin commit, `git add -A && git commit -m <msg>` (`add -A` respeta `.gitignore`);
    - si no hay ningún commit desde `since` y `emptyMsg` no es "", `git commit --allow-empty -m <emptyMsg>`; con `emptyMsg` "" no hace commit vacío (`fusionar` resuelto usa `[Fusionando] restos sin commit` sin commit vacío; especificación §6.2.8);
    - **nunca con un merge a medias**: quien llama mira antes `MergeInProgress` y, si lo hay, `AbortMerge` (arquitectura §3.11). Así nunca se hace por error el commit de un merge sin resolver;
  - `ResetTo`, en este orden: `rebase --abort`, `merge --abort` y `cherry-pick --abort` si hay uno a medias; `git reset --hard`; `git -c clean.requireForce=false clean -dx` (lo mismo que `clean -fdx`, sin la opción `-f`); `switch <branch>`, o `switch -c <branch> <sha>` si la rama no existe en el sandbox; y deja la rama en `sha` con `reset --hard <sha>`. **Con `-x`** (arquitectura decisión 28): también se borra lo que ignora git dentro del clon (`node_modules`, `target/`), para que ningún resto dé un fallo espurio; las cachés fuera del clon (`~/.m2`, npm) se quedan. Sirve para dejar el sandbox en `origin/issue-N` (`Prepare`, limpieza del arranque, especificación §6.1.10) y para descartar los commits o los cambios sin commit de una sesión (especificación §4.7);
  - `StartMerge`:
    - `git fetch /run/sandbox/source <devSHA>`;
    - `git merge --no-ff <devSHA>`, que se queda a medias con conflicto: rc 1 con conflicto no es error;
    - mensaje de merge estándar.
  - `MergeInProgress`: si existe `MERGE_HEAD` en el clon;
  - `AbortMerge`: `git merge --abort` si hay `MERGE_HEAD`; si no, no hace nada (idempotente).
  - **Nada se fuerza** (arquitectura principio 12): ningún guion lleva `-f`, una opción que empiece por `--force`, un refspec con `+`, `branch -D` ni `switch -C`. `clean` solo borra ficheros sin seguimiento del clon del sandbox; no toca historia ni refs.
- **Comprobación**: confirmar que la denegación por sandbox gana a un `allow` de `**` (arquitectura «Contexto / sbx», especificación §8.2). Si no funciona, apuntarlo: entonces vale el aviso al arrancar de la especificación §6.1, paso 6.

## Fuera de esta tarea

- La red de seguridad (tareas 29 y 31), que usa `Prepare` con un nombre de verificación y lanza `sh .claude/skills/do-proyecto/proyecto.sh verificar`.
- Llamar a `Exists` y clasificar el fallo (tareas 26 y 27).

## Cómo se prueba que está hecha

```bash
SF_IT_SBX=1 go test -tags integration ./engine/internal/sandbox/...
golangci-lint run
```

Integración con sbx real, con la base `docker/sandbox-templates:claude-code` como plantilla (la propia aún no existe) y un clon de prueba en `t.TempDir()`:

- [ ] Los métodos nuevos están en la interfaz `Sandboxes`.
- [ ] `Prepare` crea el sandbox en `issue-1`, con la identidad puesta, y `red: ["**"]`.
- [ ] Dentro, `curl -sS https://api.github.com` falla (denegado) y `curl -sS https://repo.maven.apache.org` funciona.
- [ ] Un segundo `Prepare` no repite reglas (mismo número en `sbx policy ls`).
- [ ] `Prepare` sobre un sandbox ya existente al que se le ha quitado a mano una denegación de GitHub y la identidad las vuelve a poner.
- [ ] Tras un commit nuevo en el host en `origin/issue-1`, `Prepare` deja el sandbox en él.
- [ ] Sandbox sucio (cambios sin commit, un rebase a medias, otra rama sacada, HEAD separado) y `origin/issue-1` rehecha sin ser descendiente: `Prepare` lo deja en `issue-1`, en `origin/issue-1`, sin fallo y sin nada a medias.
- [ ] `GitState` da la rama y "" en un sandbox limpio, "" de rama con HEAD separado y `rebase`, `merge` o `cherry-pick` con cada operación a medias.
- [ ] `Copy` de un tar con `.claude/skills/x/SKILL.md` y `factory/entrada.json`: están en el home y no en el clon. Un skill viejo de otro tar anterior desaparece.
- [ ] `CommitLeftovers`: con cambios crea `msg`, sin cambios ni commits crea `emptyMsg` vacío, con `emptyMsg` "" y sin cambios ni commits no hace nada, y con commits y sin cambios no hace nada.
- [ ] `ResetTo` deja la rama en el SHA dado y el árbol sin cambios ni ficheros sin seguimiento; un fichero ignorado dentro del clon (`node_modules/x`) desaparece y uno fuera del clon (en el home) sigue ahí.
- [ ] `StartMerge` con un conflicto preparado deja `MERGE_HEAD` dentro y `MergeInProgress` da true; `AbortMerge` lo deja en false, y repetido no da error.
- [ ] Red de seguridad, en un sandbox nuevo: `Prepare(n, "issue-1", "refs/remotes/origin/issue-1")` crea la rama con `switch -c`; `Prepare(n, <rama>, "refs/heads/<rama>")` con un commit local sin subir en el clon de prueba encuentra la rama de desarrollo ya en el sandbox (parte de la rama activa del clon) y la deja en ese commit con `switch`, sin `-c`.
- [ ] Unitaria, **nada se fuerza**: el texto de los guiones de git no lleva `-f`, `--force*`, `+` en un refspec, `branch -D` ni `switch -C`, y `clean` va como `git -c clean.requireForce=false clean -dx`.
- [ ] Un fallo provocado a mitad de `Prepare` (host de red inválido) deja el sandbox borrado.
- [ ] «Resultado» dice si la denegación por sandbox funciona.

## Resultado

_(Se rellena al hacer la tarea.)_

## Cambios respecto al plan

- **El `Read` del tar de `Copy` no puede bloquearse sin fin** (de la tarea 04): `proc.Run` espera a la copia de `Stdin`, aunque venza el límite, y no puede cortar un `Read` bloqueado. Se pasa un lector en memoria (por ejemplo un `bytes.Reader`), no un `io.Pipe` con una goroutine que escriba: las goroutines solo están en `proc` (arquitectura principio 10).

## Referencias

- `../especificacion.md` §8.2-8.4, §8.7, §8.8, §4.7, §6.1.10, §6.2.8-6.2.9, §6.9, decisión 42.
- `../arquitectura.md` §1 (principio 12), §3.11, §10, §13 (integración y «Nada se fuerza»), «Contexto / sbx», decisión 28.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
