---
type: tecnico
title: Tarea 24 · factory.Start y cableado de main
description: Arranque de la especificación 6.1 (comprobaciones que paran, clon con la rama de desarrollo, comprobaciones que esperan, avisos, tablero, etiqueta, plantilla) y main completo con configuración, cerrojo con hash, Brain, plantillas de comment, log, señales y dependencias reales.
---

# Tarea 24 · `factory.Start` y `main` completo

## Objetivo

Que `software-factory --config F` arranque de verdad:

- lee la configuración;
- coge el cerrojo del repositorio;
- monta el log;
- carga el Brain y las plantillas de los comentarios;
- comprueba la máquina;
- deja el clon, el tablero, la etiqueta y la plantilla listos.

Después, de momento, sale. El bucle viene en la tarea 25 y la limpieza de restos en la 33.

## Depende de

Tareas 03, 05, 13 (`comment.New`), 14 (`git.Open`/`Clone`) y 23.

## Qué hay que hacer

1. **`factory.go`**, solo con la interfaz `Factory` (`Start` y `Run`), y **`loop.go`** con el tipo sin exportar `factory`, `var _ Factory = (*factory)(nil)`, `Options` y `New` (arquitectura §3.12 y §5), y `dirs` (`<carpeta>/{clon,logs,issues}`, creadas con 0700; las sesiones van en `issues/<N>/sesiones/`, arquitectura §11):
   ```go
   func New(cfg config.Config, run proc.Runner, b brain.Brain, gh github.Client, boxes sandbox.Sandboxes, texts comment.Texts, log *slog.Logger, opts Options) Factory
   func (f *factory) Start(ctx context.Context) error // solo devuelve error fatal, errWouldWait (--run-once) o ctx
   ```
   `New` **no** recibe `git.Repo`: lo crea `Start` cuando ya conoce el autor por defecto (arquitectura decisión 26).
2. **`startup.go`**, `Start(ctx)` (especificación §6.1, pasos 3-9; arquitectura §6 «Arranque»), en este orden:
   1. `checkFatal`:
      - `Account` con scopes `repo`, `project` y `workflow` (sin cabecera = token no clásico; `workflow` hace falta para subir cambios en `.github/workflows/`, especificación decisión 45);
      - `unix.Access("/dev/kvm", R_OK|W_OK)`;
      - `run.LookPath` (`proc.Runner`) de `sbx`, `docker` y `git`.

      Devuelve error y `main` sale con 1. Con la cuenta ya conocida, completa `cfg.Person` y `cfg.GitAuthor` si están vacíos (nombre de la cuenta, o el login si no tiene; correo `<id>+<login>@users.noreply.github.com`).
   2. **Clon** (especificación §6.1, paso 4):
      - si existe `<carpeta>/clon`, `git.Open(f.run, clon, cfg.DevBranch, token, author)` y `Fetch --prune`; si no, `git.Clone(ctx, f.run, url, clon, cfg.DevBranch, token, author)` (tarea 14: `--branch`, la única rama local es la de desarrollo);
      - un `*git.RemoteError` es infraestructura: espera y reintenta (la tarea 25 lo pasa a `infra`); con `--run-once`, `errWouldWait`;
      - si `<rama>` no existe en GitHub (`BranchExists`), el clon no se puede hacer: es una comprobación que espera, como las del paso siguiente;
      - limpieza del clon: `MergeInProgress` → `MergeAbort`; HEAD separado → `SwitchDev`; en la rama de desarrollo, `ResetHard origin/<rama>`, que deshace un squash sin subir. Queda en `<rama>` igual que `origin/<rama>`.
   3. `waitReady`, que reintenta cada `espera_min` hasta que todo cuadra y lo dice claro en el log (especificación §6.1, paso 5):
      - secreto `anthropic` en sbx;
      - daemon de sbx al día. Si `DaemonNeedsRestart`, coge el cerrojo exclusivo `/run/lock/software-factory-sbx-daemon.lock`, **vuelve a mirar `DaemonNeedsRestart`** (otra factoría puede haberlo reiniciado mientras esperaba) y solo entonces `RestartDaemon` (arquitectura §8). El compartido de la vuelta llega en la tarea 25;
      - `origin/<rama>` existe en el clon ya traído;
      - `do-proyecto` en `origin/<rama>` (`.claude/skills/do-proyecto/SKILL.md` y `proyecto.sh`, con `git.HasFile`);
      - tablero sin ambigüedad: `EnsureBoard(columns(brain))` no devuelve `github.ErrAmbiguousBoard` (especificación §6.1.7).

      Con `--run-once`, `waitReady` **no espera**: si algo no cuadra, lo dice en el log y `Start` devuelve `errWouldWait`, y `main` sale con 1 (especificación §2.1, arquitectura §6 «Arranque»). Lo mismo con el tablero ambiguo.
   4. `warn` (especificación §6.1, paso 6):
      - secreto `github` en sbx;
      - `cfg.Person` es la cuenta del token (lo que pasa por defecto): las menciones `@persona` no le notificarán (especificación §2.2, decisión 50);
      - el aviso por `red` con GitHub o `**` solo si la denegación por sandbox no funciona (tarea 21, «Resultado»).
   5. **Tablero** (el que ha dejado listo `waitReady`), **etiqueta** `agente trabajando` con color `D93F0B` y **plantilla**: `ensureTemplate` en `template.go`:
      - se construye si falta la etiqueta `software-factory-<brain>:<hash>` (no existe o ha cambiado el hash) o si tiene más de 7 días; se mira al arrancar y al empezar cada vuelta, cuando esta factoría no tiene ningún agente en marcha (arquitectura decisión 11);
      - con el cerrojo exclusivo `/run/lock/software-factory-plantilla-<brain>.lock`; **al conseguirlo se vuelve a mirar con `TemplateAge`**: solo si la etiqueta existe **y** no tiene más de 7 días no se construye (mirar solo si existe impediría reconstruirla por edad; arquitectura §8);
      - si la construcción falla y hay una plantilla anterior, se sigue con ella y se apunta en el log; si no hay ninguna, es de infraestructura;
      - `boxes.SetTemplate(tag)`.

      La limpieza de restos (paso 10) llega en la tarea 33.
3. **`main.go`** completo (arquitectura §6 «Arranque», §7 «Fatal», §8):
   - `config.Load`, y aviso si los permisos no son 600;
   - `lock.TryExclusive("/run/lock/software-factory-" + cfg.Repo.Slug() + ".lock")` (con el hash, tarea 02): con `ErrBusy`, mensaje y código 1;
   - `logging.New(<carpeta>/logs, os.Stdout, token)`;
   - Brain: `fs.Sub(softwarefactory.Brains, "brain/"+cfg.Brain)` o, con `--brain`, `os.DirFS`; `brain.Load`: un Brain inválido es fatal (sale con 1);
   - `texts, err := comment.New()`: si las plantillas no compilan, sale con 1;
   - `run := proc.New()`, `github.New` y `sandbox.New(run, cfg.Repo, <carpeta>/clon, cfg.Network)`. **No** crea `git.Repo`: el autor por defecto solo se conoce tras `Account` (arquitectura «Descartado»);
   - `factory.New(cfg, run, brain, gh, boxes, texts, log, opts)`. `main` es el único sitio donde se crean las instancias y se conectan, a mano y sin contenedor (arquitectura principio 9 y §5); todo se pasa como interfaz;
   - `signal.NotifyContext(SIGTERM, os.Interrupt)`;
   - `f.Start(ctx)` y, de momento, salir con 0 (la tarea 25 añade `Run`); con `errWouldWait`, sale con 1;
   - un error fatal se escribe y sale con 1.

## Fuera de esta tarea

- La limpieza de restos (paso 10 de §6.1, tarea 33).
- El bucle (tarea 25).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
go build ./engine/cmd/software-factory
```

Con fakes:

- [x] `factory.go` solo tiene la interfaz `Factory`; `main` monta todo a mano y ningún paquete usa un tipo concreto de otro.
- [x] Scopes sin `project` o sin `workflow` → error fatal; sin cabecera → fatal con «token no clásico».
- [x] Sin `persona` en la configuración, `cfg.Person` es el login de la cuenta y el log avisa de que las menciones no le notificarán; con otra persona, sin aviso.
- [x] El primer `Start` clona con la rama de desarrollo (es la única rama local, aunque la rama por defecto del bare sea otra); el segundo hace `Open` + `Fetch`.
- [x] Los commits del Engine llevan el autor por defecto (nombre de la cuenta y correo `noreply`) si no hay `git_autor`.
- [x] Sin `<rama>` en el «origin» bare, `Start` espera; tras crearla, clona y sigue.
- [x] Sin `anthropic` en los secretos, `Start` espera (se ve en el log) y sigue en cuanto aparece (`synctest`).
- [x] Sin `do-proyecto` en `origin/<rama>`, espera; tras un push al «origin» bare que lo añade, sigue (el `Fetch` de cada intento lo trae).
- [x] Clon con un squash sin subir, con un merge a medias y con HEAD separado → queda en `<rama>` igual que `origin/<rama>`.
- [x] Daemon: si `DaemonNeedsRestart` da true y, ya con el exclusivo, false, no se llama a `RestartDaemon`.
- [x] Tablero ambiguo → espera sin salir.
- [x] Con `RunOnce` y sin `anthropic` → `Start` devuelve `errWouldWait` enseguida, sin esperar. Lo mismo con el tablero ambiguo y con un fallo de red al clonar.
- [x] La plantilla se construye si falta o tiene más de 7 días, y no si existe y es reciente (mirado otra vez con el cerrojo cogido); si la construcción falla y hay una anterior, `Start` sigue con ella.

A mano:

- [x] Dos `software-factory --config F` a la vez: el segundo sale con 1 y «cerrojo ocupado». El cerrojo es `/run/lock/software-factory-<dueño>-<repo>-<6 hex>.lock`.
- [x] Con `--brain` apuntando a un Brain inválido (sin `plantilla/Dockerfile`), sale con 1 y el motivo.
- [x] Contra prueba-bucle-ralph, el arranque termina, aparece el clon en `<carpeta>/clon` sin el token en `.git/config` y el log está en `<carpeta>/logs/engine.log` con el token tachado. Hasta la tarea 38, el arranque espera por la falta de `do-proyecto`; se puede comprobar con `--brain` y un repositorio que ya lo tenga, o comprobar solo que espera con el mensaje claro.

- [x] **A comprobar con sbx real** (decisión de la persona en esta tarea): un sandbox creado con `--clone` sobre el clon del Engine, parado y en marcha; vaciar y volver a clonar el clon; `boxes.Remove` (y `Stop`) salen sin error aunque el remoto `sandbox-<n>` ya no esté en el `.git/config` nuevo. Si fallaran, `Start` esperaría para siempre tras el arreglo. El `fakeSandboxes` da por hecho que no fallan.
  Medido en la tarea 24: Stop y Remove salen sin error con el clon vaciado y vuelto a clonar, con sandboxes en marcha y parados; al parar un sandbox, sbx quita su remoto sandbox-<n> del .git/config.

## Cambios respecto al plan

- **El límite de las órdenes git** (de la tarea 14): una orden git que pasa su límite (5 min) da un error que envuelve `git.ErrLimit`, no `*git.RemoteError`, también en `Clone` y `Fetch` (un clon colgado). En el paso 2, `*git.RemoteError` **o** `git.ErrLimit` es infraestructura: espera y reintenta; con `--run-once`, `errWouldWait`.
- **Variables de git heredadas** (de la tarea 14): lo primero de `main`, antes de lanzar nada, es `git.ClearInheritedRepo()`; si da error, sale con 1. Los nombres que quita se guardan y se apuntan en el log en cuanto existe (`logging.New` va después de `config.Load` y del cerrojo), **solo los nombres** (un `GIT_CONFIG_PARAMETERS` heredado puede llevar un token). Sin eso, `Repo` se niega a lanzar git. Se comprueba a mano: lanzado con `GIT_DIR=/tmp/x/.git`, el log nombra `GIT_DIR` sin su valor y el clon funciona.

- **De la tarea 19**: `EnsureBoard` adopta un proyecto que se llame como el repositorio aunque esté cerrado (decisión de la persona). Sus errores, además de las tres clases: `github.ErrAmbiguousBoard` (va a `waitReady`) y `*github.BoardGoneError` si el proyecto no tiene campo `Status`, desaparece mientras se prepara o GitHub rechaza una de sus escrituras con un 404 o un 422 (`NOT_FOUND`, `UNPROCESSABLE`, `VALIDATION`).

- **Clon roto o de otro repositorio** (decisión de la persona en esta tarea; especificación §6.1 paso 4 y §6.9, arquitectura §3.1, §3.9, §6 «Arranque» y §7):
  - Con el clon ya existente, antes del `Fetch`, `OriginURL` se compara con `cfg.Repo.SameURL`: otro repositorio es **fatal sin arreglo y sin tocar nada**. Métodos nuevos: `git.Repo.OriginURL`, `config.Repo.URL()` y `config.Repo.SameURL()`.
  - Un error de git **local** sin clase (no `*git.RemoteError`, `git.ErrLimit` ni ctx) de `Open`/`OriginURL` (sin `origin`), `Clone`, `MergeAbort` o `ResetHard`, o `origin/<rama>` que no llega al clon aunque la rama exista en GitHub, lleva al **arreglo**, una vez por `Start`: antes se mira otra vez `BranchExists` (si la rama no existe, se espera); WARN; si `clon` es un enlace o un fichero, fatal sin tocar nada; se vacía `<carpeta>/clon` por dentro (`ReadDir` + `RemoveAll` de cada entrada, para que la carpeta que montan los sandboxes siga siendo la misma) y se clona en la misma carpeta. Un `*git.RemoteError` o `git.ErrLimit` del reclonado espera; un error sin clase, o no poder vaciarla, es fatal con los dos errores.
  - También llevan al arreglo, por la misma regla («al abrirlo o limpiarlo»), los errores sin clase de `Fetch`, `OnDev`, `IsAncestor` y `RevParse`; la segunda mirada a `BranchExists` evita tomar por clon roto un error del remoto sin clase (un repositorio o una rama que no se encuentran). Si la rama no existe en GitHub, se espera también después del arreglo. El enlace o el fichero en `clon` se mira solo en el camino del arreglo: un `clon` que es un enlace a un clon sano se usa.
  - El error de `SwitchDev` no decide: se apunta en el WARN y sigue `ResetHard`, que arregla lo que deja el propio Engine (un squash con conflicto sin `MERGE_HEAD`, la rama de desarrollo reescrita con HEAD separado).
  - Tras el arreglo se borran (`Remove`) todos los sandboxes de la factoría (`Ours`): su workspace era ese clon, y sbx tenía sus remotos `sandbox-<n>` en el `.git/config` vaciado. Se vuelven a crear cuando hacen falta. Sin arreglo, la limpieza no cambia. Se hace en `Start` justo después de `waitReady` (el daemon ya está comprobado) y antes de la etiqueta y la plantilla, que pueden tardar y en las que una parada perdería el dato; el campo `fix` de `factory` dice que hubo arreglo, y es el mismo que impide repetirlo. Un fallo de `Ours` o `Remove` es infraestructura y espera; con `--run-once`, `errWouldWait`.
- **`Factory` solo con `Start`**: `Run` entra en `factory.go` con su implementación en la tarea 25. Un `Run` vacío aquí sería código muerto: `main` aún no lo llama.
- **Esperas del arranque**: la espera mínima cada `espera_min` (`waitFor`), sin `backoff`; cada intento repite el paso del clon (`BranchExists`, `Open`+`Fetch` o `Clone`, `origin/<rama>` en el clon, limpieza) y las comprobaciones, y el log junta en una línea todo lo que falta. Al arrancar solo son fatales `checkFatal` (con `Account`: un 401 o un `*github.PermanentError` son «token inválido», especificación §6.1.3) y el error de git local del clon; cualquier otro error (etiqueta, plantilla, `EnsureBoard` que no es ambigüedad, `Account` sin red o sin cupo) espera.
- **Plantilla anterior** (especificación §8.9): es la misma etiqueta `software-factory-<brain>:<hash>` ya cargada pero con más de 7 días; `sandbox.Sandboxes` no lista las de otro hash. Si cambia el hash y la construcción falla, se espera como infraestructura. La carpeta temporal de `BuildTemplate` es `<carpeta_trabajo>` (el tar ocupa GB y `/tmp` puede ser tmpfs).
- **Permisos del clon** (paso 1, `<carpeta>/{clon,logs,issues}` en 0700): `git clone` crearía `clon` con la umask (el clon real quedó en 0775), así que `Start` crea la carpeta con 0700 antes de clonar; el arreglo la vacía sin volver a crearla, así que se queda como estaba. Una carpeta `clon` que ya existe con otros permisos (sana, o la que vacía el arreglo) no se toca, igual que la raíz, `logs` e `issues` (`MkdirAll` no cambia los permisos de lo que existe): la raíz en 0700 ya la deja solo para la persona, un `chmod` de un `clon` que sea un enlace cambiaría su destino, y `gosec` (G302) no admite un `os.Chmod` con 0700. Un clon de antes en 0775, como el de prueba-bucle-ralph, se corrige a mano (`chmod 700`) o borrándolo. `dirs.create` no crea `clon`, porque que exista es lo que dice que ya hay un clon.
- **`git.Repo.OnDev`** (método nuevo): la limpieza del clon necesita saber si HEAD está separado, y el paquete no lo ofrecía. `requireDev` lo usa.
- **`GIT_CEILING_DIRECTORIES`** en el entorno de cada orden git de `Repo` (la carpeta que contiene el clon): con un `.git` roto en `<carpeta>/clon`, git buscaba un repositorio hacia arriba y, si la carpeta de trabajo estaba dentro de otro repositorio, `Fetch` o `ResetHard` habrían ido contra ese.

## Referencias

- `../especificacion.md` §6.1, §2.1, §2.2, §3, §6.9 (lo que termina el proceso), §8.6, §8.9, decisiones 15, 45 y 50.
- `../arquitectura.md` §3.4 (rutas de los cerrojos), §3.8 (`comment.New`), §3.9, §3.12, §6 «Arranque», §7 («Fatal»), §8 (cerrojos), §11, decisiones 11, 25 y 26.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
