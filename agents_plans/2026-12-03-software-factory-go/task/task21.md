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
  - si no existe (mirado con `sbx ls`), `sbx --no-input create --clone --skills off --name <n> -t <plantilla> --pull never --no-progress claude <workspace>` (`--skills off`: ver «Cambios respecto al plan»);
  - **siempre**, también si ya existía (un sandbox que una caída dejó a medias queda completo, y un cambio de `red` llega sin borrar nada):
    - red: `sbx policy allow network --sandbox <n> <host>` solo para los hosts de `red` que falten (`sbx policy ls <n> --json`);
    - `sbx policy deny network --sandbox <n>` para `github.com`, `*.github.com`, `*.githubusercontent.com` y `api.github.com`, salvo las que ya estén;
    - identidad: `git config --global user.name factory` y `user.email factory@localhost`;
  - clon: `git fetch /run/sandbox/source <ref>` y `ResetTo(name, branch, FETCH_HEAD)`. **Nunca** `merge --ff-only`: si la persona ha borrado o rehecho `issue-N`, o una vuelta cortada dejó un rebase a medias, otra rama sacada o HEAD separado, el sandbox vuelve a `ref` sin fallo. Fuera de una vuelta no hay nada pendiente de subir (especificación §8.8);
  - `ref` es `refs/remotes/origin/issue-N` para el sandbox del issue (el clon del Engine no tiene ramas locales `issue-N`), y para la red de seguridad `refs/remotes/origin/issue-N` o `refs/heads/<rama>` (la rama de desarrollo local con el squash sin subir, en el cierre);
  - **todo o nada**: si algo falla después de un `create` hecho en esta llamada, se borra con `Remove`;
  - si `Prepare` falla, o una orden da `ErrUnavailable` (cualquier fallo de `Copy`, de los guiones de git y de sbx; en `Run`, el 125: ver «Cambios respecto al plan»), `factory` llama a `Exists` (tarea 20) para saber si es fallo del issue (sbx responde, exista el sandbox o no) o infraestructura (sbx no responde).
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

- [x] Los métodos nuevos están en la interfaz `Sandboxes`.
- [x] `Prepare` crea el sandbox en `issue-1`, con la identidad puesta, y `red: ["**"]`.
- [x] Dentro, `curl -sS https://api.github.com` falla (denegado) y `curl -sS https://repo.maven.apache.org` funciona.
- [x] Un segundo `Prepare` no repite reglas (mismo número en `sbx policy ls`).
- [x] `Prepare` sobre un sandbox ya existente al que se le ha quitado a mano una denegación de GitHub y la identidad las vuelve a poner.
- [x] Tras un commit nuevo en el host en `origin/issue-1`, `Prepare` deja el sandbox en él.
- [x] Sandbox sucio (cambios sin commit, un rebase a medias, otra rama sacada, HEAD separado) y `origin/issue-1` rehecha sin ser descendiente: `Prepare` lo deja en `issue-1`, en `origin/issue-1`, sin fallo y sin nada a medias.
- [x] `GitState` da la rama y "" en un sandbox limpio, "" de rama con HEAD separado y `rebase`, `merge` o `cherry-pick` con cada operación a medias.
- [x] `Copy` de un tar con `.claude/skills/x/SKILL.md` y `factory/entrada.json`: están en el home y no en el clon. Un skill viejo de otro tar anterior desaparece.
- [x] `CommitLeftovers`: con cambios crea `msg`, sin cambios ni commits crea `emptyMsg` vacío, con `emptyMsg` "" y sin cambios ni commits no hace nada, y con commits y sin cambios no hace nada.
- [x] `ResetTo` deja la rama en el SHA dado y el árbol sin cambios ni ficheros sin seguimiento; un fichero ignorado dentro del clon (`node_modules/x`) desaparece y uno fuera del clon (en el home) sigue ahí.
- [x] `StartMerge` con un conflicto preparado deja `MERGE_HEAD` dentro y `MergeInProgress` da true; `AbortMerge` lo deja en false, y repetido no da error.
- [x] Red de seguridad, en un sandbox nuevo: `Prepare(n, "issue-1", "refs/remotes/origin/issue-1")` crea la rama con `switch -c`; `Prepare(n, <rama>, "refs/heads/<rama>")` con un commit local sin subir en el clon de prueba encuentra la rama de desarrollo ya en el sandbox (parte de la rama activa del clon) y la deja en ese commit con `switch`, sin `-c`.
- [x] Unitaria, **nada se fuerza**: el texto de los guiones de git no lleva `-f`, `--force*`, `+` en un refspec, `branch -D` ni `switch -C`, y `clean` va como `git -c clean.requireForce=false clean -dx`.
- [x] Un fallo provocado a mitad de `Prepare` (host de red inválido) deja el sandbox borrado.
- [x] «Resultado» dice si la denegación por sandbox funciona.

## Resultado

Medido con sbx v0.55.0 (`SF_IT_SBX=1`, sandboxes `sfit-*` de usar y tirar; git 2.53 dentro del sandbox):

- **La denegación por sandbox funciona**: con `red: ["**"]` y las cuatro denegaciones de GitHub, `curl -sS https://api.github.com` (y `github.com`, `raw.githubusercontent.com`, `codeload.github.com`) recibe del proxy de sbx un `403 Forbidden` con «Blocked by local rule for api.github.com:443»; `curl` sale con 0, así que se reconoce por ese texto. `repo.maven.apache.org` responde 200. La denegación gana tanto al `allow **` del propio sandbox como a los `allow` globales de sbx (`default-code-and-containers` deja pasar `github.com` y `**.github.com`; sin denegación el sandbox llega a GitHub). No hace falta el aviso del arranque de la especificación §6.1, paso 6.
- **Reglas**: un `allow` del mismo recurso que un `deny` del mismo sandbox falla con rc 1 («conflicts with existing deny rule»), por eso `Prepare` no permite nunca los hosts de GitHub aunque `red` los pida. Un `allow` o `deny` repetido sale con 0 («Already covered») sin duplicar la regla. sbx guarda los hosts en minúsculas (`Example.COM` → `example.com`). Un host inválido (`bad host!`) falla con rc 1 al momento.
- **Almacén de skills**: con `create` por defecto (`--skills readonly`), `/home/agent/.claude/skills` es un montaje virtiofs de solo lectura: `touch` da «Read-only file system» y `rm -rf` «Device or resource busy». La ayuda dice «directory stays writable», pero no es así. Con `--skills off` no hay montaje, la carpeta no existe y `Copy` funciona (ver «Cambios respecto al plan»).
- **Clon `--clone`**: está en la misma ruta que el workspace del host, sobre la rama sacada en el host, y su `origin` es `/run/sandbox/source` (no GitHub, como decía la especificación §8.2, ya corregida): sus `origin/*` son las ramas locales del clon del Engine. `git fetch /run/sandbox/source <sha>` de un SHA alcanzable funciona. `~/.gitconfig` ya trae `safe.directory`, `core.excludesFile` (ignora `.sbx`) y un `includeIf`; `git config --global user.*` escribe ahí.
- **Sandbox parado**: los guiones lo arrancan solos; el aviso «✓ sandbox <n> — started» va a stderr y no estorba la salida.
- **Abortar**: `merge --abort` y `cherry-pick --abort` fallan (128, «not uptodate») si se ha cambiado un fichero que el merge trajo sin conflicto; `reset --hard` quita igual `MERGE_HEAD` y `CHERRY_PICK_HEAD`, pero no `.git/sequencer` de una secuencia de cherry-pick, y con ella `git switch` se niega. `rebase --abort` falla con un `git am` a medias (también usa `rebase-apply`). Un rebase parado en un conflicto deja HEAD separado. `clean -dx` sin forzar no borra un repositorio git anidado sin seguimiento.
- Integración: `TestPrepareIT` 76 s, `TestSafetyNetIT` 14 s, `TestPrepareRollbackIT` 8 s; con las de la tarea 20, unos 125 s.

## Cambios respecto al plan

- **`create` lleva `--skills off`** (decididor, por consenso; *aprobado por la persona*: especificación §8.2 cambiada, y corregido allí que el `origin` del clon del sandbox es `/run/sandbox/source` y no GitHub). Sin la opción sbx monta en `~/.claude/skills` un almacén de skills compartido de solo lectura: `Copy` no puede vaciar ni escribir ahí y dentro se verían los skills de la persona, que ganarían por nombre a los del Brain (contra «Cosas del entorno», §8.3 y la decisión 43). Descartadas: `--skills readwrite` (el `rm -rf` de `Copy` borraría el almacén compartido de todos los sandboxes), `CLAUDE_CONFIG_DIR` en otra carpeta (sin medir, mueve toda la configuración de Claude y el almacén seguiría montado) y cambiar `skills.defaultMode` de sbx (toca la máquina de la persona).
- **Todo fallo de `Copy` y de los guiones de git (también los de `Prepare`) envuelve `ErrUnavailable`**, también un código ≠0 del guion (git que falla dentro), salvo con ctx cancelado (decididor, por consenso; *aprobado por la persona*: arquitectura §3.11 y §6 cambiadas, y las tareas 23, 26 y 32). Así `factory` pregunta siempre a `Exists`: sbx también sale con 1 por errores suyos (medido: «context canceled»), y con la regla de antes («solo el 125») un fallo de sbx contaría como fallo del issue y podría abrir la ronda `fallos` sin culpa suya. Con sbx vivo el resultado es el mismo (fallo del issue); solo cuesta un `sbx ls` en el camino de error. Descartado: solo el 125 (lo de antes) y reconocer los textos de stderr de sbx (frágil entre versiones). `Prepare` falla también sin `ErrUnavailable` si no hay plantilla o el sandbox con su nombre es de otro clon; quien llama pasa igual todo error de `Prepare` por `Exists`. **`Run` queda fuera**: el código de su orden es el del agente o de `proyecto.sh` y vuelve en `Exit.Code` sin error; solo el 125 o un fallo del CLI son `ErrUnavailable`.
- **`Prepare` no toca un sandbox con su nombre que no esté en `Ours`** (mismo prefijo, otro clon): da error sin cambiar sus reglas (especificación §8.1).
- **GitHub nunca entra en la red**: un host de `red` igual a una de las cuatro denegaciones se salta (sbx rechazaría el `allow` o el `deny`).
- **`ResetTo` no se queda atascado al abortar**: si `merge --abort` falla, sigue (el `reset --hard` siguiente quita `MERGE_HEAD`); una secuencia de cherry-pick o un revert a medias (`CHERRY_PICK_HEAD`, `REVERT_HEAD` o la carpeta `sequencer`) se cancela con `cherry-pick --abort` o, si falla, `--quit` (`reset --hard` no quita `sequencer` y `switch` se niega con ella); si `rebase --abort` falla, prueba `git am --abort`. `AbortMerge` cae en `reset --hard` si `merge --abort` falla: tira los cambios sin commit, que en ese punto (fusión no resuelta) se descartan igual.
- **`GitState` cuenta también como `cherry-pick` un revert o una secuencia de cherry-pick a medias**, y como `rebase` un `git am`: así `land` los toma por estado de git inválido en vez de hacer commit de las marcas de conflicto. Los valores de `InProgress` siguen siendo los cuatro de la tarea.
- **Los commits del Engine van con `--no-verify`** (`CommitLeftovers` y el merge de `StartMerge`): un hook del proyecto (por ejemplo, husky tras un `npm install` del agente) no puede bloquear un commit mecánico; lo comprueba después `decidir-fase`.
- **El `Read` del tar de `Copy` no puede bloquearse sin fin** (de la tarea 04): `proc.Run` espera a la copia de `Stdin`, aunque venza el límite, y no puede cortar un `Read` bloqueado. Se pasa un lector en memoria (por ejemplo un `bytes.Reader`), no un `io.Pipe` con una goroutine que escriba: las goroutines solo están en `proc` (arquitectura principio 10).

## Referencias

- `../especificacion.md` §8.2-8.4, §8.7, §8.8, §4.7, §6.1.10, §6.2.8-6.2.9, §6.9, decisión 42.
- `../arquitectura.md` §1 (principio 12), §3.11, §10, §13 (integración y «Nada se fuerza»), «Contexto / sbx», decisión 28.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
