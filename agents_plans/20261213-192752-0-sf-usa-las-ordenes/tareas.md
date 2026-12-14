---
description: Plan de tareas, en seis fases, para que la Software Factory deje su código de sbx, GitHub y git y use agent-sandbox.sh, github-issue.sh, github-kanban.sh y git-manager.sh - ampliar y probar las órdenes, GitHub, adaptadores, worktrees y agent-sandbox, limpieza y prueba completa.
sources:
  - resource: refactorizacion.md
---

# La Software Factory usa las órdenes del kit: tareas

Las tareas con check que llevan a cabo el plan de [refactorización](refactorizacion.md), repartidas en seis fases.
Cada fase deja la SF compilando y con sus tests y su lint en verde.

## Intención

La de [refactorizacion.md](refactorizacion.md), que hay que leer entera antes de aplicar cualquier fase. En resumen:
la SF borra su código Go de sbx, GitHub y git y pasa a llamar a las órdenes del kit. Se queda solo con lo suyo: el
bucle, el tablero en términos de la fábrica, las fases del Brain, las rondas de preguntas y la telemetría.

Este plan añade:
- las decisiones de detalle que faltaban (ver «Decisiones»);
- las respuestas a las «Dudas pendientes» de la refactorización;
- el reparto en fases.

**La SF no la usa nadie**, así que no se mantiene ninguna compatibilidad: config, carpetas, ramas y formato de la
telemetría pueden cambiar.

## Contexto

Lo que sigue se averiguó analizando el código. Las rutas `E/` son `software-factory/engine/internal/`.

### Reglas de la SF que hay que respetar

- **Capas** (`E/arquitectura/arquitectura_test.go`, mapa `layers` en las líneas 15-45, y depguard en
  `software-factory/.golangci.yml`):
  - Integraciones (capa 2) solo importan primitivas.
  - `factory` no importa integraciones ni `proc`/`lock`: los managers le reexportan los tipos en su `types.go`.
  - Todo paquete nuevo o borrado se pone o se quita en `layers`. Si no, `TestLayers` falla.
  - La exclusión de `interfacebloat` (`.golangci.yml:166-172`) nombra los ficheros con interfaces grandes:
    hay que actualizarla si cambian.
- **Procesos**: solo con `primitivas/proc` (`proc.Cmd{Name, Args, Dir, Env, Stdin, Stdout, Stderr, Limit, Grace}`).
  - Si sale con un código distinto de 0, devuelve `*proc.ExitError` con el `Result` relleno.
  - El token nunca va en argv: se pasa en `Env` (`GH_TOKEN=`, `GIT_MANAGER_TOKEN=`) con `cfg.Token.Reveal()`.
  - Hay un ejemplo en `E/../cmd/software-factory/e2e_test.go:288-299`.
- **Probar** (desde `software-factory/`, con `source ~/.profile` antes):

  ```
  go build ./... && go vet ./... && go test ./... && golangci-lint run
  for tag in integration skills e2e; do go vet -tags $tag ./... && golangci-lint run --build-tags $tag; done
  ```

  - Sin `//nolint`.
  - Sin `time.Sleep`: se usa `synctest`.
  - Sin variables `GIT_*` heredadas: `ClearInheritedRepo`.
- **Concurrencia**: la SF trabaja **un issue cada vez**.
  - Hay un solo `turn` por vuelta y ninguna goroutine en `factory` ni en los managers.
  - Hay un Engine por repositorio (lock en `/run/lock`).
  - Así que dos agentes nunca escriben a la vez en el mismo `.git`. Esto resuelve la duda de concurrencia de la
    refactorización: `busy` de agent-sandbox no hace falta para eso.

### GitHub (fase 2)

- `github.Client` (`E/integraciones/github/github.go:14-90`) tiene **18** métodos (la refactorización decía 20).
  `managers/issues` los usa todos. Correspondencia con las órdenes:

  | Método | Orden | Notas |
  |---|---|---|
  | `Account` | `github-issue.sh whoami --json` | `scopes: null` en un token de grano fino |
  | `OpenIssues` | `github-issue.sh list --state open --limit 0 --json` | **No trae `body`** (se quita en `github-issue.sh:639`). Ver «Decisiones» |
  | `Issue` | `view N --json` | 3 si no existe |
  | `Comments` | `view N --comments --json` | campo `comments[]` con `id`, `node_id`, `url`, `author`, `body`, `created_at` |
  | `Permission` | `permission LOGIN --json` | |
  | `EnsureLabel` | `label create NAME --color C --force` | |
  | `AddLabel` / `RemoveLabel` | `edit N --add-label` / `--remove-label` | Con `RemoveLabel`, un issue que no existe sale con 3, y en Go ese caso era `nil` |
  | `RemoveLabelEverywhere` | `list --state all --label L --limit 0` y `edit` por issue | |
  | `Comment` | `comment N --body-file - --json` | El cuerpo va por stdin. Uno demasiado largo sale con 1 y `(HTTP 422)` |
  | `Close` | `close N --reason completed\|not_planned` | |
  | `BranchExists` | — | Sale del interfaz: lo resuelve git (fases 3 y 4) |
  | `EnsureBoard` | `github-kanban.sh ensure --title T --column N:COLOR... --view Kanban --json` | Si es ambiguo, sale con 2 y el mensaje `several projects are called` |
  | `Cards` | `github-kanban.sh items --project N --state all --json` | `item_id`, `column`, `issue_status`, `state` |
  | `AddCard` + `SetColumn` | `github-kanban.sh move N --column C --project P` | `move` añade la tarjeta si falta |
  | `Editors` | `comment-editors NODE_ID --json` | |
  | `SetIssueStatus` | `status N STATUS --skip-closed` | Un estado que no existe sale con 3 |

- Códigos de las órdenes de github:
  - 0: bien;
  - 1: sin clasificar (un 5xx, un 422...), con `(HTTP nnn)` en el mensaje si se conoce;
  - 2: uso, o `ensure` ambiguo;
  - 3: no existe;
  - 4: autenticación o permisos;
  - 5: falta un requisito;
  - 6: límite de peticiones, con una línea `rate limit; reset=<epoch>` o `retry-after=60` en stderr.

  Los mensajes de error son parte del contrato (`agents_wiki/github/ADR.md`, ADR-01).
- `managers/infra/errors.go` clasifica por tipos de `integraciones/github`:
  - `ErrUnavailable`, `*RateLimitError`, `*BoardGoneError` y `ErrUnauthorized`: infraestructura, se reintenta;
  - `*PermanentError`: fallo del issue.

  `backoff.go:231` espera hasta `Reset` más 5 s.
- `fakes.GitHub` (`E/fakes/github.go`) implementa la interfaz entera y registra las llamadas en `Calls` y `Writes`.
  Tiene fallos inyectables (`Errs`, `Injected{Lost}`). Los tests de `factory` lo usan unas 318 veces, sobre todo
  `.gh.Writes` (139).
- `github.Repo` lo usan también `protocolos/config`, `config/slug.go`, `fakes/sandboxes.go` y `main.go`: se queda en
  el paquete.
- `E/integraciones/github/e2e_test.go` llama a funciones privadas y a githubv4, así que desaparece con el paquete. Lo
  cubre `github/tests/e2e.sh`.
- `github/tests/e2e.sh` no se ha lanzado nunca. Lo que no cubre y la SF usa:
  - `list`, `status` (y `--skip-closed`), `permission`, `comment-editors` y `whoami`;
  - `edit --add-label` y `--remove-label`, `label create --force` y `close --reason completed`;
  - `ensure` creando el proyecto, enlazándolo y creando la vista;
  - `move` de una tarjeta que ya está, y los códigos 3 y 4.

### git (fases 3 y 4)

- `git.Repo` (`E/integraciones/git/git.go`) y `managers/workspace` (`IssueBranch`, `Prepare`, `CleanClone`,
  `Fetch`, `SwitchDev`, `FetchSandbox`, `EnsureIssueBranch`, `IssueFolder`, `RemoteSHA`, `DeleteIssueBranch`,
  `Contains`, `SessionCommits`, `CheckMerge`, `Squash`, `UndoSquash`, `DevConflicts`, `MergeOnHost`,
  `DevStillInside`, `PushIssue`, `CheckConflict`...). A dónde va cada uno:

  | Hoy | Pasa a |
  |---|---|
  | `Prepare`/`clone`/`openClone`/`checkOrigin`/`FixCause` | `integraciones/git`: clone y fetch con el token |
  | `EnsureIssueBranch` | `git-manager start N SLUG --carpeta <carpeta_trabajo>` |
  | `DevConflicts` + `MergeOnHost` | `git-manager update N` |
  | `mergeInBox`/`StartMerge` | `update N` sale con 10, luego `fusionar` y `update --continue`/`--abort` |
  | `PushIssue`/`PushBranch` | `git-manager push N` |
  | `Squash`, `safetyNet`, `PushBranch(dev)`, `checkClose`, `DeleteIssueBranch`, `pushedClose`, `resumeCut` | `git-manager close N -m ... --fichero ... --verificar ...`, que se puede repetir |
  | `CheckConflict` (conflicto resuelto por la persona) | `git-manager pull N` y `status N --desde <ronda> --contiene <dev>`: `desciende_de`, `contiene` y `bloques` |
  | `CleanClone`, `SwitchDev`, `Detach`, `UndoSquash`, `JoinCleanup`, `DevStillInside` | Desaparecen: el clon se queda siempre en la rama de desarrollo |
  | `FetchSandbox` | Desaparece: los commits ya están en el worktree |
  | `IssueFolder`, `SessionCommits`, `ChangedFiles`, `Log`, `DiffStat`, `HasFile`, `HasCommit`, `RevParse`, `IsAncestor`, `RemoteSHA`, `ConflictMarkers` | Lecturas en `integraciones/git` |
  | `CommitLeftovers`, `ResetBox`/`ResetTo` (descartar una sesión), limpiar restos | Escritura local en el worktree, en `integraciones/git` |

- `BranchExists` (es de GitHub, no de git) se usa en tres sitios:
  - `factory/clone.go:18`: esperar a que exista la rama de desarrollo antes de clonar;
  - `turn.go:287`: `EnsureIssueBranch`;
  - `respond.go:300`: `issueExists`, que alimenta `findFolder`, `readRound`, `resumeCut` e `issueHead`.

  Se sustituyen así:
  - el primero, por `git ls-remote --heads origin <rama>`;
  - el segundo, por `start`, que se puede repetir;
  - el tercero, por una lectura tras el fetch: `git for-each-ref refs/remotes/origin/issue_<N>_*`.
- Interfaz de git-manager (`git-manager/README.md`, `agents_wiki/git-manager/`):
  - Opciones globales: `--repo`, `--base`, `--json`, y el token por `GIT_MANAGER_TOKEN`.
  - La SF pasa siempre `--repo <carpeta_trabajo>/clon --base <rama>`.
  - El worktree de `start --carpeta <carpeta_trabajo>` es `<carpeta_trabajo>/clon-wt-issue_<N>_<slug>`.
  - Códigos: 0-5, y además:
    - 10: conflictos;
    - 11: la base no está dentro;
    - 12: origin se ha movido;
    - 13: la verificación ha fallado;
    - 14: nada que fusionar;
    - 15: worktree sucio;
    - 16: el squash publicado es distinto.
  - `close --verificar ORDEN` lanza `sh -c ORDEN` en un worktree temporal con `GIT_MANAGER_WORKTREE` y
    `GIT_MANAGER_SQUASH`; su salida va a stderr. git-manager no pone identidad de git: hereda
    `GIT_AUTHOR_*`/`GIT_COMMITTER_*`.
  - No borra las `GIT_CONFIG_COUNT/KEY/VALUE` heredadas. La SF no se las pasa a git-manager.
  - No tiene ninguna orden que solo haga el avance rápido desde origin: es el `pull N` nuevo de la fase 1.
- `brain.Slug(título)` da guiones (`anadir-archunit`). git-manager exige `[a-z0-9_]+`.
- Tests de hoy:
  - `fakes.Sandboxes` usa git real (cada caja es un clon y `AgentFunc` hace commits de verdad).
  - `E/factory/env_test.go:107-142` monta un `origin.git` desnudo, un clon de trabajo y el clon del Engine.
  - Muchos tests comprueban nombres `issue-N`: finish_test 60 veces, devbranch_test 32, respond_test 27,
    turn_test 25...

### Agentes (fases 3 y 4)

- **Hoy:**
  - Una sandbox de sbx por issue.
  - `claude -p "/<skill> ~/factory/entrada.json" --model M ... --output-format json --json-schema <esquema>`
    (`E/protocolos/claude/args.go`).
  - Un tar al home con los skills del Brain, `factory/entrada.json` y `factory/esquemas/<kind>.v1.json` (cinco
    esquemas; el de `decidir-fase` lleva las fases).
  - `session.go`:
    - `runAgent` → `fillInput` → `sessionBase` → `copyInput` → `launch` → `readOutput` → `sessionResult` →
      telemetría → `land`.
    - `land` hace `bring` (`FetchSandbox`, `IsAncestor`, `SessionCommits`, `ChangedFiles`, `forbidden`), descarta o
      hace `push`, y `commitLeftovers`.
  - `forbidden`/`mayChange` (`session.go:397-421`):
    - nadie toca `.claude/skills/do-software-factory-build/`;
    - `decidir-fase` solo toca `<carpeta>/dudas.md`;
    - `respuestas-*` solo toca `<carpeta>/...`.
- **Telemetría** (`E/protocolos/telemetry/build.go:15-52`): sale de `agentrunner.Session`. En `result.json` de
  agent-sandbox, lo equivalente es:

  | Telemetría | `result.json` |
  |---|---|
  | `duracion_claude_ms` | `agent_duration_ms` |
  | `duracion_api_ms` | `duration_api_ms` |
  | `turnos` | `turns` |
  | `coste_usd` | `cost_usd` |
  | `subagentes` | `agent_subagents` |
  | `permisos_denegados` | `permission_denials` |
  | `tokens` | `tokens` (`cache_write` en lugar de `cache_creation`, `reasoning`) |
  | `modelos` | `models` (anidado: `{modelo:{tokens, cost_usd}}`) |
  | `session_id` | `session_id` |
  | `rc` | `exit_code` |
  | `duracion_ms` | `duration_ms` (incluye crear la VM) |

- **agent-sandbox** (`agents_wiki/agent-sandbox/contrato.md`, `AGENT-SANDBOX.md`):
  - `run --output DIR` exige una carpeta nueva o vacía.
  - Sin `--json` ni `--quiet`: escribe el progreso en stdout, que la SF redirige.
  - Códigos de `run`:
    - 0: `completed`;
    - 1: `failed`;
    - 2: uso;
    - 3: timeout;
    - 4: parado;
    - 5: `infra_error`;
    - 6: `busy`;
    - 7: `quota_exhausted`.
  - `structured_output` llega sin validar y puede ser `null` con `completed`.
  - `commits` va del más antiguo al más nuevo; en Go, `workspace.Commit` era al revés.
  - `--git rw` exige que `--project` sea la raíz del worktree y monta con escritura su `.git` y el común.
  - La identidad de git sale de `GIT_AUTHOR_NAME`/`GIT_AUTHOR_EMAIL` o de la config del proyecto. Si falta, el
    agente no puede hacer commits.
  - `--skills` **copia** las entradas y exige `--no-user-config`.
  - `--mount` monta en la misma ruta, en solo lectura, y no puede ser ni contener el proyecto.
  - `--timeout` cuenta desde que se crea la VM.
  - `exec` solo tiene `--output`, `--project`, `--timeout`, `--git` y `--mount`. Su `result.json` lleva `status`,
    `exit_code`, `command_exit_code` y la duración; su salida va a `exec.log`.
  - `busy` es por carpeta: dos worktrees hermanos no se bloquean.
  - Un secreto `github` en sbx hace fallar `run` con 5; hoy la SF solo avisa.
  - `setup` es interactivo y no tiene forma de comprobar sin cambiar nada: es el `setup --check` de la fase 1.
- Los tests de integración (`agent-sandbox/tests/it`, `AGENT_SANDBOX_IT=1`) no cubren ninguna de las opciones que va
  a usar la SF: `exec`, `--git rw`, `--no-user-config`, `--skills`, `--mount`, `--no-ask` y `--json-schema`.
- Los skills del Brain (`software-factory/brain/java-angular/skills/`) nombran `~/factory/entrada.json` y
  `~/factory/esquemas/`:
  - en el `argument-hint`, el encabezado y la referencia al esquema de cada `do-factory-*/SKILL.md`;
  - en `do-factory-comun/contrato.md:11,20,43,141-154`;
  - en `formatos.md:11,257,321`.

  `~/.claude/skills/do-factory-comun/...` sigue valiendo, porque `--skills` monta en `/home/agent/.claude/skills`.
- **Plantilla**:
  - `brain/load.go:99-101` exige `plantilla/Dockerfile`;
  - `Brain.Template()` está en `protocolos/brain/brain.go:30-33` y `brain/template.go`;
  - el Engine construye la plantilla al arrancar y en cada vuelta (`startup.go:40`, `turn.go:85`).

### Pruebas reales

- **Repositorio de pruebas**: `logongas/prueba-bucle-ralph`.
- **Config**: `~/factorias/prueba-bucle-ralph.json`, la de `SF_E2E_CONFIG`, con un token clásico con `repo`,
  `project` y `workflow`.
- **e2e del Engine**:

  ```
  SF_E2E_CONFIG=$HOME/factorias/prueba-bucle-ralph.json go test -tags e2e -count=1 -v -timeout 90m ./engine/cmd/software-factory/...
  ```

  No se lanza con `./...`.
- **Banco de skills**:

  ```
  SF_IT_SBX=1 SF_SKILLS_REPO=<copia> go test -tags skills -timeout 3h -run Skills ./engine/internal/factory/...
  ```

## Fases

1. [Fase 1 · Ampliar y probar las órdenes](tareas-001.md): `git-manager pull` y `agent-sandbox.sh setup --check`
   nuevos, y las cuatro órdenes probadas contra GitHub, sbx y Claude reales. La SF no se toca.
2. [Fase 2 · GitHub](tareas-002.md):
   - `integraciones/github` se rehace sobre `github-issue.sh` y `github-kanban.sh`, con una interfaz recortada;
   - `fakes.GitHub` y `infra` se adaptan;
   - salen go-github y githubv4.
3. [Fase 3 · Adaptadores de git y agent-sandbox](tareas-003.md): `integraciones/gitmanager`,
   `integraciones/agentsandbox` e `integraciones/git` (nuevo), con sus tests, todavía sin usar.
4. [Fase 4 · Worktrees y agent-sandbox](tareas-004.md):
   - la SF trabaja con un worktree por issue, git-manager y una VM por agente;
   - los skills del Brain leen la ruta montada y el banco de skills se adapta;
   - se borran sbx, el git que escribe, `claude`, `agentrunner` y la plantilla del Engine;
   - el arranque usa `setup --check`.
5. [Fase 5 · Limpieza](tareas-005.md):
   - sin `red`, sin preguntas en el lanzador y sin `plantilla/`;
   - el instalador pone agent-sandbox con la SF;
   - se actualiza la documentación del kit.
6. [Fase 6 · Prueba completa](tareas-006.md): todos los tests, el lint y el e2e del Engine adaptado, con sesiones
   reales de Claude.

Cada fase depende solo de las anteriores.

## Decisiones

Las de [refactorizacion.md](refactorizacion.md) siguen valiendo. Se añaden estas, tomadas con el usuario:

- **Avance rápido de la rama del issue: `git-manager pull N`**, nuevo y genérico.
  - Hace solo un `merge --ff-only` desde `origin/<rama>` en el worktree.
  - Si se ha divergido, sale con 12; si el worktree está sucio, con 15; si no hay nada que traer, con 0.
  - La SF lo lanza antes de cada agente y antes de `status --desde --contiene`, porque la persona puede haber subido
    commits a la rama (al resolver un conflicto, por ejemplo).
  - **Candidata a ADR** (`agents_wiki/git-manager/ADR.md`).
- **Qué hace la SF con git.**
  - La regla «solo lee» de la refactorización pasa a ser: **todo lo que toca el remoto, la rama base o hace merges
    va por git-manager**.
  - La SF puede lanzar git, en el paquete `integraciones/git`, para:
    - `clone` y `fetch` del clon, con el token por `GIT_CONFIG_*`;
    - las lecturas;
    - escribir **en local, en el worktree del issue**: el commit de restos, volver a un SHA (comprobando antes que
      no queda por debajo de `origin/<rama>`) y limpiar los cambios sin commitear.
  - **Candidata a ADR** (`agents_wiki/software-factory/comun/ADR.md`). Matiza la de la refactorización.
- **Slug de la rama**: `brain.Slug(título)` con los guiones cambiados por `_`.
  - Se fija al crear la rama.
  - Después la rama se encuentra por el número (`git worktree list`, o `refs/remotes/origin/issue_<N>_*`), así
    que un cambio de título no crea otra rama.
- **«Cerrar sin fusionar»**: `git-manager remove N --conservar-remota`. La rama de GitHub se queda, como hoy.
- **Limpieza de worktrees**, al arrancar y en cada vuelta, donde hoy se borran las sandboxes fuera del bucle:
  - los worktrees de issues **cerrados** se borran con `remove N --conservar-remota`;
  - los de issues abiertos fuera del bucle (Backlog) se quedan.
- **`fusionar` solo edita ficheros.**
  - Dice en su salida estructurada si lo ha resuelto.
  - La SF comprueba los ficheros tocados y luego cierra el merge con `update N --continue`. Si quedan bloques, sale
    con 10 y no se sube nada. Si no está resuelto, la SF lanza `update N --abort`.
  - Si el agente hace commits o aborta el merge él mismo, la sesión se trata como historia reescrita y se descarta.
  - **Candidata a ADR** (`agents_wiki/software-factory/factory/bucle/ADR.md`).
- **Rutas de los agentes.**
  - Al arrancar, la SF extrae los skills del Brain (el embebido o el de `--brain`) en
    `<carpeta_trabajo>/brain/skills`, borrando lo que hubiera.
  - Cada sesión tiene:
    - `issues/<N>/sesiones/<base>/entrada/`, con `entrada.json` y `esquemas/<kind>.v1.json`, que se monta con
      `--mount`;
    - `issues/<N>/sesiones/<base>/salida/`, que es el `--output`.
  - El prompt es `/<skill> <ruta absoluta de entrada.json>`.
  - Los skills buscan los esquemas en `esquemas/`, junto a `entrada.json`.
- **Arranque**: `agent-sandbox.sh setup --check`, nuevo y genérico.
  - Hace las comprobaciones de `setup` sin cambiar nada y sale con 0 o 1, diciendo qué falta.
  - La SF lo lanza al arrancar, después de comprobar con `LookPath` que están las cuatro órdenes. Si falla, espera
    como con cualquier problema de `checkReady`.
  - Se adelanta a la fase 4 porque, al borrar sbx, no quedan sus comprobaciones.
  - **Candidata a ADR** (`agents_wiki/agent-sandbox/ADR.md`).
- **Tests de `factory` con el `git-manager.sh` real** del propio kit (`../git-manager/git-manager.sh` desde
  `software-factory/`), sobre el origin desnudo local de `env_test.go`. No hay doble de git-manager. Los caminos de
  error se provocan con git de verdad, como en los tests de git-manager: un commit en origin entre dos pasos, o una
  `--verificar` que falla.
- **El banco de skills se adapta a agent-sandbox**: los mismos casos, con el adaptador nuevo.
- **Pruebas reales**: las lanza el agente que aplica el plan, con `logongas/prueba-bucle-ralph` y
  `~/factorias/prueba-bucle-ralph.json`. Si falta algo (token, `setup`, cuota), la tarea acaba en ❌. El banco de
  skills entero solo se compila; lanzarlo queda para la persona.
- **Paquetes nuevos, con el nombre de la orden**:
  - `integraciones/github` se rehace sobre `github-issue.sh` y `github-kanban.sh`;
  - `integraciones/gitmanager`;
  - `integraciones/agentsandbox`;
  - `integraciones/git` se rehace para clone, fetch, lecturas y escritura local en el worktree.

  Desaparece `integraciones/sbx`. Los managers conservan el nombre (`issues`, `workspace`, `sandboxes`).
- **Seis fases**: las de arriba.
- **Lo que se sigue de decisiones anteriores**, sin pregunta nueva:
  - `OpenIssues` no trae el cuerpo. El plan de piezas descartó `list --with-body`, así que el cuerpo se lee con
    `view N` solo del issue elegido.
  - Los conflictos al cerrar siguen yendo a la persona, como hoy, con una ronda `conflictos`.
  - El cierre se reintenta hasta 3 veces si `close` sale con 12, lanzando `update N` entre una y otra, como hoy con
    el push rechazado.
  - El e2e del Engine deja `gh` y usa las órdenes del kit, para que la SF y sus pruebas hablen con GitHub por el
    mismo sitio.

**Candidatas a ADR de la refactorización**, que van en «Documentación»:
- la SF solo habla con las órdenes del kit;
- clon y worktrees por issue en la carpeta de trabajo, con ramas `issue_N_slug`;
- una VM por agente;
- la red de seguridad es `close --verificar` con `exec`;
- sin `red` ni bloqueo de GitHub;
- `--con-factory` instala también agent-sandbox.

## Documentación

La wiki se actualiza al acabar cada fase (es su última tarea). Qué cambia en cada una:

**Fase 1:**
- `agents_wiki/git-manager/git-manager.md`: el subcomando `pull`, sus pasos, su JSON y sus códigos.
- `agents_wiki/git-manager/pruebas.md`: `tests/e2e.sh` y lo comprobado contra GitHub real. Se quita de «Sin
  comprobar» lo que ya se ha comprobado (el token contra GitHub).
- `agents_wiki/git-manager/ADR.md`:

  > ## ADR-13 · `pull` trae la rama del issue de origin sin fusionar la base
  >
  > **Contexto:** alguien que no es quien usa el worktree (la persona desde otra máquina, al resolver un
  > conflicto) puede subir commits a la rama del issue. `update` los trae, pero también fusiona la base, y `status`
  > mira el HEAD del worktree.
  > **Decisión:** `pull N` hace solo un avance rápido desde `origin/<rama>`. Sale con 12 si se ha divergido, con 15
  > si el worktree está sucio y con 0 si no hay nada que traer.
  > **Alternativas descartadas:**
  > - *Una opción de `update`*: mezclaba dos operaciones distintas en un subcomando.
  > - *Que quien llama lea `origin/<rama>`*: el worktree seguiría atrás para lo siguiente que se haga en él.

- `agents_wiki/agent-sandbox/implementacion/setup.md` y `contrato.md`: `setup --check`.
- `agents_wiki/agent-sandbox/implementacion/pruebas.md`: los tests de integración nuevos. Se quitan de «no
  cubierto» las opciones que ya cubren.
- `agents_wiki/agent-sandbox/ADR.md`:

  > ## ADR-22 · `setup --check` comprueba sin cambiar nada
  >
  > **Contexto:** un programa que usa agent-sandbox (la Software Factory) quiere saber al arrancar si la máquina
  > está lista. `setup` es interactivo: lanza el login de Claude y construye la plantilla.
  > **Decisión:** `setup --check` hace las mismas comprobaciones sin cambiar nada. Sale con 0 si todo está, y con 1
  > y la lista de lo que falta si no.
  > **Alternativas descartadas:**
  > - *Que quien llama compruebe la máquina por su cuenta*: duplicaba las comprobaciones y se desfasaba con la
  >   plantilla.

- `agents_wiki/github/pruebas.md` y `github-issue.md`/`github-kanban.md`: lo comprobado contra la API real con
  `e2e.sh`. Se quitan las notas de «no comprobado» que ya no valgan.

**Fase 2:**
- `agents_wiki/software-factory/integraciones/github/`:
  - se rehacen `github.md`, `ADR.md` y `pruebas.md`: el adaptador sobre las órdenes, la correspondencia de
    métodos y la clasificación por código de salida;
  - se borra `comportamiento-de-la-api.md`, cuyo contenido es ahora de `agents_wiki/github/`. Lo que siga valiendo
    se mueve allí.
- `agents_wiki/software-factory/managers/issues/{issues,ADR}.md`: la interfaz recortada; `Move` sin `nodeID` ni
  `item`.
- `agents_wiki/software-factory/managers/infra/{infra,ADR}.md`: la clasificación por códigos.
- `agents_wiki/software-factory/factory/bucle/arranque.md`: el token con `whoami`, y el tablero y la etiqueta con
  las órdenes.
- `agents_wiki/software-factory/comun/ADR.md`, un ADR nuevo:

  > ## ADR-08 · La SF no habla con sbx, gh ni la API de GitHub: solo con las órdenes del kit
  >
  > **Contexto:** la SF tenía escritos a medida un cliente de GitHub, el manejo de sbx y el git de las ramas. Las
  > mismas operaciones están en órdenes genéricas del kit (`github-issue.sh`, `github-kanban.sh`,
  > `agent-sandbox.sh`, `git-manager.sh`), probadas y usadas también por los skills.
  > **Decisión:** cada orden tiene en `integraciones/` un adaptador fino, que la lanza con `proc`, lee su `--json`
  > y traduce su código de salida a los errores que clasifica `infra`. Las interfaces Go se recortan a lo que dan
  > las órdenes. Si a una orden le falta algo genérico, se amplía la orden; si solo vale para la SF, se resuelve en
  > la SF.
  > **Alternativas descartadas:**
  > - *Reescribir el Engine en Python*: tiraba el bucle y sus tests.
  > - *Llamar a las órdenes sin interfaces ni dobles*: obligaba a rehacer los tests de `factory`.
  > **Consecuencias:** la SF depende de que las órdenes estén instaladas (las deja el instalador). Los errores se
  > clasifican por código y, en algunos casos, por el texto del mensaje, que es parte del contrato de las órdenes.

- `agents_wiki/index.md`: las descripciones de las páginas que cambian.

**Fase 3:**
- Páginas nuevas `agents_wiki/software-factory/integraciones/gitmanager/gitmanager.md` y
  `.../agentsandbox/agentsandbox.md`: interfaz, correspondencia con la orden y errores.
- `agents_wiki/software-factory/integraciones/git/git.md` y `ADR.md`: el paquete nuevo y su regla.
- `agents_wiki/index.md`: las páginas nuevas.

**Fase 4:**
- Se borran `agents_wiki/software-factory/integraciones/sbx/`, `protocolos/claude/` y `protocolos/agentrunner/`.
  Lo que siga valiendo de `comportamiento-de-sbx.md` se mueve a `agents_wiki/agent-sandbox/comportamiento.md`, si
  no está ya.
- Se rehacen:
  - `managers/sandboxes/{sandboxes,ADR}.md`: sin nombres de sbx, plantilla ni red;
  - `managers/workspace/{workspace,ADR}.md`;
  - `factory/bucle/`: `sesiones.md`, `bucle-y-vuelta.md`, `vuelta-de-respuesta.md`, `terminado-y-red.md`,
    `cierre-y-descarte.md`, `arranque.md`, `fakes.md` y `pruebas.md`;
  - `factory/banco-de-skills/`;
  - `protocolos/brain/{brain,skills-de-la-fabrica}.md`: rutas y esquemas;
  - `protocolos/telemetry/formato-telemetria.md`: los campos que cambian.
- `comun/arquitectura.md` y `comun/assets/capas.py`/`capas.svg`: los paquetes nuevos y los borrados.
- `comun/ADR.md`: ADR-07 (el `Runner` neutro) queda sustituido; se marca como tal y se enlaza al nuevo.
- ADR nuevos en `agents_wiki/software-factory/comun/ADR.md`:

  > ## ADR-09 · Un clon y un worktree por issue en la carpeta de trabajo; git-manager hace todo lo que toca el remoto
  >
  > **Contexto:** la SF trabajaba con un clon con HEAD desacoplado y ramas `issue-N`, con su propio squash, push y
  > merge. git-manager hace lo mismo para los skills `do-git-*`.
  > **Decisión:**
  > - El clon está en `<carpeta_trabajo>/clon` y es la carpeta principal de git-manager.
  > - Cada issue tiene su worktree, `<carpeta_trabajo>/clon-wt-issue_<N>_<slug>`, creado con `start --carpeta`.
  > - El slug es el de la carpeta de planes con `_`.
  > - `start`, `pull`, `update`, `push`, `close` y `remove` hacen todo lo que toca el remoto, la base o hace
  >   merges.
  > - La SF solo lanza git para clonar, hacer fetch, leer y escribir en local en el worktree del issue: commit de
  >   restos, volver a un SHA no publicado y limpiar.
  > **Alternativas descartadas:**
  > - *Worktrees en el sitio por defecto de git-manager*: todo lo de una factoría va en su carpeta.
  > - *Llevar las lecturas y la escritura local a git-manager*: metía en él cosas que solo usa la SF.
  > - *Hacer el merge de la rama de desarrollo dentro de la VM*: mantenía git propio en la SF.

  > ## ADR-10 · Una VM de agent-sandbox por cada agente, sobre el worktree del issue
  >
  > **Contexto:** la SF tenía una sandbox de sbx de larga vida por issue, a la que copiaba los skills con un tar y
  > de la que traía los commits.
  > **Decisión:**
  > - Cada agente es un `agent-sandbox.sh run --git rw` sobre el worktree, con `--no-user-config`, `--skills`
  >   (los del Brain, extraídos al arrancar en `<carpeta_trabajo>/brain/skills`), `--mount` de la carpeta de
  >   entrada de la sesión, `--json-schema` y `--no-ask`.
  > - La SF lee `result.json` y comprueba los ficheros tocados y la ascendencia del commit final.
  > **Alternativas descartadas:**
  > - *Reutilizar una VM entre agentes*: agent-sandbox no lo hace, y crear una VM cuesta poco frente a una sesión.
  > **Consecuencias:** sin red restringida. La protección es que la VM no lleva token ni credenciales.

  > ## ADR-11 · La red de seguridad es `git-manager close --verificar` con `agent-sandbox exec`
  >
  > **Contexto:** la SF verificaba el squash en una sandbox limpia antes de subirlo, con código propio.
  > **Decisión:** `close` hace el squash en un worktree temporal y lanza `agent-sandbox.sh exec --project
  > "$GIT_MANAGER_WORKTREE" ... -- sh .claude/skills/do-software-factory-build/proyecto.sh verificar` antes de
  > subirlo. Si sale con 13, la verificación ha fallado y no se ha subido nada.
  > **Alternativas descartadas:**
  > - *Verificar el worktree del issue antes de `close`*: verificaba el issue, no el squash fusionado con la base.

- ADR nuevo en `agents_wiki/software-factory/factory/bucle/ADR.md`:

  > ## ADR-21 · `fusionar` solo edita ficheros; la SF cierra el merge con git-manager
  >
  > **Contexto:** `git-manager update` deja el merge con conflictos a medias en el worktree. Antes, el agente hacía
  > el commit del merge o lo abortaba.
  > **Decisión:** el agente edita los ficheros y dice en su salida si lo ha resuelto. La SF comprueba los ficheros
  > tocados y lanza `update --continue` (si quedan bloques sale con 10 y no se sube nada) o `update --abort`. Un
  > commit o un `merge --abort` del agente cuentan como historia reescrita.
  > **Alternativas descartadas:**
  > - *Que el agente haga el commit y la SF lo suba con `push`*: dejaba sin usar `--continue`, que es quien
  >   comprueba los bloques.

- `agents_wiki/index.md`: las páginas borradas y las que cambian.

**Fase 5:**
- `agents_wiki/software-factory/protocolos/config/configuracion.md`: sin `red`.
- `agents_wiki/software-factory/protocolos/brain/{brain,proyecto,ADR}.md`: sin plantilla.
- `agents_wiki/software-factory/comun/{entorno,compilar-y-probar}.md`: sin sbx, docker ni KVM propios. Lo que hace
  falta es `agent-sandbox.sh setup`, y cambian las etiquetas de test que quedan.
- `agents_wiki/agent-sandbox/implementacion/instalador.md`: `--con-factory`.
- `agents_wiki/git-manager/ADR.md` (ADR-01, ADR-06) y `agents_wiki/index.md` (línea de git-manager): la SF ya usa
  git-manager.
- ADR nuevos:

  > ## ADR-12 · Sin lista `red` ni bloqueo de GitHub; sin plantilla propia del Brain
  >
  > (en `agents_wiki/software-factory/comun/ADR.md`)
  > **Contexto:** la SF limitaba la red de cada sandbox a la lista `red` y bloqueaba GitHub, y cada Brain traía su
  > `plantilla/Dockerfile`.
  > **Decisión:** se usan la red y la plantilla `agent-sandbox:latest` de agent-sandbox. La protección frente a
  > GitHub es que la VM no lleva token. La SF exige `agent-sandbox.sh setup --check` al arrancar.
  > **Alternativas descartadas:**
  > - *Restringir la red en agent-sandbox*: descartado en el plan de piezas.
  > - *`--template` en agent-sandbox*: la plantilla de agent-sandbox ya trae lo de la del Brain.

  > ## ADR-23 · `--con-factory` instala también agent-sandbox
  >
  > (en `agents_wiki/agent-sandbox/ADR.md`)
  > **Contexto:** la Software Factory lanza sus agentes con `agent-sandbox.sh`.
  > **Decisión:** `--con-factory`, y la SF ya instalada, instalan también agent-sandbox. Como siempre,
  > agent-sandbox no se guarda en `agents.config.json`.
  > **Alternativas descartadas:**
  > - *Que el instalador no cambie y la SF solo avise*: la SF no funciona sin agent-sandbox.

**Fase 6:**
- `agents_wiki/software-factory/factory/main-y-e2e.md` y `factory/ADR.md`:
  - el e2e adaptado, con las ayudas por las órdenes del kit en lugar de `gh`;
  - el ADR-03 (que usaba `gh`) queda sustituido;
  - los tiempos medidos.

## Dudas pendientes

Ninguna sin resolver.

### Discrepancias con los planes anteriores

- [refactorizacion.md](refactorizacion.md), «La SF solo lanza `git` para leer»:
  - ahora puede también clonar, hacer fetch y escribir en local en el worktree del issue (ver «Decisiones»);
  - lo que toca el remoto, la base o hace merges sigue yendo por git-manager.
- [refactorizacion.md](refactorizacion.md), bloque 4: la comprobación de `agent-sandbox.sh setup` pasa a la fase 4
  (bloque 3), porque al borrar `integraciones/sbx` no quedan las comprobaciones de la máquina. El orden de los
  bloques no cambia.
- [refactorizacion.md](refactorizacion.md), «Contexto»: `github.Client` tiene 18 métodos, no 20.
- [refactorizacion.md](refactorizacion.md), «Si a una orden le falta algo»: lo que se amplía es `git-manager pull` y
  `agent-sandbox.sh setup --check`, en la fase 1. No se añade nada para saber si existe una rama: se lee con git.

## Descartado

- *`update N --sin-base`*: se prefirió un subcomando `pull` aparte.
- *Que la SF lea `origin/<rama>` en Go para el conflicto resuelto por la persona*: el worktree seguiría atrás para
  los agentes.
- *`git-manager clone` y `fetch`*: son subcomandos que los skills no usan.
- *`git-manager reset` y `commit`*: lo mismo; la escritura local se queda en la SF.
- *Slug fijo `issue`*: el nombre de la rama no diría nada.
- *Borrar también la rama de GitHub al descartar*: se pierde el trabajo para quien quiera recuperarlo.
- *Borrar los worktrees de todo issue fuera del bucle*, o no limpiar nada: se borran solo los cerrados.
- *Que el agente `fusionar` haga el commit del merge*: ver ADR-21 propuesto.
- *Copiar los skills del Brain en cada sesión*: se extraen una vez al arrancar.
- *Comprobar solo que existen las órdenes, sin `setup --check`*: el primer agente fallaría con 5 y se reintentaría
  a ciegas.
- *Un doble de git-manager en Go*, o el real con fallos inyectables: se usa el real.
- *Borrar el banco de skills*: se adapta.
- *Que las pruebas reales las lance la persona*: las lanza el agente, salvo el banco de skills entero.
- *Un solo paquete `integraciones/kit`*: un paquete por orden.
- *Juntar las fases 3 y 4, o la 5 y la 6*.
- *`list --with-body` en github-issue.sh*: ya descartado en el plan de piezas.

## Fuera de alcance

- Lo que la refactorización deja fuera: el protocolo de preguntas, la telemetría (salvo adaptar de dónde salen sus
  campos), el Brain (salvo sus rutas y `fusionar`), el bucle, las primitivas, GitLab, y en agent-sandbox distinguir
  «sbx no responde» y reutilizar VMs.
- Lanzar entero el banco de skills: queda para la persona.
- Trabajar varios issues a la vez.
- Probar en Windows o con un origin SSH.
