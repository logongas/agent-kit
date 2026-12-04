---
type: tecnico
title: El cliente de GitHub (paquete github)
description: Qué hay que respetar al añadir llamadas a GitHub (GraphQL por client.query, errores por classify, 404 que no son error, ErrUnavailable, sin estado de cupo, el token solo en el transporte y su host, plazo por petición, nombres escapados en la ruta, nada de GetBranch), cómo se comportan de verdad go-github v93, githubv4 y la API (bloqueos, issue status, permisos), qué queda por comprobar y cómo se prueba con httptest y respuestas grabadas.
tags: []
sources:
  - resource: /software-factory/engine/internal/github/
  - resource: /agents_plans/2026-12-03-software-factory-go/arquitectura.md
  - resource: /agents_plans/2026-12-03-software-factory-go/task/task16.md
  - resource: /agents_plans/2026-12-03-software-factory-go/task/task17.md
  - resource: /agents_plans/2026-12-03-software-factory-go/task/task18.md
  - resource: ADR.md
---

# El cliente de GitHub (paquete github)

Qué hace el paquete y en qué clases quedan sus errores está en arquitectura §3.10, §7 y §9, en
[`doc.go`](/software-factory/engine/internal/github/doc.go) y en los comentarios de `Client` en
[`github.go`](/software-factory/engine/internal/github/github.go). Aquí va lo que no se ve ahí.

## Reglas al añadir una llamada

- **Toda llamada GraphQL pasa por `client.query`**, y toda mutación por un `client.mutate` igual
  (tarea 18); nunca se llama a `c.gql` directamente. githubv4 solo no deja saber el código HTTP ni
  el `type` de los errores, y sin eso un error del tablero o un cupo agotado se clasificaría mal
  (ADR-66 de [ADR.md](ADR.md)). Con error no se usan los datos parciales de la respuesta.
- **Todo error REST pasa por `classify`** antes de salir del paquete, con `board` a `true` si la
  petición es del tablero.
- **Un 404 que no es error se mira con `isNotFound` antes de `classify`**: después ya es
  `*PermanentError`. Hoy son cuatro: `Permission` (`none`), `BranchExists` (`false`),
  `RemoveLabel` (el issue no tiene la etiqueta) y `EnsureLabel` (la etiqueta no existe y se crea).
  Los dos primeros vienen de arquitectura §3.10; los otros dos, de la tarea 17.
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
  la red (ADR-67). Nunca se usa la consulta `rateLimit`; para medir el cupo a mano,
  `GET /rate_limit`, que no lo gasta.
- **El token solo vive en `rateTransport`** y solo va al host de la primera petición: un redirect a
  otro host sale sin `Authorization` (ADR-70). Un cliente o transporte nuevo del paquete usa el
  mismo `rateTransport`, nunca otra forma de poner la cabecera.
- **El plazo de cada petición va en el `http.Client`** (60 s, ADR-68), no en el ctx. Su error
  cumple `errors.Is(err, context.DeadlineExceeded)`: para saber si es la parada se mira el
  `ctx.Err()` propio, nunca el error.
- **Una escritura que no cambia nada no se manda**: `EnsureLabel` no toca una etiqueta que ya
  tiene el color (ADR-73).
- **Un autor que llega sin login es `ghost`**, nunca la cadena vacía (ADR-74).
- **Para un puntero a un valor, `new(valor)`**, no `gogithub.Ptr`: está obsoleto y el analizador
  `inline` de govet avisa.

## Cómo se comportan de verdad las bibliotecas y la API

Lo de GitHub se midió con GET contra prueba-bucle-ralph el 2026-12-04 (tarea 17, «Resultado»).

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
- **shurcooL/githubv4 (shurcooL/graphql)**: con una respuesta que no es 200 da
  `non-200 OK status code: …` como un error de texto, sin tipo ni código. Con 200 decodifica de
  cada error solo `message` y `locations`: el `type` se pierde.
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
    o `Not planned`/`not_planned`), pero como go-github no lo expone, `Card.IssueStatus` sale de
    la consulta GraphQL de tarjetas (tarea 18).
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

## Por comprobar contra GitHub (tareas 18 y 19)

- El nombre del campo GraphQL del issue status (`status { name }`): no se ha consultado porque
  GraphQL va por POST.
- Si el error de una opción de `Status` que no existe llega con `type: UNPROCESSABLE` o sin
  `type`. Sin `type` sería infraestructura, no `*BoardGoneError`, y `boardOp` no rehará el
  tablero.
- Con `board`, cualquier `NOT_FOUND` es `*BoardGoneError`: también el de un `issueNodeID` que ya
  no existe (por ejemplo en `AddCard`).
- Que cada struct de consulta decodifica la respuesta real: un 200 sin `errors` que no se puede
  decodificar queda como infraestructura y se reintentaría para siempre.

## Pruebas

- Con `httptest.Server` y `newWithURLs`, que apunta los dos clientes a sus URL; no se mockea
  go-github ni githubv4. Las órdenes, en [compilar y probar](compilar-y-probar.md). El plazo se
  prueba pasando a `newWithURLs` uno de milisegundos, nunca esperando los 60 s.
- Las respuestas de `testdata/` son **reales**: se graban con GET (`gh api`, nunca una escritura)
  contra prueba-bucle-ralph y se sanean antes de guardarlas (logins `autora` y `duena`, id
  `1001`). Un caso que no hay en ese repositorio se saca de una grabada cambiándole campos, no se
  escribe entero a mano. El repositorio no tiene pull requests: que `OpenIssues` las quite solo se
  prueba así.
- Las pruebas comprueban las peticiones que llegan (método, ruta escapada, query y cuerpo), no
  solo el resultado: así fallan si se quita un `PathEscape` (`TestLabelNameEscaped`, con
  `50% #1?`) o si `RemoveLabelEverywhere` borra antes de leer la última página.
- El dueño del repositorio de prueba es `dueño`, no ASCII. Por lo de `net/url`, no hay caso de
  prueba con `/` en un nombre de etiqueta.
- La constante con el token de prueba tiene que ser de poca entropía: `gosec` G101 salta con una
  como `ghp_tokenDePrueba1234567890` (ver [compilar y probar](compilar-y-probar.md#trampas-de-golangci-lint-v2-215)).
