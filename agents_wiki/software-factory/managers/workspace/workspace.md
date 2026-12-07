---
description: "Qué hay que respetar al tocar el clon del Engine y lo que la vuelta hace con git en él, en managers/workspace (qué error es un clon roto, permisos y arreglo del clon, lo subido se toma del push, todo push a issue-N por PushIssue y el de la rama de desarrollo por PushBranch, Fetch tras un push desde el host, commit vacío solo tras una sesión buena, HasCommit antes de IsAncestor con Contains, CheckConflict, el merge en el host con MergeOnHost y los commits y ficheros propios de fusionar con SessionCommits y CheckMerge)"
---

# El manager workspace

`workspace` da a la fábrica el clon del repositorio en el host: lo prepara y lo arregla, trae a él
la rama de desarrollo, sube a `issue-N` y a la rama de desarrollo, y comprueba conflictos. Es el
`Manager` de
[`/software-factory/engine/internal/managers/workspace/`](/software-factory/engine/internal/managers/workspace/doc.go),
que lanza git por `integraciones/git` y recibe números de issue, ramas y SHA (no sabe nada de la
vuelta):

- [`manager.go`](/software-factory/engine/internal/managers/workspace/manager.go): `Manager`, `Config`,
  las lecturas del clon (`Reader`: `RevParse`, `IsAncestor`, `HasCommit`, `Log`, `ChangedFiles`…) y
  `IssueBranch`. Lanza git con `git.Runner` y el token es un `git.Token`, así que `workspace` no importa
  `proc` ni `secret`.
- [`types.go`](/software-factory/engine/internal/managers/workspace/types.go): los alias de `git.Commit`,
  `git.Author` y `git.ErrEmptySquash`, que salen en las firmas del manager, para que `factory` no importe
  `git` (ADR-06 de [`comun/ADR.md`](../../comun/ADR.md)). Son los mismos tipos y el mismo error.
- [`clone.go`](/software-factory/engine/internal/managers/workspace/clone.go): `Prepare` (abrir, clonar y
  arreglar el clon), `FixCause` y `CleanClone`.
- [`branches.go`](/software-factory/engine/internal/managers/workspace/branches.go): `Fetch`,
  `EnsureIssueBranch`, `IssueFolder`, `RemoteSHA`, `DeleteIssueBranch` y `FetchSandbox`.
- [`push.go`](/software-factory/engine/internal/managers/workspace/push.go): `PushIssue` y `PushBranch`.
- [`commits.go`](/software-factory/engine/internal/managers/workspace/commits.go): `Contains`,
  `SessionCommits`, `CheckMerge`, `Squash` y `UndoSquash`.
- [`merge.go`](/software-factory/engine/internal/managers/workspace/merge.go): `DevConflicts`,
  `MergeOnHost`, `DevStillInside` y los errores del cierre (`ErrDevMoved`, `Raced`, `JoinCleanup`).
- [`conflict.go`](/software-factory/engine/internal/managers/workspace/conflict.go): `CheckConflict`.

Lo que repite por la infraestructura lo repite con la función `Retry` que le da `main`. Cuándo y en
qué orden lo usa la vuelta está en el [tema del bucle](/agents_wiki/software-factory/factory/bucle/TEMA.md).

## Reglas al tocar el clon

- **El `origin` del clon se compara con `Config.URL`** (la URL de la que se clona: la del repositorio o,
  en las pruebas, el bare) con `sameURL`, función privada de `clone.go` que no distingue mayúsculas, como
  GitHub, y quita el `.git` final. Si es otro repositorio, es un error fatal (la carpeta de trabajo es de
  otro). `Config` no lleva el `github.Repo`: es lo que permite que `workspace` no importe `github`.
- **Todo error de git sin clase al preparar el clon es un clon roto**, venga de la orden que venga,
  salvo el de `SwitchDev` (ADR-01 de [ADR.md](ADR.md)): `classifyClone` en `clone.go` lo decide, y
  `Prepare` es lo que arregla. Una orden nueva en ese paso que falle por algo del remoto tiene que
  dar `*git.RemoteError` o `git.ErrLimit`: si no, se vuelve a clonar sin motivo y la segunda vez es
  fatal.
- **El arreglo vacía `clon` por dentro y nunca la borra**: los sandboxes de la factoría tienen esa
  carpeta como workspace. `Prepare` deja en `FixCause` por qué hubo arreglo, y con él `Start` borra
  los sandboxes de la factoría (ver
  [`sandboxes`](/agents_wiki/software-factory/managers/sandboxes/sandboxes.md)).
- **Permisos del clon** (ADR-02): `clon` se crea con 0700 justo antes de clonar (`Manager.clone`) y
  no en `dirs.create` de `factory`, y no se le hace `chmod` si ya existe. Un clon de antes con 0775
  se corrige a mano (`chmod 700`) o borrándolo.
- **La carpeta de planes del issue** (`IssueFolder`) se calcula en el clon. Su fallo de «varias
  carpetas de planes» (un `*infra.Failure`) lo aplaza la vuelta de respuesta hasta leer la ronda; la
  regla está en el [tema del bucle](/agents_wiki/software-factory/factory/bucle/TEMA.md) (página
  «La vuelta de respuesta»).

## Reglas al subir al remoto y a los commits de la sesión

- **Lo subido a `issue-N` se toma de lo que devuelve el push, nunca de `origin/issue-N` del clon**
  (ADR-03): la marca de la ronda `dudas` usa el HEAD de los commits que da `land` (`head`), y el
  clon solo se lee después de un `Fetch`. Con la respuesta del push perdida, `origin/issue-N` del
  clon se queda viejo. La de `cerrar` lleva el SHA verificado por la red (ver
  [Terminado y la red de seguridad](/agents_wiki/software-factory/factory/bucle/TEMA.md)).
- **Todo push a `issue-N` pasa por `PushIssue`**, el del sandbox (`land`) y el del host (también el
  merge en el host del cierre): va dentro de `Retry`, mira `RemoteSHA` antes de cada intento y
  convierte el rechazo en el `*infra.Failure` «push rechazado» (que envuelve además `git.ErrRejected`,
  para que el cierre lo reconozca, ADR-11 de `factory/bucle/ADR.md`) o «push rechazado por GitHub:
  …», sin forzar ni reintentar. Un `Push` suelto del clon a `issue-N` tendría que repetir todo eso.
  Lo que añade `land` (devolver el sandbox a `before` si se rechaza) va aparte, en `push` de
  [`session.go`](/software-factory/engine/internal/factory/session.go).
- **El push de la rama de desarrollo del cierre va por `PushBranch`**, no por `PushIssue`: es el
  mismo push dentro de `Retry`, pero deja el `git.ErrRejected` tal cual para que el cierre empiece
  otro intento (`Raced`). A `issue-N` nunca se sube con `PushBranch`: se perdería el
  `*infra.Failure` «push rechazado».
- **Tras un push a `issue-N` desde el host, `Fetch` antes de leer el clon o preparar el sandbox**
  (ADR-03): `EnsureIssueBranch` va en el orden `branchExists` → `Push` (si falta) → `Fetch`, y
  `MergeOnHost` hace `Fetch` tras su push. Sin él, con la respuesta perdida, el sandbox saldría del
  `origin/issue-N` de antes.
- **`CommitLeftovers` solo se llama con el estado de git comprobado**: con un
  estado inválido no se hace nada y lo da `land`. El commit vacío solo va tras una sesión de fase
  que ha ido bien (ADR-05 de `factory/bucle/ADR.md`).

## Reglas al comprobar lo subido en el clon

- **`HasCommit` antes de `IsAncestor`** con el SHA de una marca, y `descends` solo donde lo usa
  `roundProblem` (ADR-06): `Manager.Contains` lo hace así. Con un SHA que el clon no tiene,
  `IsAncestor` da error y no false (ver
  [git.md](../../integraciones/git/git.md#cómo-se-comporta-de-verdad-git)), y la ronda acabaría en `fallos` en
  vez de no recogerse. Vale también para los `IsAncestor` sobre `m.SHA` y `m.DevSHA` de `conflictos`
  (`CheckConflict` pasa por `Contains`).
- **`CheckConflict` no repite el `Fetch`**: el `Fetch` ya lo hace `respond`
  (ADR-08 de `factory/bucle/ADR.md`), y comprueba el `head` que ya ha validado `roundProblem`. Con la
  rama reescrita (no parte de `m.SHA`) no busca bloques: no hay desde dónde, y se buscan cuando la
  persona responda otra vez (`ConflictCheck.Rewritten`). Si `m.DevSHA` está dentro, los bloques no
  se buscan en los ficheros que están como en él (ADR-04).

## Reglas al traer la rama de desarrollo

- **El merge en el host deja el clon en la rama de desarrollo**: `MergeOnHost` registra un `defer`
  con `SwitchDev` justo después de `Detach`, así que tira el merge también si el push se rechaza. Si
  `Merge` falla, se hace `MergeAbort` antes, y solo si hay `MERGE_HEAD` (sin él, `MergeAbort`
  falla; con él, `SwitchDev` falla). Si la vuelta se para mientras el push o el `Fetch` esperan en
  `Retry`, el `SwitchDev` del `defer` no llega a lanzarse (el ctx está cancelado) y el clon se queda
  con HEAD separado: lo arregla `CleanClone`, en `abandon` o al arrancar. Si la parada mata `git
  merge` durante el hook `pre-merge-commit`, no queda `MERGE_HEAD` (ver
  [git.md](../../integraciones/git/git.md#cómo-se-comporta-de-verdad-git)): `CleanClone` no llama a `MergeAbort` y lo
  deshacen `SwitchDev` y `ResetHard`. Una salida nueva del merge en el host no puede dejar el clon
  de otra forma que `CleanClone` no sepa arreglar.
- **El cierre repite cuando alguien ha subido antes** (`Raced`: `git.ErrRejected` o `ErrDevMoved`):
  `DevStillInside` comprueba tras el merge en el host que la rama de desarrollo sigue dentro de
  `origin/issue-N`, y `JoinCleanup` une el error del intento con el de devolver el clon a la rama de
  desarrollo: si el segundo falla, el intento ya no pide otro (el siguiente partiría de un clon a
  medio deshacer) y es un `*infra.Failure`.
- **«Resuelto» lo decide git en `mergeInBox`, después de `land`** (ADR-06 de `factory/bucle/ADR.md`),
  no la salida de `fusionar` ni `land`. Qué guarda la vuelta de ello (`turnCtx.blocks`, los HEAD como
  valores) está en el [tema del bucle](/agents_wiki/software-factory/factory/bucle/TEMA.md) (página
  «Las sesiones»).
- **En `fusionar`, `forbidden` y los bloques se miran solo en los ficheros que no están como en
  `devSHA`** (ADR-04): `CheckMerge` da `own` con ellos y `blocks`; lo que llega tal cual de la rama
  de desarrollo, también lo de `do-software-factory-build`, no es de la sesión.
- **En `fusionar`, `bring` y `land` devuelven solo los commits de la sesión** (`SessionCommits`,
  ADR-19 de `factory/bucle/ADR.md`): `before..sha` sin los de `before..devSHA`, que llegan con el
  merge de la rama de desarrollo (los `feat(#M)` de otros issues y lo que haya entre ellos). Con eso,
  el `- **Commits**:` del informe de Fusionando y las líneas «commits subidos» y «commits de la
  sesión descartados» del log solo cuentan lo propio: el merge, el commit de `notas.md` y los restos.
  Con los demás agentes, la lista es `before..sha` tal cual.
  - **El primero de la lista es el tip** (`sha`), así que `head(commits, before)` de
    `mergeInBox` vale: `sha` desciende de `before`, así que si fuera alcanzable desde `devSHA`,
    `before` también lo sería, traer la rama de desarrollo no habría dado conflicto y `fusionar` no
    se habría lanzado.
  - **La lista no decide qué se sube ni qué se descarta**: `hasCommits` es `sha != before`, y el
    push, `discardCommits` y `landFailure` no la miran.
  - Lo comprueba `TestBringDevBranchResolvedByFusionar`
    ([`devbranch_test.go`](/software-factory/engine/internal/factory/devbranch_test.go)): el informe
    acaba en la línea entera `- **Commits**: <merge> Merge commit '<dev>' into issue-1`, sin el
    commit que llega de desarrollo.
