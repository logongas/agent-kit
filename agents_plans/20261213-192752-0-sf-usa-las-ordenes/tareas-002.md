---
description: Fase 2 - integraciones/github se rehace como adaptador fino de github-issue.sh y github-kanban.sh con una interfaz recortada, BranchExists pasa a git, fakes.GitHub y managers/issues se adaptan, el arranque comprueba las órdenes y salen go-github y githubv4.
---

# Fase 2 · GitHub

Al acabar, la SF habla con GitHub solo a través de `github-issue.sh` y `github-kanban.sh`, y se comporta igual de
cara a la persona. Desaparecen go-github, githubv4, el transporte y el control de rate limit propios.

Antes de empezar, leer [tareas.md](tareas.md) (sobre todo «Contexto · GitHub» y «Decisiones») y
[refactorizacion.md](refactorizacion.md). Analizar antes con un subagente `Explore` el código que se toca:
- `software-factory/engine/internal/integraciones/github/`;
- `managers/issues/`, `managers/infra/` y `fakes/github.go`;
- los usos en `factory/`.

También la ayuda real de las órdenes: `github-issue.sh <sub> --help` y `github-kanban.sh <sub> --help`.

Rutas: `E/` es `software-factory/engine/internal/`. Todo se compila y prueba desde `software-factory/` con
`source ~/.profile` antes.

**Se conservan los tipos de error** de `integraciones/github` (`RateLimitError`, `PermanentError`,
`BoardGoneError`, `ErrUnavailable`, `ErrUnauthorized`, `ErrAmbiguousBoard`). El adaptador traduce a ellos el código
de salida, así que `managers/infra` casi no cambia y los tests que inyectan esos errores siguen valiendo.

- [✅] **La interfaz recortada.** En `E/integraciones/github/github.go`, `Client` queda con:
  - `Account`, `OpenIssues`, `Issue`, `Comments`, `Permission`;
  - `EnsureLabel`, `AddLabel`, `RemoveLabel`, `RemoveLabelEverywhere`;
  - `Comment`, `Close`;
  - `EnsureBoard(ctx, title, view, []Column) (Board, error)`, `Cards(ctx, Board)`;
  - `Move(ctx, Board, n int, column string) (itemID string, error)`, que sustituye a `AddCard` y `SetColumn`
    (`github-kanban.sh move` añade la tarjeta si falta);
  - `Editors`, `SetIssueStatus`.

  `BranchExists` sale de la interfaz (tarea siguiente).
  - `Board` queda como `{Number int, Columns map[nombre]id}`.
  - `Issue` mantiene sus campos. En `OpenIssues`, `Body` llega vacío, porque `list` no lo trae.
  - `Repo` se queda.

  Hecho cuando la interfaz está escrita y documentada en su `doc.go`.
- [✅] **`BranchExists` pasa a git.** En `managers/issues` desaparecen `BranchExists` e `IssueBranchExists`
  (`read.go:40-57`). Sus usos pasan a `workspace.Manager.RemoteSHA(rama)` (`ls-remote`, ya existe), con
  `!= ""` como «existe»:
  - `factory/clone.go:18`;
  - `turn.go:287` (el callback de `EnsureIssueBranch`);
  - `respond.go:300`.

  Se mantiene que un error de red no se confunde con «no existe»: si `RemoteSHA` falla, se devuelve el error.
  Hecho cuando compila y los tests de esos flujos pasan con el origin desnudo de `env_test.go`.
- [✅] **El adaptador**, en `E/integraciones/github/` (se borra lo de go-github y githubv4).
  - `New(run proc.Runner, token secret.Secret, repo Repo, cmds Commands)`, con
    `Commands{Issue, Kanban string}`. Por defecto son `github-issue.sh` y `github-kanban.sh`, buscados en el
    `PATH`.
  - Cada llamada:
    - `proc.Cmd{Name, Args: [..., "--repo", repo, "--json"], Env: ["GH_TOKEN="+token.Reveal(), "GITHUB_TOKEN=",
      "GH_REPO="], Limit: 5*time.Minute, Grace: 10*time.Second}`;
    - en las órdenes de kanban, `--owner <dueño del repo>` y `--project <Board.Number>`;
    - el cuerpo de los comentarios, por `Stdin` con `--body-file -`.
  - Correspondencia de métodos: la tabla de «Contexto · GitHub» de [tareas.md](tareas.md).
    - `RemoveLabel` con salida 3 devuelve `nil`.
    - `RemoveLabelEverywhere` es `list --state all --label L --limit 0` y un `edit --remove-label` por issue.
    - `EnsureLabel` es `label create --force`.
  - **Errores**, en una función `classify(exit, stderr, kanban bool)` con sus tests:
    - Salida 6: `*RateLimitError`. `Reset` sale de `reset=<epoch>`; con `retry-after=N`, es ahora más N.
    - Salida 3: `*BoardGoneError` en kanban si el mensaje empieza por `project not found`, `field not found` o
      `column not found`. En los demás casos, `*PermanentError{404}`.
    - Salida 4:
      - `ErrUnavailable` con `ErrUnauthorized` si el mensaje dice `(HTTP 401)`, `Bad credentials` o que no hay
        token;
      - si no, `*PermanentError{403}`.
    - Salida 2 en `ensure` con `several projects are called`: `ErrAmbiguousBoard`.
    - Otra salida 2: `*PermanentError` (un error de uso es un fallo del Engine, no algo que se arregle
      reintentando).
    - Salida 1:
      - `*PermanentError{nnn}` si lleva `(HTTP nnn)` con un 4xx que no es 429;
      - si no (5xx, 429 o sin HTTP), `ErrUnavailable`.
    - Salida 5, o una orden que no se encuentra: `ErrUnavailable`, con un mensaje que dice qué falta.
    - Límite de tiempo (`LimitHit`): `ErrUnavailable`.
    - `ctx` cancelado: se devuelve tal cual, sin `ErrUnavailable`.
    - El mensaje del error lleva la última línea de stderr, nunca el token. Para eso, `proc.ExitError` ya no incluye
      el env.
  - Tests del adaptador con un `proc.Runner` falso, que comprueba el argv y el env y devuelve stdout, stderr y el
    código preparados: cada método y cada regla de error. Ningún test lanza las órdenes ni `gh`.
  - Hecho cuando pasa `go test ./engine/internal/integraciones/github/...`.
- [✅] **`managers/issues` sobre la interfaz nueva.**
  - `Move(ctx, n, column)` pierde `nodeID` e `item` y usa `Client.Move`; después, `SetIssueStatus` como ahora.
  - `SyncBoard` usa `Move`.
  - `boardOp` sigue repitiendo una vez tras `*BoardGoneError`.
  - `EnsureBoard` guarda el `Board` nuevo.
  - En `factory`, los usos de `Move` (`turn.go:176` y otros) y de `Issue.NodeID` para el tablero se adaptan.
  - **El cuerpo del issue**: tras elegir un issue de `OpenIssues` (`turn.go`, `startTurn` o donde se fija
    `t.issue`), se lee con `issues.Issue(n)` para tener `Body`. Se comprueba que todo lo que lee `t.issue.Body`
    (`session.go:159`, `devbranch.go:166`) lo tiene.
  - Hecho cuando pasa `go test ./engine/internal/managers/issues/...`.
- [✅] **`fakes.GitHub` sobre la interfaz nueva** (`E/fakes/github.go`).
  - Se quita `BranchExists`. `AddCard` y `SetColumn` se cambian por `Move`, que deja en `Writes` las mismas
    entradas que antes (`card #n` si la añade y `column #n col`), para no tocar los tests que las miran.
  - `Board` sin `ProjectID` ni `StatusFieldID`.
  - `OpenIssues` da los issues con `Body` vacío, como la orden.
  - Se mantienen `Errs`/`Injected`, `Calls`, `Writes` y los helpers (`AddIssue`, `PutCard`, `AddComment`,
    `CardOf`).
  - Hecho cuando compila y `var _ github.Client = (*GitHub)(nil)` vale.
- [✅] **`managers/infra`**: comprobar que `errors.go`, `retrier.go` y `backoff.go` siguen clasificando bien con
  los errores que da el adaptador (son los mismos tipos). Se quita lo que ya no se pueda dar: por ejemplo, los
  comentarios sobre go-github. Tests de `Classify` para un error de cada regla de `classify`. Hecho cuando pasa
  `go test ./engine/internal/managers/infra/...`.
- [✅] **El arranque.**
  - `Managers.Machine` (`sandboxes.CheckMachine`) comprueba también `github-issue.sh`, `github-kanban.sh` y `gh`
    con `LookPath`, con el mensaje «X no está instalado: lanza agent-kit-install.sh».
  - `readAccount` sigue igual, ahora con `whoami` por debajo: token clásico y scopes `repo`, `project` y
    `workflow`.
  - El tablero y la etiqueta, con `ensure` y `label create --force` por debajo.
  - Tests de `startup_test.go` que lo cubran.
  - Hecho cuando pasan.
- [✅] **Borrar lo que sobra.**
  - En `E/integraciones/github/`: `transport.go`, `graphql.go`, `client.go` (lo de go-github), `ensureboard.go`,
    `testdata/` y `e2e_test.go`, y los tests que prueban la API (los sustituyen los del adaptador).
  - `go mod tidy`: salen `go-github/v93`, `githubv4`, `go-querystring`, `shurcooL/graphql` y `golang.org/x/oauth2`.
  - `.golangci.yml`:
    - se quita la regla depguard que permitía go-github y githubv4 solo en `integraciones/github`;
    - se revisa la exclusión de `interfacebloat`: `github.go` sigue con más de 10 métodos.
  - `DETALLES.md`: la sección del e2e de GitHub (líneas ~195-210) remite a `github/tests/e2e.sh`.
  - Hecho cuando `grep -r "go-github\|githubv4" software-factory/` solo da resultados en planes o en la wiki.
- [✅] **Tests de `factory`.** Se adaptan los que usaban `AddCard`, `SetColumn`, `BranchExists`, `NodeID` en el
  tablero o el cuerpo en `OpenIssues`. Los que miran `.gh.Writes` no deberían cambiar. Hecho cuando pasa
  `go test ./engine/internal/factory/...`.
- [✅] **Comprobar que todo funciona.** Desde `software-factory/`, con `source ~/.profile`:

  ```
  go build ./... && go vet ./... && go test ./... && golangci-lint run
  for tag in integration skills e2e; do go vet -tags $tag ./... && golangci-lint run --build-tags $tag; done
  go test ./engine/internal/arquitectura
  ```

  Todo en verde.

  Una prueba real corta: `go build -o /tmp/sf-fase2 ./engine/cmd/software-factory` y lanzarlo con
  `--config ~/factorias/prueba-bucle-ralph.json --run-once` sobre una carpeta de trabajo nueva (copia de la config
  en un `mktemp -d` con `carpeta_trabajo` cambiada). Se comprueba en el log que:
  - lee la cuenta del token;
  - asegura el tablero y la etiqueta;
  - sincroniza el tablero.

  Si no hay issues en Pendiente, no lanza ningún agente. Después se borra la carpeta temporal.
- [✅] **Actualizar la wiki**, con lo que dice la fase 2 en «Documentación» de [tareas.md](tareas.md):
  - `agents_wiki/software-factory/integraciones/github/`;
  - `managers/issues/` y `managers/infra/`;
  - `factory/bucle/arranque.md`;
  - el ADR-08 de `comun/ADR.md`;
  - `agents_wiki/index.md`.

  Se carga antes el skill `k-wiki`.
