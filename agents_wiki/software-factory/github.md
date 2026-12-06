---
description: Qué hay que respetar al añadir llamadas a GitHub (GraphQL por client.query y client.mutate, tipos de $input, etiquetas de shurcooL, graphQLInt, errores por classify, 404 que no son error, ErrUnavailable, sin estado de cupo, el token solo en el transporte y su host, plazo por petición, nombres escapados en la ruta, nada de GetBranch) y al tocar EnsureBoard, el retraso de las lecturas tras escribir (entre vueltas y dentro de una vuelta, con los casos vistos y el riesgo de dos EnsureBoard seguidos), cómo se comportan de verdad go-github v93, githubv4 y la API (bloqueos, issue status, permisos, errores GraphQL con 200, VALIDATION, mutaciones del tablero, cupo), y cómo se prueba con httptest, respuestas grabadas, la prueba e2e del paquete contra GitHub y la e2e del Engine (la orden con -timeout 90m, lo que necesita, lo que deja, el SIGTERM por el contexto, el plazo que descuenta Grace y la limpieza, gh por depguard y lo medido).
---

# El cliente de GitHub (paquete github)

Qué hace el paquete y en qué clases quedan sus errores está en arquitectura §3.10, §7 y §9, en
[`doc.go`](/software-factory/engine/internal/github/doc.go) y en los comentarios de `Client` en
[`github.go`](/software-factory/engine/internal/github/github.go). Aquí va lo que no se ve ahí.

## Reglas al añadir una llamada

- **Toda consulta GraphQL pasa por `client.query` y toda mutación por `client.mutate`**; nunca se
  llama a `c.gql` directamente. githubv4 solo no deja saber el código HTTP ni el `type` de los
  errores, y sin eso un error del tablero o un cupo agotado se clasificaría mal (ADR-66 de
  [ADR.md](ADR.md)). Con error no se usan los datos parciales de la respuesta.
- **El tipo Go del `input` de una mutación se llama exactamente como el tipo GraphQL y está
  exportado**: shurcooL/graphql escribe el tipo de `$input` con `reflect.Type.Name()`. Se usa el de
  githubv4 si lo trae generado; si no (como `SetIssueStatusInput`), se declara en el paquete con
  ese nombre. Un tipo sin exportar daría `$input:setIssueStatusInput!` y GitHub no lo conoce.
- **Un campo que shurcooL no pasa bien a camelCase lleva su etiqueta `graphql:"…"`**: shurcooL
  cambia las mayúsculas con sus propias reglas de siglas, y `ProjectV2Item` saldría
  `projectV2item`; por eso lleva `graphql:"projectV2Item"`. Antes de dar por buena una consulta
  nueva se mira el texto que manda (las pruebas lo comprueban, ver [Pruebas](#pruebas)).
- **Un `int` que va a una variable `githubv4.Int` pasa por `graphQLInt`**: `githubv4.Int` es de
  32 bits y gosec G115 avisa de la conversión directa.
- **Una consulta del tablero que lea la columna pide también `field(name: "Status")`**:
  `fieldValueByName` no ve un campo `Status` borrado (ADR-75).
- **Un valor que el código no encuentra en lo que ya tiene (una columna que no está en `b.Options`,
  un issue status que no está en `planningStatuses`) es `*PermanentError` 422 sin llamar**, nunca
  `*BoardGoneError` (ADR-76).
- **Una lista GraphQL pagina con su propio bucle**, con `pageInfo` y el cursor en `after`, sin
  genérico (ADR-77). Los items del tablero se leen siempre con `boardItems`, no con otro bucle.
- **Todo error REST pasa por `classify`** antes de salir del paquete, con `board` a `true` si la
  petición es del tablero. En GraphQL, `VALIDATION` cuenta como 422 igual que `UNPROCESSABLE`
  (ADR-66, arquitectura §3.10): una mutación del tablero que GitHub rechace por un id de opción
  da `*BoardGoneError`.
- **Un 404 que no es error se mira con `isNotFound` antes de `classify`**: después ya es
  `*PermanentError`. Hoy son cuatro: `Permission` (`none`), `BranchExists` (`false`),
  `RemoveLabel` (el issue no tiene la etiqueta) y `EnsureLabel` (la etiqueta no existe y se crea).
  Los dos primeros vienen de arquitectura §3.10; los otros dos, de lo medido contra GitHub.
- **Un nombre que va en la ruta se escapa con `url.PathEscape`** si go-github no lo hace.
  `GetLabel`, `UpdateLabel` y `RemoveLabelForIssue` de go-github v93 meten el nombre de la
  etiqueta tal cual: con un `%` sale `invalid URL escape`, que `classify` toma por infraestructura
  y se reintentaría siempre, y `#`, `?` o `/` cortan la ruta. Un espacio o una ñ no rompen nada.
  Antes de usar otra llamada de go-github con un nombre en la ruta, se mira en su código si lo
  escapa.
- **Nunca `Repositories.GetBranch`**: se salta el `http.Client` y su plazo, y sus 404 no son
  `*ErrorResponse`. Las ramas se miran con `Git.GetRef("heads/"+rama)` (ADR-71).
- **Una lista paginada se lee entera antes de escribir sobre ella**, y toda lista REST pagina con
  `allPages` (ADR-72).
- **Un error de infraestructura nuevo se envuelve con `ErrUnavailable`**: sin él, `factory` no lo
  reconoce y, con el issue elegido, acaba como fallo de la vuelta (ADR-69). Es un centinela para
  reconocer la lista cerrada de arquitectura §7, no una clase nueva.
- **El cliente no guarda el cupo** (arquitectura §3.10). go-github va siempre con
  `WithDisableRateLimitCheck`: sin ella guarda el cupo por su cuenta y corta peticiones sin salir a
  la red (ADR-67). Nunca se usa la consulta `rateLimit`. Lo que gasta una llamada se mide con
  `X-RateLimit-Remaining` de sus propias respuestas, antes y después; `GET /rate_limit` no gasta
  cupo, pero no refleja el gasto al momento y daría 0 puntos.
- **El token solo vive en `rateTransport`** y solo va al host de la primera petición: un redirect a
  otro host sale sin `Authorization` (ADR-70). Un cliente o transporte nuevo del paquete usa el
  mismo `rateTransport`, nunca otra forma de poner la cabecera.
- **El plazo de cada petición va en el `http.Client`** (60 s, ADR-68), no en el ctx. Su error
  cumple `errors.Is(err, context.DeadlineExceeded)`: para saber si es la parada se mira el
  `ctx.Err()` propio, nunca el error.
- **Una escritura que no cambia nada no se manda**: `EnsureLabel` no toca una etiqueta que ya
  tiene el color (ADR-73), y `SetIssueStatus` no escribe si el issue ya tiene ese status
  (especificación §7, «solo si cambia»).
- **Un autor que llega sin login es `ghost`**, nunca la cadena vacía (ADR-74).
- **Para un puntero a un valor, `new(valor)`**, no `gogithub.Ptr`: está obsoleto y el analizador
  `inline` de govet avisa.

## Reglas al tocar `EnsureBoard`

Qué hace con el tablero lo cuenta el [README del Engine](/software-factory/README.md#qué-hace-al-arrancar)
(paso 4) y cómo, `EnsureBoard` en
[`ensureboard.go`](/software-factory/engine/internal/github/ensureboard.go); por qué se hace así,
ADR-79 a ADR-81.

- **El tablero se busca recorriendo todos los proyectos de la cuenta**, nunca con
  `projectsV2(query:)`, que es una búsqueda por trozos del título y puede no ver un proyecto recién
  creado (ADR-79).
- **Se crea sin `repositoryId` y se enlaza aparte**: con `repositoryId`, un reintento tras una
  respuesta perdida deja dos proyectos enlazados y `ErrAmbiguousBoard` para siempre (ADR-79).
- **`ErrAmbiguousBoard` sale sin escribir nada**: con varios proyectos con el nombre y ninguno o
  más de uno enlazado. Con uno solo, se usa aunque no esté enlazado.
- **Los proyectos cerrados se adoptan** como los abiertos (decisión de la persona, ADR-79).
- **Las opciones en uso se miran por `optionId` en todas las tarjetas**, de cualquier repositorio y
  también las que no son issues, sin filtrar como `Cards`: `updateProjectV2Field` borra toda opción
  cuyo id no va en la lista, y la tarjeta que la usaba se queda sin columna (ADR-80).
- **Las opciones van siempre con su `id`** en `UpdateProjectV2FieldInput`, la del paquete: la de
  githubv4 (`ProjectV2SingleSelectFieldOptionInput`) no lo tiene y GitHub las crearía de nuevo.
  `CreateProjectV2ViewInput` también es del paquete, porque githubv4 no la trae (ADR-80).
- **Los proyectos se leen con `fields(first: 100)`**, no con `field(name: "Status")`: un proyecto
  sin `Status` daría `NOT_FOUND` en toda la consulta, también al leer los demás (ADR-81).
- **Un proyecto que llega como `null`** en `nodes(ids:)` se ha borrado después de buscarlo: se
  salta, y si no queda ninguno es `*BoardGoneError` (ADR-81).
- **Buscar y crear van sin `board`; leer los elegidos y lo que se hace sobre el tablero, con
  `board`** (ADR-81).

## Retraso de las lecturas después de escribir

GitHub tarda en enseñar lo que se acaba de escribir: medido en la e2e, hasta 5 s en `OpenIssues`
(un issue recién creado no sale) y hasta 3 s en `Cards` (el issue status o la columna recién puestos
salen con el valor viejo). La prueba mira cada 2 s, así que son cotas por arriba.

- **Nada del paquete da por hecho que una lectura ve la escritura de justo antes.** El paquete no
  espera ni reintenta por esto: lo trata `factory`.
- **Entre vueltas, `Run` espera 20 s** tras una vuelta que ha trabajado (ADR-106 de
  [ADR.md](ADR.md)), así que la vuelta siguiente lee el tablero, los issues y los comentarios con
  las escrituras de la anterior ya a la vista. Si se baja de 5 s, vuelven los falsos (una tarjeta
  recién pasada a Pendiente leída aún en Respondido da un «Respuesta no recogida»).
- **Dentro de una vuelta nada espera**: lo que se lee justo después de escribir en la misma vuelta
  puede salir viejo. Código nuevo de la vuelta no decide nada con una lectura de lo que la misma
  vuelta acaba de escribir. Los casos que hay están vistos:
  - Un `EnsureBoard` de `boardOp` justo después de un `SetColumn` puede leer la tarjeta en su
    columna de antes, pero no puede borrar la opción a la que la ha movido el Engine: solo borra
    opciones que sobran, y el Engine solo mueve a columnas de `columns(brain)` (ADR-80).
  - Si la persona borra el proyecto, el `EnsureBoard` de `boardOp` crea uno sin tarjetas y el item
    leído al elegir ya no vale: `move` pide otra vez la tarjeta a `AddCard` (ADR-115).
  - Riesgo conocido, sin medir: dos `EnsureBoard` por `BoardGone` seguidos en la misma vuelta, si
    la segunda lectura no ve la opción de `Status` que creó la primera, la crearían otra vez con otro
    id y la tarjeta recién movida perdería la columna (ADR-115).
  - El `entrada.json` del agente de fase lee los comentarios segundos después de publicar `### Fase`
    y puede no traerlo: no importa, porque el agente recibe la fase y el motivo en la entrada.
  - `publish` lee los comentarios para no duplicar solo al repetir, y antes de repetir `infra` ya ha
    esperado al menos 1 min (ADR-116).
- Una prueba contra GitHub que lea lo que acaba de escribir repite la lectura hasta verlo (ADR-82).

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
    `*BoardGoneError`, aunque el tablero esté bien (ADR-66).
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
    [README del Engine](/software-factory/README.md#qué-hace-al-arrancar)).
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
      repositorio público, no 404. Arquitectura §3.10 dice que el 404 es de una cuenta «sin
      relación o borrada»: lo medido es esto. Para la fábrica da igual, porque ninguna de las dos
      tiene `write`.
  - `GET /git/ref/heads/<rama>` busca la rama exacta: `heads/issue-1` da 404 aunque exista
    `issue-12`.

## Sin comprobar

- Repositorios y proyectos de **organización**: no había ninguna con la que probar.

## Pruebas

- Con `httptest.Server` y `newWithURLs`, que apunta los dos clientes a sus URL; no se mockea
  go-github ni githubv4. Las órdenes, en [compilar y probar](compilar-y-probar.md). El plazo se
  prueba pasando a `newWithURLs` uno de milisegundos, nunca esperando los 60 s.
- Las respuestas de `testdata/` son **reales**: se graban con lecturas (`gh api` con GET o
  `gh api graphql` con una `query`, nunca una escritura) contra prueba-bucle-ralph y se sanean
  antes de guardarlas (logins `autora` y `duena`, id `1001`, repositorio `dueño/repo`, ids de nodo
  `PVT_tablero`, `PVTSSF_status` y `PVTI_tablero_…`). Un caso que no hay en ese repositorio se saca
  de una grabada cambiándole campos, no se escribe entero a mano. El repositorio no tiene pull
  requests: que `OpenIssues` las quite solo se prueba así.
- **Una grabación GraphQL usa las claves de la consulta del código, sin alias**: si se graba con
  `gh api graphql` y un alias (`status: fieldValueByName(…)`), la clave no es la del campo del
  struct y la prueba ya no lee lo que leería con la respuesta de GitHub. En `cards-*.json` la
  clave del valor es `fieldValueByName`. Las respuestas de las mutaciones no se graban (sería
  escribir en GitHub): se escriben a mano en las pruebas, y que se decodifican las reales lo
  comprueba la e2e.
- Las pruebas comprueban las peticiones que llegan (método, ruta escapada, query y cuerpo; en
  GraphQL, el texto de la consulta y las variables), no solo el resultado: así fallan si se quita
  un `PathEscape` (`TestLabelNameEscaped`, con `50% #1?`), si `RemoveLabelEverywhere` borra antes
  de leer la última página o si shurcooL cambia el nombre de un campo.
- El dueño del repositorio de prueba es `dueño`, no ASCII. Por lo de `net/url`, no hay caso de
  prueba con `/` en un nombre de etiqueta.
- La constante con el token de prueba tiene que ser de poca entropía: `gosec` G101 salta con una
  como `ghp_tokenDePrueba1234567890` (ver [compilar y probar](compilar-y-probar.md#trampas-de-golangci-lint-v2-215)).

## Prueba contra GitHub (e2e)

[`e2e_test.go`](/software-factory/engine/internal/github/e2e_test.go) lleva `//go:build e2e`: ni
`go test ./...` ni `golangci-lint run` la ven sin la etiqueta. Qué escribe y por qué así, en su
comentario y en ADR-82.

- **Solo la lanza la persona**, porque escribe en GitHub. Desde `/software-factory/`:

  ```bash
  SF_E2E_CONFIG=$HOME/factorias/prueba-bucle-ralph.json go test -tags e2e -count=1 -v ./engine/internal/github/...
  ```

- **`SF_E2E_CONFIG`** es un JSON de factoría completo, el que lee `config.Load` (con todos los
  obligatorios; ver [configuración](configuracion.md)), aunque la prueba solo usa `repositorio`,
  `token` y `rama`. Sin la variable, la prueba se salta.
- **El token** tiene que mandar `X-OAuth-Scopes` con `repo`, `project` y `workflow`: uno clásico o
  el de `gh auth token`, no uno de permisos finos.
- **Antes de lanzarla**: ni un Engine ni la fábrica de bash en marcha sobre el repositorio, ningún
  issue `[e2e:` abierto ni proyecto `[e2e:github]` de antes, y el workflow Auto-add del tablero
  apagado (si un issue nuevo ya tiene tarjeta, la prueba para).
- **Al acabar** deja los dos issues `[e2e:github] <RUN> …` cerrados como not planned, con su
  tarjeta en Hecho, y borra el proyecto de usar y tirar `[e2e:github] <RUN>`. El tablero real queda
  igual, con dos tarjetas más en Hecho. Conviene comprobarlo después con lecturas.
- **Si se corta a mano** (Ctrl-C) antes de la limpieza, la prueba no recoge lo suyo: antes de
  volver a lanzarla hay que cerrar como not planned los issues `[e2e:` que queden abiertos, con su
  tarjeta en Hecho, y borrar a mano el proyecto `[e2e:github] <RUN>`.
- **En la salida**, las líneas «…: se ve tras Ns» dan el retraso de cada lectura, y la de `Cards`,
  los puntos gastados. «no se ve tras 30s» es un fallo de verdad.
- Para ver que compila sin lanzarla: `go vet -tags e2e ./engine/internal/github/...` y
  `golangci-lint run --build-tags e2e`.

## Prueba del Engine contra GitHub, sbx y Claude (e2e)

[`e2e_test.go`](/software-factory/engine/cmd/software-factory/e2e_test.go) (`TestE2E`, con
`//go:build e2e`) lleva una vuelta del Engine compilado, con GitHub, sbx y Claude de verdad, sobre
la factoría de `SF_E2E_CONFIG` (gasta cuota: dos sesiones, `decidir-fase` y Planeando). Por qué
compila el binario y por qué hace lo de la persona con `gh`, en ADR-152 y ADR-153 de
[ADR.md](ADR.md); por qué no borra el sandbox, en ADR-154. Las reglas de ADR-82 (issues propios,
parar si ya tiene tarjeta, leer repitiendo) valen también aquí.

- **Solo la lanza la persona**, desde `/software-factory/`:

  ```bash
  SF_E2E_CONFIG=$HOME/factorias/prueba-bucle-ralph.json go test -tags e2e -count=1 -v -timeout 90m ./engine/cmd/software-factory/...
  ```

  - **Siempre con `-timeout`**: sin él, `go test` corta a los 10 minutos y la vuelta con Claude no
    cabe. Corta sin pasar por los `t.Cleanup`.
  - **Con esa ruta y no con `./...`**: con `./...` correrían a la vez la e2e del paquete `github` y
    esta, contra el mismo repositorio y el mismo tablero.
- **Qué necesita**: `gh` en el `PATH` (la prueba lo lanza con `GH_TOKEN` puesto con el token de la
  configuración; ver ADR-153), el tablero ya creado por el Engine (si no hay exactamente uno de la
  cuenta dueña con el nombre del repositorio, la prueba falla y dice que se arranque antes el
  Engine), el workflow Auto-add del tablero apagado, ningún Engine en marcha sobre el repositorio
  y lo que necesita el Engine (sbx, el login de Claude).
- **Qué hace**: crea el issue `[e2e:engine] <RUN> …` con `### Planes` y una lista de un plan que
  aún no existe (`- [x] tareas.md`), para que la primera vuelta vaya a Planeando; lo mueve a
  Pendiente y espera a verlo allí; lanza `software-factory --config <F> --run-once -i <N>`, y
  comprueba la salida 0, el comentario `### Fase: Planeando` de la fábrica y su informe de vuelta
  (con SHA cortos sin comillas invertidas que son commits de `<rama de desarrollo>...issue-N`), que
  `issue-N` tiene commits y la telemetría (`decidir-fase` y `do-factory-fase-planeando` una vez
  cada una, y dos líneas de vuelta de tipo `normal`, `iniciada` y `bien`).
- **Al acabar**, también si falla, el `t.Cleanup` deja la tarjeta en Backlog, cierra el issue como
  not planned y borra la rama `issue-N`. El sandbox sigue vivo hasta que el Engine arranque otra
  vez (su limpieza lo borra; ADR-154), así que `sbx ls` lo enseña después de la prueba.
- **Si se mata con `kill`** no corre la limpieza: el issue `[e2e:engine]` hay que cerrarlo a mano
  como not planned y borrar su rama `issue-N`.
- **El Engine va en su propio grupo de procesos** (`proc`), y el Ctrl-C de la terminal no le llega:
  la prueba coge SIGINT y SIGTERM con `signal.NotifyContext` y los pasa por el contexto, con lo que
  `proc` manda SIGTERM al Engine y le da `engineGrace` (4 minutos: el `runGrace` de 1 minuto de
  sandbox, el `abandonLimit` de 2 de factory y margen) para parar limpio.
- **El plazo del contexto descuenta del `-timeout`** `engineGrace` y el plazo de la limpieza
  (`cleanupLimit`, 3 minutos), porque cuando vence el `-timeout` `go test` no corre los
  `t.Cleanup`. Un `-timeout` más corto que esos 7 minutos falla al empezar con un mensaje claro.
- **Regla de `depguard`**: las pruebas de `cmd/` no pueden importar go-github, githubv4 ni
  `os/exec`, así que hablan con GitHub por `gh` y lanzan procesos con `proc`.
- **Medido**: la vuelta del Engine entera tarda de 1 min 45 s a 2 min 25 s (`decidir-fase` unos
  7 u 8 s y Planeando de 1 min 7 s a 1 min 44 s), y la prueba entera de 119 a 158 s. GitHub enseñó
  la tarjeta en Pendiente al cabo de 1 s, y los comentarios ya estaban a la vista al salir el
  Engine.
- Para ver que compila sin lanzarla: `go vet -tags e2e ./engine/cmd/software-factory/...` y
  `golangci-lint run --build-tags e2e`.
