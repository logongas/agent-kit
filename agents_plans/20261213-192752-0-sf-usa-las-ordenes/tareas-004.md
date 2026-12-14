---
description: Fase 4 - la SF trabaja con un worktree por issue (ramas issue_N_slug) y git-manager, lanza cada agente con agent-sandbox run --git rw, cierra con close --verificar y agent-sandbox exec, los skills del Brain leen la ruta montada, el banco de skills se adapta, y se borran sbx, el git que escribe, claude, agentrunner, el tar al home y la plantilla del Engine; el arranque usa setup --check.
---

# Fase 4 · Worktrees y agent-sandbox

Al acabar, la SF:
- no lanza `sbx` ni `docker`;
- todo lo que toca el remoto, la base o hace merges va por `git-manager.sh`;
- cada agente es una VM de `agent-sandbox.sh`.

De cara a la persona funciona igual, salvo los nombres de las ramas (`issue_N_slug`). La entrada `red` de la config
y la carpeta `plantilla/` del Brain siguen existiendo, pero ya no se usan: se quitan en la fase 5.

Antes de empezar, leer [tareas.md](tareas.md) entero (sobre todo «Contexto · git», «Contexto · Agentes» y
«Decisiones») y [refactorizacion.md](refactorizacion.md). Antes de cada tarea, analizar con un subagente `Explore`
el código que toca. La wiki de hoy cuenta el flujo que se cambia:
- `agents_wiki/software-factory/factory/bucle/`: `sesiones.md`, `bucle-y-vuelta.md`, `vuelta-de-respuesta.md`,
  `terminado-y-red.md`, `cierre-y-descarte.md`, `fakes.md`;
- `managers/workspace/` y `managers/sandboxes/`.

Rutas: `E/` es `software-factory/engine/internal/`. Todo desde `software-factory/` con `source ~/.profile`.

**Orden y compilación:**
- Las tareas 1 a 4 cambian los managers y el Brain, y `factory` deja de compilar hasta las tareas 5 a 9. Por eso,
  hasta la tarea 9, cada tarea se da por hecha cuando compilan **y pasan los tests de sus propios paquetes**.
- Desde la tarea 10, todo el módulo.
- No se borra nada que siga usando otro paquete hasta la tarea 11.

**Nombres:**
- La rama de un issue es `issue_<N>_<slug>`, con `slug = strings.ReplaceAll(brain.Slug(título), "-", "_")`, y se
  fija al crearla.
- Para encontrarla después se usa el número:
  - con worktree, lo que da `gitmanager.Status`/`Start`;
  - sin worktree, `git.Local.RemoteIssueBranch(n)`.
- El worktree es `<carpeta_trabajo>/clon-wt-issue_<N>_<slug>`.

- [✅] **1. `managers/workspace` sobre `gitmanager` y `git.Local`.**
  - Se rehace el `Manager`:
    - `Prepare`: clona `<carpeta_trabajo>/clon` en la rama de desarrollo si no existe, comprueba `origin` y hace
      `Fetch`. Si está roto, lo vacía y lo vuelve a clonar una vez, como hoy con `FixCause`.
    - `Start(n, título) (Branch)`.
    - `Branch(n)`: la rama del issue (worktree o remota) o vacío.
    - `Pull`, `Update`, `Continue`, `Abort`, `Push`, `Close`, `Remove`, que pasan a `gitmanager` con
      `--carpeta <carpeta_trabajo>`.
    - Las lecturas de `git.Local`: sobre el clon, sobre `origin/<rama>` o sobre el worktree.
    - `Worktree(n)`: el `git.Local` del worktree, para la escritura local.
  - Los errores de `gitmanager` se reexportan en `types.go` para `factory`.
  - `managers/infra/errors.go`:
    - clasifica `gitmanager.ErrUnavailable` como infraestructura;
    - `*gitmanager.PushRefusedError` y el resto, como fallo del issue.
  - Se borran:
    - `IssueBranch(n)`, `CleanClone`, `SwitchDev`, `FetchSandbox`, `EnsureIssueBranch`, `DeleteIssueBranch`;
    - `Squash`, `UndoSquash`, `DevConflicts`, `MergeOnHost`, `DevStillInside`, `Raced`, `JoinCleanup`;
    - `PushIssue`, `PushBranch`, `CheckConflict`/`leftBlocks`.
  - `SessionCommits` y `CheckMerge` se quedan como lecturas, si `factory` las sigue necesitando (ver tareas 5 y 6).
  - Tests del manager con el `git-manager.sh` real (`fakes.GitManagerPath`) sobre un origin desnudo.
  - Hecho cuando pasa `go test ./engine/internal/managers/workspace/...`.
- [✅] **2. `managers/sandboxes` sobre `agentsandbox`.**
  - El manager queda con:
    - `ExtractSkills(brain, dir)`: borra `dir` y escribe en él los skills del Brain (y `agents/`, si lo tiene),
      con los `.sh` ejecutables, desde el `fs.FS` del Brain;
    - `Run(ctx, RunSpec) (RunResult, error)`, con reintentos de infraestructura;
    - `VerifyCommand`, `ReadExecResult` y `CheckSetup`.
  - La interfaz que usa `factory` (`Agents`, o el nombre que encaje) la reexporta `types.go`, para que la
    implemente el doble.
  - Se borran:
    - nombres (`names.go`), `Prepare`, `PrepareBox`, `RemoveBox`, `ResetBox`, `BoxErr`;
    - el daemon (`HoldDaemon`/`Release`/`RestartIfNeeded`) e `infra.Daemon` en `retrier.go`;
    - plantilla (`template.go`), `RemoveTemplateTars`, limpieza de sandboxes (`cleanup.go`) y `CheckMachine` con KVM.
  - En `managers/infra/errors.go`, `agentsandbox.ErrUnavailable` es infraestructura y `agentsandbox.ErrQuota` es
    `ErrQuota`.
  - Tests con un `agentsandbox` falso (un `proc.Runner` que escribe `result.json`).
  - Hecho cuando pasa `go test ./engine/internal/managers/...`.
- [✅] **3. `protocolos/brain` y `protocolos/telemetry`.**
  - En `brain`:
    - se quitan `WriteHomeTar` (`hometar.go`) y `Template()` (`template.go`) de la interfaz y de la implementación;
    - `Load` deja de exigir `plantilla/Dockerfile` (`load.go:99-101`);
    - se añade lo que necesita `ExtractSkills`, por ejemplo `Skills() fs.FS`.
  - En `telemetry`, `SessionLine` y `SafetyNetLine` se construyen con los campos de `RunResult` y `ExecResult`
    (tabla de «Contexto · Agentes» de [tareas.md](tareas.md)), con un tipo propio de `telemetry` si las capas no
    dejan importar la integración. `modelos` pasa a tener la forma de `models`.
  - Se ajustan los tests de los dos paquetes y `protocolos/telemetry/formato-telemetria` (testdata) si lo hay.
  - Hecho cuando pasa `go test ./engine/internal/protocolos/...`.
- [✅] **4. Los skills del Brain** (`software-factory/brain/java-angular/skills/`).
  - Donde dicen `~/factory/entrada.json`, pasan a decir que la entrada es el fichero que llega como argumento
    (`$ARGUMENTS`).
  - Donde dicen `~/factory/esquemas/<kind>.v1.json`, pasa a ser `esquemas/<kind>.v1.json` en la carpeta de la
    entrada.
  - Ficheros:
    - el `argument-hint`, el encabezado y la referencia al esquema de cada `do-factory-*/SKILL.md`;
    - `do-factory-comun/contrato.md` (11, 20, 43, 141-154);
    - `do-factory-comun/formatos.md` (11, 257, 321).
  - `do-factory-fusionar/SKILL.md`:
    - el merge ya está a medias en el worktree, con los ficheros en conflicto;
    - el agente solo edita ficheros: no hace `git add`, ni `commit`, ni `merge --abort`;
    - dice en su salida si lo ha resuelto. Se ajusta su esquema en `E/protocolos/agent/schemas/fusionar.v1.json`
      si hace falta un campo `resuelto`; si ya lo hay, se usa.
  - Se mantiene que nadie toca `.claude/skills/do-software-factory-build/`.
  - Hecho cuando `grep -rn "~/factory" software-factory/brain/` no da nada y pasan los tests de `protocolos/brain`
    y `protocolos/agent`.
- [✅] **5. La sesión de un agente** (`factory/session.go`).
  - **Antes de lanzar**, `workspace.Pull(n)`. Si sale con 12 (la persona y la SF han divergido), es un fallo del
    issue, como hoy con un push rechazado.
  - **Entrada** (`sessionBase`, `copyInput`): carpeta `issues/<N>/sesiones/<base>/` con:
    - `entrada/entrada.json` y `entrada/esquemas/<kind>.v1.json` (los cinco, el de `decidir-fase` con las fases);
    - `salida/` sin crear: es el `--output`;
    - `agent-sandbox.log` con stdout y stderr.

    Se borran `homeDirs`, `inputPath` y el tar.
  - **Lanzar**: `Agents.Run` con:
    - `Project`: el worktree;
    - `Prompt`: `/<skill> <ruta absoluta de entrada.json>`;
    - `Model` y `Timeout`: los del Brain;
    - `Skills`: `<carpeta_trabajo>/brain/skills`;
    - `Mounts`: la carpeta `entrada/`;
    - `JSONSchema`: el esquema del tipo;
    - `Env`: la identidad `git_autor`.
  - **Resultado** (`readOutput`, `sessionResult`):
    - `structured_output` se valida con `agent.Decode`;
    - `null` o inválido es «sin esquema»;
    - `Status` `timeout` es timeout;
    - `failed` es el `result_subtype`;
    - sin `result.json` es «sin JSON».

    La telemetría, con `RunResult`.
  - **`land`**, sin `FetchSandbox`:
    - `HeadBranch()` del worktree tiene que ser la rama del issue y `IsAncestor(before, GitCommitEnd)`. Si no,
      historia reescrita.
    - Los commits salen de `RunResult.Commits`, comprobados contra `Log(before..GitCommitEnd)`.
    - `ChangedFiles(before, GitCommitEnd)` pasa por `forbidden`/`mayChange` como hoy.
  - **Descartar** (`discardCommits`): `Worktree(n).ResetTo(before)` y `Clean()`. Si no, `workspace.Push(n)`; si da
    `ErrOriginMoved`, se descarta igual que hoy con el push rechazado.
  - **Restos** (`commitLeftovers`, `turn.go:393-405`): `Worktree(n).CommitAll(...)`, con los mismos mensajes.
  - Tras `decidir-fase` y `respuestas-*`, `Clean()` en lugar de `ResetBox`.
  - Hecho cuando compila `factory` (puede que aún no pasen sus tests).
- [✅] **6. La vuelta de trabajo y `fusionar`** (`turn.go`, `devbranch.go`).
  - `ensureIssueBranch`: `workspace.Start(n, título)`. `findFolder` lee la carpeta de planes de `origin/<rama>`.
  - **`bringDevBranch`**: `workspace.Update(n)`.
    - Sale bien: sigue.
    - `*ConflictError`: va al flujo de `fusionar`.
  - **Flujo de `fusionar`** (sustituye a `mergeInBox`, `StartMerge`, `cancelMerge`):
    1. `devSHA` es `origin/<base>`.
    2. Lanza el agente `fusionar` (tarea 5) sobre el worktree con el merge a medias.
    3. Comprueba:
       - que el agente no ha hecho commits (`GitCommitEnd == before`);
       - que sigue habiendo un merge en curso (`Status`);
       - que los ficheros tocados (`WorkingChanges`), menos los que vienen de `devSHA`, pasan `forbidden`.
    4. Si el agente dice resuelto y las comprobaciones pasan, `Continue(n)`.
       - Bien: `pushed` es el SHA nuevo.
       - `*ConflictError` (quedan bloques): `Abort(n)` y ronda de conflictos con los ficheros.
    5. Si no, `Abort(n)` y ronda de conflictos (`askConflict`, como hoy, con `notas.md` si el agente lo dejó).
    6. `MergeReport` se publica como hoy.
  - `prepareBox` y `openRound` dejan de crear y borrar sandboxes.
  - Hecho cuando compila `factory`.
- [✅] **7. La vuelta de respuesta** (`respond.go`, `conflict.go`).
  - `issueExists` es `workspace.Branch(n) != ""`, después de `Fetch`.
  - Antes de leer la ronda, si hay worktree, `Pull(n)`. `issueHead` es el HEAD del worktree, o de `origin/<rama>`
    si no lo hay.
  - **Conflicto resuelto por la persona**: `workspace.Status(n, ronda.SHA, ronda.DevSHA)`.
    - `desciende_de` falso: `Rewritten`.
    - `contiene` falso: `MissingDev`.
    - `bloques` no vacío: los bloques que quedan.
    - El resto (`ConflictCollected`, `ConflictMissing`, columnas) no cambia.
  - `pushedClose` y `resumeCut`: se simplifican, porque `close` se puede repetir (tarea 8). Se conserva el caso
    «cortado tras el comentario Cerrado», que solo necesita el estado del issue.
  - Hecho cuando compila `factory`.
- [✅] **8. El cierre y el descarte** (`finish.go`).
  - `closeAttempt`:
    1. `workspace.Update(n)`. Con `*ConflictError`, `Abort(n)` y `conflictAtClose` (ronda para la persona, como
       hoy).
    2. `workspace.Close(n, "feat(#N): <título>", {<carpeta>/telemetria.jsonl: issues/<N>/telemetria.jsonl},
       verificar, verifyLog)`:
       - `verificar` es `Agents.VerifyCommand(issues/<N>/verificar-<marca>/, verificar_timeout_s, ["sh",
         ".claude/skills/do-software-factory-build/proyecto.sh", "verificar"])`;
       - `verifyLog` es `issues/<N>/verificar.log`.
    3. Respuesta según cómo acabe:
       - `ErrOriginMoved`: se repite desde 1, hasta 3 intentos en total (`closeAttempts`). Al tercero, el
         `infra.Failure` de hoy.
       - `ErrVerifyFailed`: `closeNetFailed` sin `UndoSquash` (no se ha subido nada).
       - `ErrNothingToMerge`: `closeEmpty`.
       - `*MismatchError`: la ronda `fallos` con `Mismatch`, como `checkClose` hoy.
       - `ErrBaseOutside`: no debería pasar tras `update`; es un fallo del issue.
    4. La telemetría de la red, con `ReadExecResult` de la carpeta de `exec`.
    5. `finishClose` usa `Closed.RamaRemotaBorrada` para `BranchKept`.
  - `discard`: `workspace.Remove(n, conservarRemota=true)`, y después lo de hoy.
  - Se borran `safetyNet`, `runNet`, `squashIssue`, `checkClose`, `devForClose` y `mergeDiff`.
  - Hecho cuando compila `factory`.
- [✅] **9. Arranque y limpieza** (`startup.go`, `cleanup.go`, `turn.go`, `loop.go`).
  - **`checkFatal`**: `LookPath` de `git`, `gh`, `github-issue.sh`, `github-kanban.sh`, `git-manager.sh` y
    `agent-sandbox.sh`, con «X no está instalado: lanza agent-kit-install.sh».
  - **`checkReady`**: `Agents.CheckSetup` en lugar de `sbxNotReady`. Si falla, es un problema más de la lista y
    se espera.
  - **Al arrancar**, `ExtractSkills` en `<carpeta_trabajo>/brain/skills`.
  - **Se quitan**:
    - `RemoveTemplateTars`, `ensureTemplate` (en `Start` y en `turn.go:85`) y `HoldDaemon`/`Release`;
    - el aviso del secreto `github` (ahora lo rechaza agent-sandbox);
    - `RemoveAll` tras `FixCause`.
  - **Limpieza** (`cleanAtStart`, `RemoveOutOfLoop`): los worktrees (`git worktree list` del clon, ramas
    `issue_<N>_*`) de issues **cerrados** se borran con `Remove(n, true)`; los de issues abiertos se quedan.
  - **`abandon`**: si el worktree tiene un merge en curso, `Abort(n)`; si tiene cambios sin commitear, `Clean()`.
    Cancelar el contexto para agent-sandbox (SIGTERM, que para la VM).
  - **`main.go`**: `newManagers` con `gitmanager`, `agentsandbox` y `git.Local`. Desaparecen `sbx.New`,
    `cfg.Network` y `claude.Runner{}`.
  - Hecho cuando compila `go build ./...`.
- [✅] **10. Los dobles y los tests de `factory`.**
  - **`fakes.Sandboxes` se rehace como doble de `Agents`.**
    - `AgentFunc(ctx, spec RunSpec) (RunResult)`: trabaja directamente sobre `spec.Project` (el worktree real)
      con git real. Lee la entrada de `spec.Mounts` y escribe `result.json` en `spec.Output`.
    - Ayudas para las respuestas habituales (`fakes.ClaudeOutput` pasa a dar un `RunResult` con
      `StructuredOutput`, `Commits` y `GitCommitEnd` calculados del worktree).
    - `VerifyCommand` devuelve una orden de shell local que hace lo que diga el test (pasar, fallar, la salida) y
      escribe en la carpeta de salida un `result.json` de `exec`. Así la lanza el `git-manager.sh` real en su
      worktree temporal.
    - `CheckSetup` con fallos inyectables.
    - `Errs` y `Calls`, como ahora.
  - **`env_test.go`**: monta el origin desnudo, el clon con `workspace.Prepare` y los managers con el
    `git-manager.sh` real y el doble de `Agents`.
  - **Se adaptan todos los tests de `factory`**:
    - los nombres de rama (`issue-N` → `issue_N_<slug>`);
    - las cajas de sbx pasan al worktree;
    - `StartMerge` y los helpers de red (`netDoing`, `withNet`, `passingNet`...).

    Lo que se probaba con fallos inyectados en git (push rechazado) se provoca con git real: un commit en el
    origin desnudo entre dos pasos, o el hook `pre-receive` de `refusePushes`.
  - Se borran los tests de lo que ya no existe (`template_test.go` y los de daemon y cajas).
  - Hecho cuando pasa `go test ./engine/internal/factory/...`.
- [✅] **11. Borrar lo que sobra.**
  - Paquetes enteros: `E/integraciones/sbx`, `E/protocolos/claude` y `E/protocolos/agentrunner`.
  - En `E/integraciones/git`: `git.Repo` y todo lo que escribe (`merge.go`, `remote.go`, push, squash...). Lo
    que sigue usando `git.Local` se queda.
  - Los tests de integración de sbx y de sandboxes (`integration_test.go`, `prepare_integration_test.go`,
    `repos_integration_test.go`, `template_integration_test.go`).
  - En `E/arquitectura/arquitectura_test.go`, se quitan de `layers` los paquetes borrados.
  - En `.golangci.yml`, la exclusión de `interfacebloat`: se quitan `sbx.go` y `git.go` si ya no existen, y se
    añade lo nuevo si pasa de 10 métodos.
  - `go mod tidy` (puede salir `golang.org/x/sys`).
  - Hecho cuando `grep -rn '"sbx"\|sbx\.\|docker' software-factory/engine --include=*.go` solo da comentarios
    justificados y `go build ./...` pasa.
- [✅] **12. El banco de skills** (`E/factory/skills_test.go`, etiqueta `skills`, casos en `testdata/skills/`).
  - Se adapta al adaptador real `agentsandbox`:
    - cada caso prepara un clon de `SF_SKILLS_REPO` con un worktree, extrae los skills del Brain y lanza la sesión
      real;
    - la variable que lo activa pasa de `SF_IT_SBX` a `SF_SKILLS=1`.
  - El prefijo `sfit-skills-` de las sandboxes desaparece.
  - Hecho cuando compila con `go vet -tags skills ./...` y un caso corto, el más barato de `testdata/skills/`, pasa
    de verdad:

    ```
    SF_SKILLS=1 go test -tags skills -timeout 1h -run 'Skills/<caso>' ./engine/internal/factory/...
    ```

- [✅] **13. Comprobar que todo funciona.** Desde `software-factory/`, con `source ~/.profile`:

  ```
  go build ./... && go vet ./... && go test ./... && golangci-lint run
  for tag in integration skills e2e; do go vet -tags $tag ./... && golangci-lint run --build-tags $tag; done
  go test ./engine/internal/arquitectura
  ```

  - Todo en verde.
  - `grep -rn "issue-" software-factory/engine --include=*.go`: no quedan ramas con el formato viejo.
  - El e2e del Engine (`cmd/software-factory/e2e_test.go`) compila con la etiqueta `e2e`. Busca la rama
    `issue_N_*` en lugar de `issue-N`; se lanza en la fase 6.
  - Además, una vuelta real corta:
    - el binario con `--config <copia de ~/factorias/prueba-bucle-ralph.json con carpeta_trabajo en un mktemp -d>
      --run-once -i <N>`, sobre un issue `[e2e:fase4]` creado en Pendiente con `github-issue.sh` y
      `github-kanban.sh`;
    - en `logs/`: crea el worktree, lanza `decidir-fase` y `fase` con agent-sandbox, y sube los commits a
      `issue_N_*`;
    - después se cierra el issue como `not_planned`, se borra su rama con `git-manager.sh remove N` y se borra la
      carpeta temporal.
- [✅] **14. Actualizar la wiki**, con lo que dice la fase 4 en «Documentación» de [tareas.md](tareas.md):
  - borrar las páginas de `integraciones/sbx`, `protocolos/claude` y `protocolos/agentrunner`;
  - rehacer las de `managers/sandboxes`, `managers/workspace`, `factory/bucle/`, `factory/banco-de-skills/`,
    `protocolos/brain` y `protocolos/telemetry`;
  - `comun/arquitectura.md` y el diagrama de capas (`comun/assets/capas.py`, regenerando `capas.svg`);
  - los ADR-09, ADR-10 y ADR-11 de `comun/ADR.md`, y el ADR-21 de `factory/bucle/ADR.md`;
  - `agents_wiki/index.md`.

  Se carga antes el skill `k-wiki`.
