---
description: "Qué hay que respetar al tocar el clon del Engine, los worktrees y las ramas de issue en managers/workspace (qué error es un clon roto, permisos y arreglo del clon, el nombre de la rama, Start tras una rama borrada en GitHub, lo subido se toma del push, Continue y Remove repetidos, Discard, HasCommit antes de IsAncestor con Contains) y cómo se prueba con el git-manager.sh de verdad."
---

# El manager workspace

`workspace` es lo que la fábrica hace con el repositorio en el host: prepara y arregla el clon, lo
lee, y da a cada issue su rama y su worktree. Todo lo que toca el remoto, la rama de desarrollo o
hace merges lo hace `git-manager.sh`, con el adaptador
[gitmanager](../../integraciones/gitmanager/gitmanager.md); lo que solo lee o escribe en local lo
hace el `git.Local` de [git](../../integraciones/git/git.md) (ADR-09 de
[`comun/ADR.md`](../../comun/ADR.md)). Es el `Manager` de
[`/software-factory/engine/internal/managers/workspace/`](/software-factory/engine/internal/managers/workspace/doc.go),
que recibe números de issue, ramas y SHA y no sabe nada de la vuelta:

- [`manager.go`](/software-factory/engine/internal/managers/workspace/manager.go): `Manager`, `Config`
  y las lecturas del clon (`Reader`). El token es un `git.Token`, así que `workspace` no importa
  `proc` ni `secret`.
- [`clone.go`](/software-factory/engine/internal/managers/workspace/clone.go): `Prepare` (abrir,
  clonar y arreglar el clon).
- [`branches.go`](/software-factory/engine/internal/managers/workspace/branches.go): el nombre de la
  rama (`BranchName`), `Branch`, `IssueFolder`, `Fetch`, `CopyBranch` y `RemoteSHA` (y
  `RemoteSHAByURL`, sin clon, para preguntar por la rama de desarrollo antes de clonar; no repite).
- [`issue.go`](/software-factory/engine/internal/managers/workspace/issue.go): lo que se hace con la
  rama con git-manager: `Start`, `Status`, `Pull`, `Update`, `Continue`, `Abort`, `Push`, `Close` y
  `Remove`.
- [`worktree.go`](/software-factory/engine/internal/managers/workspace/worktree.go): `Worktrees`,
  `Worktree` (el `git.Local` del de un issue), `Discard` y `MergeChanges`.
- [`commits.go`](/software-factory/engine/internal/managers/workspace/commits.go) (`Contains`) y
  [`conflict.go`](/software-factory/engine/internal/managers/workspace/conflict.go)
  (`ConflictFiles`, los bloques de `Status` agrupados por fichero).
- [`types.go`](/software-factory/engine/internal/managers/workspace/types.go): los alias de los
  tipos y errores de `git` y `gitmanager` que salen en las firmas, para que `factory` no importe las
  herramientas (ADR-06 de [`comun/ADR.md`](../../comun/ADR.md)). Son los mismos tipos y errores.

Lo que repite por la infraestructura lo repite con la función `Retry` que le da `main`. Cuándo y en
qué orden lo usa la vuelta está en el [tema del bucle](../../factory/bucle/TEMA.md).

## Reglas al tocar el clon

- El clon es `<carpeta_trabajo>/clon`, está en la rama de desarrollo y es la carpeta principal de
  git-manager: la factoría nunca cambia su rama. Los worktrees de los issues están a su lado,
  `clon-wt-issue_<N>_<slug>`.
- **El `origin` del clon se compara con `Config.URL`** (la URL de la que se clona: la del repositorio
  o, en las pruebas, el bare) con `sameURL`, que no distingue mayúsculas, como GitHub, y quita el
  `.git` final. Si es otro repositorio, es un error fatal: la carpeta de trabajo es de otro. `Config`
  no lleva el `github.Repo`: es lo que permite que `workspace` no importe `github`.
- **Todo error de git sin clase al preparar el clon es un clon roto**, venga de la orden que venga
  (ADR-01 de [ADR.md](ADR.md)): `classifyClone` lo decide. Una orden nueva en `syncClone` que falle
  por algo del remoto tiene que dar `*git.RemoteError` o `git.ErrLimit`: si no, se vuelve a clonar
  sin motivo y la segunda vez es fatal. Solo hay un arreglo por arranque.
- **El arreglo vacía `clon` por dentro**; un enlace o un fichero en su sitio no se toca y es fatal.
  Antes de clonar se borran los worktrees que queden de un clon anterior
  (`removeOrphanWorktrees`): el nuevo no los conoce y `start` no crea un worktree en una carpeta con
  algo dentro.
- **Permisos del clon** (ADR-02): `clon` se crea con 0700 justo antes de clonar (`cloneRepo`) y no
  en `dirs.create` de `factory`, y no se le hace `chmod` si ya existe. Un clon de antes con 0775 se
  corrige a mano (`chmod 700`) o borrándolo.

## Reglas al tocar las ramas de issue

- **El nombre de la rama se fija al crearla**: `issue_<n>_<slug>`, con el slug de `brain.Slug` del
  título con `_`, recortado a 100 caracteres, o `sin_titulo`. Después no se calcula del título, que
  ha podido cambiar: la rama la da `Branch(n)`, la del worktree o, sin él, la de `origin`. Con varias
  en `origin` y sin worktree es un `*infra.Failure` que envuelve `ErrSeveralBranches`: el Engine no
  elige.
- **La carpeta de planes del issue** (`IssueFolder`) se calcula en el clon, de la rama en `origin` o,
  si no está allí, de la local. Su fallo de «varias carpetas de planes» lo aplaza la vuelta de
  respuesta hasta leer la ronda (ver el [tema del bucle](../../factory/bucle/TEMA.md), página «la
  vuelta de respuesta»).
- **`Start` se puede repetir** y trae el clon después: con la respuesta del push perdida, el clon no
  tiene `origin/<rama>` hasta el `Fetch` (ADR-03). Si tras él sigue sin estar, la rama se había
  subido y la han borrado en GitHub: se borra lo local y se vuelve a crear desde la rama de
  desarrollo, con un WARN (ADR-07).
- **`Start` no pone al día un worktree que ya existe**: eso es `Pull`.
- **Lo subido se toma de lo que devuelven `Push`, `Update` y `Continue`**, nunca de `origin/<rama>`
  del clon, que solo vale seguro tras un `Fetch` (ADR-03).
- **`Continue` se lleva todo lo que hay en el worktree**: git-manager no hace el commit con cambios
  que no entrarían en él (`*DirtyError`), así que se preparan y se repite. Quien llama mira antes
  qué ficheros son, con `MergeChanges`: los que no están como en el `HEAD` ni como en el commit de la
  rama de desarrollo (ADR-04). Si quedan bloques de conflicto, `*ConflictError` y el merge sigue a
  medias. Si un intento hizo el commit y falló al subirlo, el siguiente solo hace `push`.
- **`Abort` no encuentra un worktree con HEAD separado o en otra rama**: ahí sirve `Discard`.
- **`Discard(n, sha)`** devuelve el worktree a la rama del issue, sin nada a medias ni cambios sin
  commitear, y deja la rama en `sha` o, con `sha` vacío, en `origin/<rama>` (si la rama no está en
  `origin`, no la mueve). No baja de lo publicado (ver `ResetTo` en
  [git](../../integraciones/git/git.md)) y no sube nada.
- **`Remove` devuelve antes el worktree a su rama, sin cambios**: git-manager no borra un worktree
  con cambios ni lo encuentra fuera de su rama. Si no queda nada que borrar, no es un error.
- **`Close` pide la orden de verificación en cada intento** (`verify`): cada ejecución de
  agent-sandbox necesita su carpeta de resultados. Lo que hace el cierre con cada error
  (`ErrOriginMoved`, `ErrBaseOutside`, `ErrVerifyFailed`, `*MismatchError`…) es de la vuelta (ver el
  [tema del bucle](../../factory/bucle/TEMA.md), página «el cierre y el descarte»).

## Reglas al comprobar lo subido en el clon

**`HasCommit` antes de `IsAncestor`** con el SHA de una marca, y `descends` solo donde lo usa
`roundProblem` (ADR-06): `Manager.Contains` lo hace así. Con un SHA que el clon no tiene,
`IsAncestor` da error y no false (ver
[git.md](../../integraciones/git/git.md#cómo-se-comporta-de-verdad-git)), y la ronda acabaría en
`fallos` en vez de no recogerse.

## Cómo se prueba

```bash
go test ./engine/internal/managers/workspace/...
```

Las pruebas usan git de verdad, un `origin` bare y el `git-manager.sh` del kit
(`fakes.GitManagerPath`, que salta la prueba si no está o la máquina no puede lanzarlo): no hay
doble de git-manager. El `Retry` de las pruebas puede lanzar dos veces cada operación que ha ido
bien, que es como una respuesta perdida
([`main_test.go`](/software-factory/engine/internal/managers/workspace/main_test.go)).
