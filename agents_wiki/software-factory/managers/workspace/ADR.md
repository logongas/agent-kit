---
description: Por qué el clon, la rama de desarrollo y la fusión se tratan como se hace y qué se descartó.
---

# Decisiones del workspace

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Todo error de git sin clase al preparar el clon del arranque es un clon roto, salvo el de `SwitchDev`, y antes de arreglarlo se mira otra vez la rama en GitHub

**Contexto:** un error de git local sin clase al abrir, clonar o limpiar el clon del Engine se
arregla una vez vaciando la carpeta y volviendo a clonar; se pensó para `Open`/`OriginURL`,
`Clone`, `MergeAbort` y `ResetHard`. Pero con un clon roto
puede fallar cualquier orden del paso del clon (`Fetch`, `OnDev`, `IsAncestor`, `RevParse`), y git
da también errores sin clase que no son del clon: un `fetch` de una rama que ya no existe en el
remoto (ver [git.md](../../integraciones/git/git.md#errores)).
**Decisión:** `classifyClone`
([`clone.go`](/software-factory/engine/internal/managers/workspace/clone.go), que usa `Prepare`) no mira de qué orden viene el
error: todo lo que no es `*git.RemoteError`, `git.ErrLimit`, la parada o un fallo que el arreglo no
arregla (un `origin` de otro repositorio, no poder vaciar la carpeta) es un clon roto. Antes de
arreglarlo se vuelve a mirar `BranchExists` (el `devOnGitHub` que `factory` pasa a `Prepare`): si la rama de desarrollo ya no existe en GitHub, se
espera, también después del arreglo. El fallo de `SwitchDev` no decide: se sigue con
`ResetHard origin/<rama>`, y solo si este falla su error lleva también el de `SwitchDev`.
**Alternativas descartadas:** una lista cerrada de órdenes que llevan al arreglo: un `Fetch` o un
`RevParse` sobre un clon roto sería fatal sin intentar arreglarlo, y cada orden nueva obligaría a
decidir. Tomar por clon roto el fallo de `SwitchDev`: falla en estados que deja el propio Engine (un
squash con conflicto, que no deja `MERGE_HEAD`; la rama de desarrollo reescrita en GitHub con el
clon en HEAD separado) y que `ResetHard` arregla, así que se volvería a clonar sin necesidad.
Arreglar sin volver a mirar la rama: una rama borrada en GitHub justo después de la primera mirada
deja el clon sin `origin/<rama>`, se tomaría por clon roto y el segundo intento sería fatal.
**Consecuencias:** una orden nueva en el paso del clon que falle por algo del remoto tiene que dar
`*git.RemoteError` o `git.ErrLimit`; si no, se toma por clon roto, y la segunda vez en el mismo
`Start` es fatal con los dos errores.

## ADR-02 · La carpeta del clon se crea con 0700 justo antes de clonar, y no se corrigen los permisos de las que ya existen

**Contexto:** las carpetas de la carpeta de trabajo son solo para la persona (0700).
`git clone` crea la carpeta de destino con la umask: el clon real quedó en 0775.
`os.MkdirAll` no cambia los permisos de una carpeta que ya existe.
**Decisión:** antes de `git.Clone`, el manager crea `clon` con `os.Mkdir(…, 0o700)` (`git clone`
funciona en una carpeta vacía que ya existe), en `Manager.clone` de
[`clone.go`](/software-factory/engine/internal/managers/workspace/clone.go). `dirs.create` de
`factory` crea la raíz,
`logs` e `issues`, pero no `clon`: que `clon` exista es lo que dice que ya hay un clon. Una carpeta
que ya existe (la raíz, `logs`, `issues`, un `clon` sano o el que vacía el arreglo) se queda con
los permisos que tenga.
**Alternativas descartadas:** un `os.Chmod(clon, 0o700)` en cada arranque: si `clon` es un enlace
(se usa si apunta a un clon sano) cambiaría los permisos de su destino, y `gosec` G302 rechaza un
`os.Chmod` con 0700, sin poder usar `//nolint` (ver [compilar y probar](../../comun/compilar-y-probar.md)).
Crear `clon` en `dirs.create`: el arranque encontraría una carpeta vacía, la tomaría por un clon y
acabaría en el arreglo en cada primer arranque.
**Consecuencias:** lo que protege los ficheros es la raíz en 0700; un `clon` con más permisos dentro
de ella no los deja ver a otros. Un clon hecho antes con la umask (0775) se corrige a mano con
`chmod 700` o borrándolo.

## ADR-03 · Lo subido a `issue-N` se toma de lo que dice el push, no de `origin/issue-N` del clon: tras un push desde el host se trae el clon y la marca de la ronda `dudas` usa el HEAD que da `land`

**Contexto:** si la respuesta de un `git push` se pierde, el push ha llegado a GitHub pero git no
mueve `origin/issue-N` en el clon del Engine. `Retry` lo repite, el reintento ve la rama ya subida y
no sube nada, y `origin/issue-N` sigue viejo hasta el siguiente `Fetch`. Del clon salen la carpeta
del issue y el sandbox (`Prepare` parte de `refs/remotes/origin/issue-N`). Hay dos push que se hacen
desde el host antes de preparar el sandbox: el que crea `issue-N` desde `origin/<rama>`
si no existe, y el del merge sin conflictos de la rama de desarrollo.
La ronda `dudas` lleva en su marca el SHA de `issue-N` ya subido.
**Decisión:**
- Todo push a `issue-N` hecho desde el host va seguido de un `Fetch`, dentro de `Retry`, antes de
  leer el clon o preparar el sandbox:
  - crear la rama es `branchExists` → `Push` (si falta) → `Fetch`
    (`EnsureIssueBranch` en [`branches.go`](/software-factory/engine/internal/managers/workspace/branches.go)),
    con un solo `Fetch` y después del push; `origin/<rama>` ya está traída por el `Fetch` de
    `projectReady`;
  - el merge en el host (`MergeOnHost` en
    [`merge.go`](/software-factory/engine/internal/managers/workspace/merge.go)) hace `Fetch` después
    del push de `issue-N`.
- La marca de la ronda `dudas` lleva el HEAD que sale de los commits que devuelve `land` (o el de
  antes de la sesión si no hay ninguno), nunca `origin/issue-N` del clon. La de `cerrar` lleva el
  SHA que ha pasado la red de seguridad, leído de `origin/issue-N` justo después de un `Fetch`
  (ADR-07 de `factory/bucle/ADR.md`).

**Alternativas descartadas:** `Fetch` antes de crear la rama: tras el push haría
falta un segundo `Fetch` o la carpeta y el sandbox verían un `origin/issue-N` viejo o inexistente.
Confiar en que el push mueve la ref de seguimiento: lo hace cuando la respuesta llega, pero con la
respuesta perdida el sandbox saldría de antes del merge y el push de `decidir-fase` acabaría en
«push rechazado». Leer la marca de `origin/issue-N` del clon: con la respuesta del push perdida
llevaría un SHA de antes de los commits de `decidir-fase`.
**Consecuencias:** un `Fetch` más en cada merge en el host. Si alguien crea `issue-N` con otra
historia entre `BranchExists` y `Push`, el push da un error que envuelve `git.ErrRejected`, sin
clase, que es un fallo de la vuelta; la vuelta siguiente ve la rama y sigue. Un push nuevo desde el
host a `issue-N` necesita su `Fetch` detrás.

## ADR-04 · Los bloques de conflicto (y en `fusionar`, `forbidden`) miran solo los ficheros que no llegan tal cual de la rama de desarrollo

**Contexto:** lo que trae `fusionar` cambia, desde el HEAD de antes de la sesión, todos los
ficheros que llegan con el merge además de los que toca él. Entre los que llegan puede haber un
cambio de la persona en `.claude/skills/do-software-factory-build/`, que está permitido, o
un fichero con un bloque de conflicto a propósito (un ejemplo en la documentación). Mirar
todo `ChangedFiles(before, traído)` los encontraría ahí. Con «Ya está resuelto» de la ronda
`conflictos` pasa lo mismo: el merge de la persona trae esos ficheros, y mirar
`ChangedFiles(<SHA issue>, HEAD)` también los encontraría.
**Decisión:** `ownFiles` ([`commits.go`](/software-factory/engine/internal/managers/workspace/commits.go))
se queda con los ficheros de la lista que tampoco están como en el commit de la rama de desarrollo:
esos son los que no llegan tal cual con el merge. Lo usan los dos sitios:
- `CheckMerge` (`commits.go`), en `fusionar`: da `own` y `blocks`; solo a `own` se le aplica
  `forbidden` (de `factory`) y solo en él se buscan bloques para `badMerge` (si `devSHA` ya está
  dentro de lo traído);
- `CheckConflict` ([`conflict.go`](/software-factory/engine/internal/managers/workspace/conflict.go)),
  con `m.DevSHA` de la marca, si ya está dentro de `issue-N`.

**Alternativas descartadas:** mirar todo `ChangedFiles(before, traído)` o `ChangedFiles(<SHA issue>,
HEAD)`: un fichero con un bloque a propósito en la
rama de desarrollo haría descartar todos los merges y no dejaría recoger nunca la respuesta a la
ronda `conflictos`, y un cambio de la persona en `do-software-factory-build` contaría como prohibido. No se pierde
nada al estrechar: un fichero con un conflicto sin resolver nunca está como en el commit de la rama
de desarrollo.
**Consecuencias:** los
bloques solo se quitan así si el commit de la rama de desarrollo está dentro: un commit con marcas
que no es un merge (un squash a mano) se sube en `fusionar` y queda como «no resuelto», y en la
ronda `conflictos` sin el merge se buscan en todos los ficheros cambiados desde la ronda.

## ADR-05 · En la entrada `desarrollo` de `fusionar`, `feat(#M):` vale con o sin espacio, y un issue M que GitHub no da se salta

**Contexto:** la entrada `desarrollo` lleva los issues `feat(#M)` que trae la rama de desarrollo
Los commits que deja `do-git-issue-close` van sin espacio tras los dos
puntos (`feat(#37):Vuelta…`). M puede ser un issue borrado o transferido, o un número que no es un
issue, y GitHub da entonces un `*github.PermanentError`.
**Decisión** (`featIssue` y `devInput` en
[`devbranch.go`](/software-factory/engine/internal/factory/devbranch.go)): el asunto se reconoce
con o sin espacio tras `feat(#M):`. Un M que GitHub no da (`issues.Manager.Issue` devuelve
`found` false con un `*github.PermanentError`) se salta con un WARN en el log; los demás errores
siguen la clase de siempre.
**Alternativas descartadas:** exigir `feat(#M): ` con espacio: se perderían los issues de los
cierres de la persona. Tratar el `*github.PermanentError` como algo del issue (un fallo de la
vuelta): no es el issue de la vuelta, y cada vuelta que trajera ese commit fallaría.
**Consecuencias:** a `fusionar` le puede faltar el contexto de un issue que ya no existe.

## ADR-06 · Un commit de ronda que el clon no tiene no desciende: se mira con `HasCommit` antes de `IsAncestor`, que sigue dando error con un rev que no existe

**Contexto:** las rondas `cerrar` y `fallos` valen si `issue-N` está en el SHA de la marca o en un
descendiente. Si la persona ha reescrito `issue-N` y el clon es nuevo (se ha vuelto a clonar), el
SHA de la marca no está en el clon, y `git merge-base --is-ancestor` sale con 128, no con 1. Sería
un error del issue, no un «no»: la vuelta acabaría en `fallo` y contaría para la ronda `fallos` en
vez de dar «Respuesta no recogida».
**Decisión:**
- `git.Repo.HasCommit` (`rev-parse --verify --quiet <sha>^{commit}`, con el 1 como «no»).
- `Manager.Contains` (`commits.go`) lo llama antes de `IsAncestor`, y la vuelta de respuesta y
  `CheckConflict` lo usan. Tras el `Fetch`, un commit que el clon
  no tiene no está en la historia de ninguna rama de origin, así que no desciende y el motivo es
  «ya no parte de». Los demás errores de git siguen siendo errores.
- `descends` solo se calcula donde lo usa `roundProblem`: en `cerrar` y `fallos` con un HEAD
  distinto del de la marca. En `dudas` (que exige el mismo SHA) no se lanza ninguna de las dos
  órdenes.

**Alternativas descartadas:** que `IsAncestor` dé false con un rev que no existe: taparía errores,
como un nombre de ref mal escrito, en `land`, en la comprobación del merge y en la de `conflictos`.
Calcular `descends` siempre: en `dudas` el 128 saldría sin hacer falta.
**Consecuencias:** la interfaz `git.Repo` tiene 24 métodos, a uno del tope de 25 de
`interfacebloat` para las interfaces de borde (ADR-02 de `comun/ADR.md`). Todo `IsAncestor` nuevo sobre un SHA que
viene de un comentario (el de una marca, como `m.SHA` o `m.DevSHA` en `conflictos`) va detrás de
`HasCommit`.
