---
description: Cómo está hecho el paquete github, el adaptador de github-issue.sh y github-kanban.sh - cómo lanza las órdenes (argv, entorno, plazo), qué orden resuelve cada método de Client y lo que cambia respecto a la orden, cómo traduce su código de salida a los errores de Client, qué respetar al añadir una llamada, el tablero y el retraso de las lecturas de GitHub tras escribir.
---

# El paquete github: el adaptador de las órdenes de GitHub

El Engine no habla con la API de GitHub: el paquete lanza `github-issue.sh` y `github-kanban.sh` con
`proc`, lee su `--json` y traduce su código de salida a errores (ADR-08 de
[`comun/ADR.md`](../../comun/ADR.md)). Cada método de `Client` y el contrato de sus errores están en
[`github.go`](/software-factory/engine/internal/integraciones/github/github.go) y en
[`doc.go`](/software-factory/engine/internal/integraciones/github/doc.go). Cómo hacen las cosas las
órdenes, en [`github-issue.sh`](../../../github/github-issue.md) y
[`github-kanban.sh`](../../../github/github-kanban.md). Las decisiones, en [ADR.md](ADR.md) y las
pruebas, en [pruebas.md](pruebas.md).

## Cómo se lanza una orden

- `New(run, token, repo, Commands{})` recibe el `proc.Runner`. `Commands` son las dos órdenes, cada una
  un nombre que se busca en el `PATH` o una ruta; vacía, las constantes `IssueCommand` y
  `KanbanCommand`, que `CheckMachine` de `managers/sandboxes` comprueba al arrancar.
- Todo pasa por `client.call` (en
  [`client.go`](/software-factory/engine/internal/integraciones/github/client.go)), que añade
  `--repo <dueño>/<repo> --json`, pone el entorno (`GH_TOKEN` con el token, y `GITHUB_TOKEN` y
  `GH_REPO` vacías, ADR-05) y el plazo (`Limit` de 5 min y `Grace` de 10 s, ADR-03). `client.kanban`
  añade además `--owner` con el dueño del repositorio, y `client.issue` no añade nada.
- El cuerpo de un comentario va por stdin (`--body-file -`).

## Qué orden resuelve cada método

| Método | Orden | Lo que no sale de la orden |
|---|---|---|
| `Account` | `github-issue.sh whoami` | `Scopes` es nil si el token no es clásico |
| `OpenIssues` | `list --state open --limit 0` | `Body` llega vacío (ADR-17) |
| `Issue` | `view N` | |
| `Comments` | `view N --comments` | |
| `Comment` | `comment N --body-file -` | |
| `Permission` | `permission LOGIN` | |
| `Editors` | `comment-editors NODE_ID` | |
| `EnsureLabel` | `label create NAME --color C --force` | Escribe siempre, aunque ya tenga el color |
| `AddLabel` | `edit N --add-label L` | |
| `RemoveLabel` | `edit N --remove-label L` | Un 404 (el issue no existe) es nil |
| `RemoveLabelEverywhere` | `list --state all --label L --limit 0` y un `edit --remove-label` por issue | Solo issues, no pull requests |
| `Close` | `close N --reason completed\|not_planned` | |
| `SetIssueStatus` | `status N STATUS --skip-closed` | Un estado que el repositorio no tiene es un 404 |
| `EnsureBoard` | `github-kanban.sh ensure --title T --column N:COLOR... --view V` | Ver [El tablero](#el-tablero) |
| `Cards` | `items --project N --state all` | |
| `Move` | `move N --column C --project N` | Añade la tarjeta si falta |

No hay nada de ramas: saber si una existe es cosa de git (ADR-06).

## Los errores

`classify` ([`errors.go`](/software-factory/engine/internal/integraciones/github/errors.go)) da el
error según el código de salida y la última línea de stderr (ADR-01):

| Salida | Mensaje | Error |
|---|---|---|
| 1 | Con `(HTTP nnn)` de un 4xx que no es 429 | `*PermanentError` con ese `Status` |
| 1 | Otro (5xx, 429, sin estado HTTP) | `ErrUnavailable` |
| 2 | `several projects are called`, de kanban | `ErrAmbiguousBoard` |
| 2 | Otro: un error de uso | `*PermanentError` con `Status` 0 |
| 3 | De kanban y empieza por `project not found`, `field not found` o `column not found` | `*BoardGoneError` |
| 3 | Otro | `*PermanentError` 404 |
| 4 | `(HTTP 401)`, `Bad credentials` o sin token | `ErrUnavailable` y `ErrUnauthorized` |
| 4 | Otro | `*PermanentError` 403 |
| 6 | | `*RateLimitError`: `Reset` sale de `rate limit; reset=<epoch>` o de `retry-after=<segundos>` y, sin ninguno, es dentro de 1 min |
| 5, cualquier otra, límite vencido, orden que no se puede lanzar o JSON que no se entiende | | `ErrUnavailable` |

Con el `ctx` cancelado sale el error del `ctx`, sin `ErrUnavailable`. El mensaje lleva lo que dice la
orden, con el token tachado.

## Reglas al añadir una llamada

- **Va por `client.issue`, `client.kanban` o `client.call`**, nunca con un `proc.Cmd` lanzado aparte: así
  lleva el entorno, el plazo y los errores de todas.
- **Si a la orden le falta algo genérico, se amplía la orden**; si solo vale para la SF, se resuelve en
  el Engine (ADR-08 de [`comun/ADR.md`](../../comun/ADR.md)).
- **Un error que se decide por el mensaje depende del contrato de la orden**: si se cambia un mensaje
  en `github/`, se mira `classify`.
- **Un valor que el código no encuentra en lo que ya tiene (una columna que no está en `b.Columns`) es
  `*PermanentError` 422 sin lanzar nada**, nunca `*BoardGoneError` (ADR-10).
- **Un error de infraestructura se envuelve con `ErrUnavailable`** (ADR-04): sin él, con el issue
  elegido, acaba como fallo de la vuelta.

## El tablero

`Board` es el número del proyecto y el id de la opción de `Status` de cada columna, por nombre.

- **El paquete no sabe cómo se llama el tablero ni sus columnas**: `EnsureBoard(ctx, title, view,
  columns)` las recibe de `managers/issues` (ver [issues](../../managers/issues/issues.md)). Qué hace
  con el proyecto, qué columnas borra y cuál es ambiguo lo decide `ensure`
  ([`github-kanban.sh`](../../../github/github-kanban.md#ensure)).
- **Las columnas se mandan siempre con su color**, así que `ensure` repone el de las que ya existen.
- **Las mayúsculas**: `ensure` conserva el nombre de una columna que ya estaba con otras, y el
  adaptador da en `Board.Columns` y en `Card.Column` el nombre pedido.
- **`Cards`** da solo los issues del repositorio. Con el proyecto o el campo `Status` borrados,
  `items` sale con 3 y es `*BoardGoneError`.
- **`Move` a una columna que no está en `b.Columns` no llama a GitHub** (ADR-10). A una columna o un
  proyecto que ya no existen en GitHub da `*BoardGoneError`; con un issue que no existe,
  `*PermanentError` 404.

## Retraso de las lecturas después de escribir

GitHub tarda en enseñar lo que se acaba de escribir: hasta 5 s en `OpenIssues` (un issue recién creado
no sale) y hasta 3 s en `Cards` (el issue status o la columna recién puestos salen con el valor viejo),
medido mirando cada 2 s, así que son cotas por arriba. `list --label` también va con retraso: justo tras
`AddLabel`, `RemoveLabelEverywhere` puede no ver el issue.

- **Nada del paquete da por hecho que una lectura ve la escritura de justo antes** (ADR-16). No espera
  ni reintenta por esto: lo trata `factory`.
- **Entre vueltas, `Run` espera 20 s** tras una vuelta que ha trabajado (ADR-01 de
  `factory/bucle/ADR.md`), así que la vuelta siguiente lee el tablero, los issues y los comentarios con
  las escrituras de la anterior ya a la vista. Si se baja de 5 s, vuelven los falsos (una tarjeta
  recién pasada a Pendiente leída aún en Respondido da un «Respuesta no recogida»).
- **Dentro de una vuelta nada espera**: lo que se lee justo después de escribir en la misma vuelta
  puede salir viejo. Código nuevo de la vuelta no decide nada con una lectura de lo que la misma
  vuelta acaba de escribir. Los casos que hay están vistos:
  - El `entrada.json` del agente de fase lee los comentarios segundos después de publicar `### Fase`
    y puede no traerlo: no importa, porque el agente recibe la fase y el motivo en la entrada.
  - `Publish` de `managers/issues` lee los comentarios para no duplicar solo al repetir, y antes de
    repetir `infra` ya ha esperado al menos 1 min (ADR-05 de `managers/issues/ADR.md`).

## Sin comprobar

- A través del adaptador, contra GitHub: el corte por exceso de peticiones, un 403 y un tablero
  ambiguo.
- Repositorios y proyectos de **organización**: no había ninguna con la que probar.
