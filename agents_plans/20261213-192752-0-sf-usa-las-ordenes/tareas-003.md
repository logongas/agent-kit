---
description: Fase 3 - los adaptadores nuevos integraciones/gitmanager (sobre git-manager.sh), integraciones/agentsandbox (sobre agent-sandbox.sh) y el git local de integraciones/git (clone, fetch, lecturas y escritura local en un worktree), con sus tests y todavía sin usar en factory.
---

# Fase 3 · Adaptadores de git y agent-sandbox

Al acabar existen los adaptadores Go que usará la fase 4, con sus tests, pero `factory` todavía no los usa. La SF
funciona exactamente igual que al acabar la fase 2.

Antes de empezar, leer [tareas.md](tareas.md) (sobre todo «Contexto · git», «Contexto · Agentes» y «Decisiones») y
[refactorizacion.md](refactorizacion.md). Analizar antes con un subagente `Explore`:
- `software-factory/engine/internal/integraciones/{git,sbx,github}/`, como ejemplo de adaptador;
- `primitivas/proc`;
- la interfaz real de las órdenes: `git-manager.sh <sub> --help` y `agent-sandbox.sh run --help` / `exec --help`;
- `agents_wiki/git-manager/git-manager.md` y `agents_wiki/agent-sandbox/contrato.md`.

Rutas: `E/` es `software-factory/engine/internal/`. Las tres son de la capa 2: solo importan primitivas (`proc`,
`secret`).

- [✅] **`integraciones/gitmanager`**, paquete nuevo.
  - `New(run proc.Runner, cfg Config)`, con `Config{Command (por defecto "git-manager.sh"), Repo (el clon), Base,
    Token secret.Secret, Author (nombre y correo)}`.
  - Cada llamada:
    - `--repo <clon> --base <base> --json`;
    - en `Env`:
      - `GIT_MANAGER_TOKEN`;
      - `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME` y `GIT_COMMITTER_EMAIL`;
      - `GIT_CONFIG_COUNT=0`, para no arrastrar cabeceras heredadas;
    - `Limit` de 10 minutos, salvo en `close`, que es el de la verificación más 10 minutos.
  - Métodos, que leen el `--json` de cada subcomando:
    - `Start(n, slug, carpeta) (Branch{Rama, Worktree, SHA, Creada})`;
    - `Status(n, desde, contiene) (Status{...})`, con todos los campos del JSON;
    - `Pull(n) (Pulled{SHA, Avanzada})`;
    - `Update(n) (Updated{Fusionada, SHA})`;
    - `Continue(n)` y `Abort(n)`;
    - `Push(n) (Pushed{SHA, Subida})`;
    - `Close(n, msg, ficheros map[dest]origen, verificar string, verifyLog io.Writer) (Closed{Squash, Rama,
      RamaRemotaBorrada, BaseLocalActualizada})`;
    - `Remove(n, conservarRemota)`.
  - **Errores por código**, como tipos del paquete:
    - 10: `*ConflictError{Files}`;
    - 11: `ErrBaseOutside`;
    - 12: `ErrOriginMoved`;
    - 13: `ErrVerifyFailed`;
    - 14: `ErrNothingToMerge`;
    - 15: `*DirtyError{Files}`;
    - 16: `*MismatchError{Squash, Files}`;
    - 3: `ErrNotFound`;
    - 4: `ErrUnavailable` (red o autenticación);
    - 1 con líneas `remote:` en stderr: `*PushRefusedError{Lines}`;
    - otro 1: un error con la última línea de stderr;
    - 5, o la orden que no se encuentra: `ErrUnavailable`, con lo que falta;
    - 2: un error de uso, que es un fallo del Engine.
  - En `Close`, stderr (la salida de la verificación) va a `verifyLog` y, además, se guardan sus últimas líneas
    para el mensaje de error.
  - Ningún mensaje lleva el token.
  - **Tests con el `git-manager.sh` real** del kit, sobre un origin desnudo en `t.TempDir()`, como `env_test.go`:
    - un helper en `E/fakes` (`fakes.GitManagerPath(t)`) da la ruta de `../git-manager/git-manager.sh` desde la
      raíz del módulo, y salta el test si no existe o si falta bash 4 o git 2.38;
    - casos: `Start` nuevo y repetido, `Status` con `--desde`/`--contiene`, `Pull`, `Update` limpio y con conflicto
      (`ConflictError`), `Continue`, `Abort`, `Push`, `Close` bien, con `--fichero`, con verificación que falla
      (`ErrVerifyFailed` y la salida en `verifyLog`) y con origin movido (`ErrOriginMoved`), y `Remove` con
      `conservarRemota`.
  - Hecho cuando pasa `go test ./engine/internal/integraciones/gitmanager/...`.
- [✅] **`integraciones/agentsandbox`**, paquete nuevo.
  - `New(run proc.Runner, cfg Config)`, con `Config{Command (por defecto "agent-sandbox.sh")}`.
  - **`Run(ctx, RunSpec) (RunResult, error)`.**
    - `RunSpec{Project, Output, Log io.Writer, Prompt, Model, Timeout, Skills []string, Mounts []string,
      JSONSchema string (ruta), Env []string}`.
    - Lanza `run --output <Output> --project <Project> --prompt <Prompt> --model <Model> --timeout <s> --git rw
      --no-user-config --skills ... --mount ... --json-schema <f> --no-ask`.
    - stdout y stderr van a `Log`.
    - `Limit` es `Timeout` más 5 minutos y `Grace`, 60 s, para que agent-sandbox pare la VM al recibir SIGTERM.
    - Lee `<Output>/result.json`.
  - **`RunResult`** lleva:
    - `Status`, `ExitCode` y `StructuredOutput json.RawMessage` (puede ser `null`);
    - `ResultSubtype`, `IsError`, `FinalMessage`;
    - `GitCommit`, `GitCommitEnd` y `Commits []Commit{SHA, Subject}`, del más antiguo al más nuevo;
    - los campos de telemetría: `DurationMs`, `AgentDurationMs`, `DurationAPIMs`, `Turns`, `CostUSD`, `Tokens`,
      `Models`, `PermissionDenials`, `AgentSubagents` y `SessionID`.
  - **Códigos**:
    - 0, 1 y 3: devuelve el resultado sin error (`Status` dice `completed`, `failed` o `timeout`);
    - 4: el error de `ctx` si está cancelado; si no, `ErrUnavailable`;
    - 5 y 6: `ErrUnavailable`;
    - 7: `ErrQuota`;
    - 2: un error de uso.

    Si falta `result.json` cuando tendría que estar, `ErrUnavailable`.
  - **`VerifyCommand(output, timeout, cmd []string) string`**: la orden de shell, con cada argumento citado, para
    `git-manager close --verificar`:

    ```
    agent-sandbox.sh exec --output '<output>' --project "$GIT_MANAGER_WORKTREE" --timeout <s> -- <cmd>
    ```

  - **`ReadExecResult(output) (ExecResult, error)`**: lee el `result.json` de un `exec` (`Status`, `ExitCode`,
    `CommandExitCode`, `DurationMs`), para la telemetría de la red de seguridad.
  - **`CheckSetup(ctx) error`**: lanza `setup --check`. Si sale con 1, devuelve un error con su stderr.
  - Tests con un `proc.Runner` falso, que comprueba el argv y escribe en `--output` un `result.json` preparado:
    cada código, `structured_output` nulo, `commits` y la cita de `VerifyCommand` con rutas con espacios y
    comillas.
  - Hecho cuando pasa `go test ./engine/internal/integraciones/agentsandbox/...`.
- [✅] **El git local de `integraciones/git`.**
  - Se añade un tipo nuevo (`git.Local`, o el nombre que encaje con el paquete) que trabaja sobre cualquier
    carpeta (el clon o un worktree), con el entorno de `repo.go`: token por `GIT_CONFIG_*`, `LC_ALL=C` y la
    identidad.
  - Métodos:
    - `Clone(url, dir, branch)` y `Fetch()`;
    - las lecturas que usa hoy `workspace`: `RevParse`, `IsAncestor`, `HasCommit`, `Log`, `DiffStat`,
      `ChangedFiles`, `HasFile`, `Dirs`, `RemoteSHA`, `ConflictMarkers`;
    - `HeadBranch()`: la rama en la que está el worktree, o vacío si está desacoplado;
    - `RemoteIssueBranch(n)`: la rama `refs/remotes/origin/issue_<N>_*`, o vacío; si hay varias, un error;
    - `WorkingChanges()`: los ficheros cambiados sin commitear, incluidos los no seguidos;
    - `CommitAll(msg, allowEmpty)`, para los restos;
    - `ResetTo(sha)`: comprueba antes que `origin/<rama>` es ancestro de `sha`; si no, da un error y no toca nada.
      Luego `reset --hard sha`;
    - `Clean()`: `checkout -- .` y `clean -fd`, sin `-x`.
  - Lo que ya hace `git.Repo` no se toca todavía: se borra en la fase 4.
  - Tests con git real en `t.TempDir()`, sobre todo `ResetTo` (no baja de lo publicado) y `RemoteIssueBranch`
    (0, 1 y varias). El shim de `main_test.go`, que falla si algo fuerza, sigue valiendo.
  - Hecho cuando pasa `go test ./engine/internal/integraciones/git/...`.
- [✅] **Capas.**
  - `integraciones/gitmanager` e `integraciones/agentsandbox`, capa 2, en `layers` de
    `E/arquitectura/arquitectura_test.go`.
  - Las reglas depguard de `.golangci.yml` que nombran paquetes de integraciones, si hace falta.

  Hecho cuando pasa `go test ./engine/internal/arquitectura`.
- [✅] **Comprobar que todo funciona.** Desde `software-factory/`, con `source ~/.profile`:

  ```
  go build ./... && go vet ./... && go test ./... && golangci-lint run
  for tag in integration skills e2e; do go vet -tags $tag ./... && golangci-lint run --build-tags $tag; done
  ```

  Todo en verde.

  Además, una prueba real del adaptador de agent-sandbox: un test con la etiqueta `integration` y
  `SF_IT_AGENTSANDBOX=1`, en `integraciones/agentsandbox`, que lanza `Run` con Haiku sobre un worktree temporal con
  un skill de prueba y un esquema pequeño, y comprueba `StructuredOutput` y `Commits`. Se lanza una vez:

  ```
  SF_IT_AGENTSANDBOX=1 go test -tags integration -run Integration ./engine/internal/integraciones/agentsandbox/...
  ```

  Tiene que pasar.
- [✅] **Actualizar la wiki**, con lo que dice la fase 3 en «Documentación» de [tareas.md](tareas.md):
  - páginas nuevas de `gitmanager` y `agentsandbox`, en `agents_wiki/software-factory/integraciones/`;
  - `integraciones/git/`;
  - `comun/compilar-y-probar.md`: la etiqueta y la variable nuevas;
  - `agents_wiki/index.md`.

  Se carga antes el skill `k-wiki`.
