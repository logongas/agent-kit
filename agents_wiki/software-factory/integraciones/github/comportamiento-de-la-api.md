---
description: "Cómo se comportan de verdad go-github v93, shurcooL/githubv4, net/http, net/url y la API de GitHub, medido contra prueba-bucle-ralph (cupo y errores de go-github, tipos que githubv4 no trae, bloqueos, issue status y planningStatuses, errores GraphQL con 200 y NOT_FOUND, VALIDATION, mutaciones del tablero, sincronización del proyecto, token OAuth de gh, ids de nodo, permisos, GetRef)."
---

# Cómo se comportan de verdad las bibliotecas y la API de GitHub

Lo medido sobre go-github, githubv4 y la API de GitHub para el paquete `github` (las reglas que de
ello salen están en [github.md](/agents_wiki/software-factory/integraciones/github/github.md)).

## Cómo se comportan de verdad las bibliotecas y la API

Lo de GitHub se midió contra prueba-bucle-ralph: con lecturas, y con escrituras en la prueba e2e
(2026-12-05).

- **go-github v93**:
  - Sin `WithDisableRateLimitCheck`, tras una respuesta con `X-RateLimit-Remaining: 0` corta las
    peticiones siguientes con su propio `*RateLimitError`, y mientras dura un `Retry-After`, con
    `*AbuseRateLimitError`, sin salir a la red.
  - `*RateLimitError` y `*AbuseRateLimitError` de go-github no son `*ErrorResponse`: `classify`
    los toma como infraestructura.
  - `ErrorResponse.Response.Request` es la petición que llegó al transporte: si llevara el token,
    el error también. Por eso el transporte pone el token en una copia.
  - `Repositories.GetBranch` llama a `Transport.RoundTrip` directamente, sin el `http.Client`, y
    da sus 404 y 422 como `fmt.Errorf("unexpected status code…")`.
  - `IssueListByRepoOptions` lleva a la vez `ListCursorOptions` y `ListOptions`: `opts.Page` es
    ambiguo y no compila; se pone el `ListOptions` entero.
  - El filtro `Labels` se manda como `labels=a,b`, separado por comas: una etiqueta con coma no
    se puede filtrar.
  - La primera página sale sin `page` en la query.
  - `github.Issue` no tiene campo para el issue status.
- **shurcooL/githubv4 (shurcooL/graphql)**:
  - Con una respuesta que no es 200 da `non-200 OK status code: …` como un error de texto, sin
    tipo ni código. Con 200 decodifica de cada error solo `message` y `locations`: el `type` se
    pierde.
  - Trae generados `AddProjectV2ItemByIdInput`, `UpdateProjectV2ItemFieldValueInput`,
    `ProjectV2FieldValue`, `CreateProjectV2Input` y `LinkProjectV2ToRepositoryInput`, pero no
    `SetIssueStatusInput` ni `CreateProjectV2ViewInput`. En el esquema de GitHub
    `SetIssueStatusInput` lleva `issueId: ID!` y `statusId: ID!` (y `clientMutationId` y
    `duplicateIssueId`, opcionales).
  - `ProjectV2SingleSelectFieldOptionInput` no tiene `id`, aunque el esquema de GitHub lo admite
    (`id: String`, opcional).
- **`net/http`**: `http.Client` quita `Authorization` al seguir un redirect a otro host, pero no ve
  la que pone el transporte después. El error de `http.Client.Timeout` cumple
  `errors.Is(err, context.DeadlineExceeded)`.
- **`net/url`**: si la ruta lleva un carácter no ASCII sin escapar (el dueño `dueño` de las
  pruebas), el `RawPath` no es válido y un `%2F` se pierde aunque se haya usado `PathEscape`.
- **GitHub**:
  - Corta en su lado las peticiones que pasan de 10 s.
  - **Bloqueos**: `issue_dependencies_summary.blocked_by` cuenta solo los bloqueos **abiertos**;
    `total_blocked_by` cuenta también los cerrados. Un issue bloqueado solo por uno ya cerrado da
    `blocked_by: 0`. Llega en `GET /issues` y en `GET /issues/{n}`.
  - **Issue status**: REST sí lo manda (`"status": {"name": "Done", "category": "completed"}`,
    o `Not planned`/`not_planned`), pero go-github no lo expone, así que se lee por GraphQL. Ahí
    es `Issue.status { name }`, de tipo `PlanningStatus`, `null` si el issue no tiene.
  - **`planningStatuses`** del repositorio de pruebas: Backlog, Todo, In progress, In review,
    Done, Not planned y Duplicate, cada uno con un id `IS_…` propio del repositorio. Por eso
    `SetIssueStatus` los lee en cada llamada, en la misma consulta que el issue.
  - **Errores GraphQL**: llegan con HTTP 200 y `type: NOT_FOUND` los de `projectV2(number:)` de
    un proyecto que no existe, `projectV2 { field(name:) }` de un campo que no existe,
    `node(id:)` de un id que no existe e `issue(number:)` de un issue que no existe. También el de
    `addProjectV2ItemById` con un issue que no existe y el de `updateProjectV2ItemFieldValue` con un
    item borrado («Could not resolve to a node with the global id of …»): con `board` son
    `*BoardGoneError`, aunque el tablero esté bien (ADR-01).
  - **`VALIDATION`**: `updateProjectV2ItemFieldValue` con un id de opción que no es del campo, sea
    ajena o una borrada de verdad, da HTTP 200 con `type: VALIDATION`, «The single select option Id
    does not belong to the field». No es `UNPROCESSABLE`.
  - **Mutaciones del tablero**: `createProjectV2`, `linkProjectV2ToRepository`,
    `updateProjectV2Field`, `createProjectV2View`, `addProjectV2ItemById`,
    `updateProjectV2ItemFieldValue` y `setIssueStatus` funcionan y sus respuestas se decodifican
    con las structs del paquete. `updateProjectV2Field` conserva el id y las tarjetas de cada
    opción que se manda con su `id`, crea las que van sin él y borra las demás, también las de
    serie de un proyecto nuevo. `addProjectV2ItemById` de un issue que ya tiene tarjeta devuelve el
    mismo item.
  - **`projectsV2(query:)`** es una búsqueda: casa trozos del título, no distingue mayúsculas y
    acepta `is:open` e `is:closed`.
  - **Un proyecto borrado** pedido con `nodes(ids:)` llega como `null`, sin error.
  - **Sincronización del proyecto con el issue status**: no se puede leer ni cambiar por la API.
    `UpdateProjectV2Input` solo admite `title`, `shortDescription`, `readme`, `closed` y `public`;
    los workflows del proyecto se leen (`name`, `enabled`) pero solo se pueden borrar, y ninguno es
    esa sincronización. `EnsureBoard` no la toca: la apaga la persona a mano en la web al preparar
    el tablero (decisión de la persona; lo dice el
    [detalles del Engine](/software-factory/DETALLES.md#qué-hace-al-arrancar)).
  - **Cupo**: `Cards` gastó 3 puntos de GraphQL con 22 tarjetas en una página, según
    `X-RateLimit-Remaining`. `GET /rate_limit`, antes y después, dio el mismo número: no refleja el
    gasto al momento.
  - **Token OAuth de `gh`** (`gh auth token`, `gho_…`): GitHub le manda `X-OAuth-Scopes` como a uno
    clásico, así que `Account` ve sus scopes y sirve para Projects v2 de una cuenta de usuario. Un
    token de permisos finos no manda esa cabecera.
  - **Ids de nodo** de proyecto, campo e item (`PVT_…`, `PVTSSF_…`, `PVTI_…`): llevan dentro el id
    numérico de la cuenta dueña. Por eso se sanean en `testdata/`.
  - **Lo que no da error**: `fieldValueByName(name:)` con un campo que no existe da `null`, y un
    `node(id:)` de otro tipo pedido con `... on IssueComment` llega como `{}` (`Editors` da una
    lista vacía).
  - `userContentEdits` da una entrada por edición: la misma cuenta se repite.
  - **Permisos** (`GET /collaborators/{login}/permission`):
    - `permission` llega ya reducido a `admin`, `write`, `read` o `none`; el rol fino va en
      `role_name`.
    - El 404 («x is not a user») solo sale con una cuenta que no existe.
    - `ghost`, o una cuenta sin ninguna relación con el repositorio, da **200 con `read`** en un
      repositorio público, no 404. Para la fábrica da igual, porque ninguna de las dos
      tiene `write`.
  - `GET /git/ref/heads/<rama>` busca la rama exacta: `heads/issue-1` da 404 aunque exista
    `issue-12`.
