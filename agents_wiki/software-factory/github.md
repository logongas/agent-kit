---
type: tecnico
title: El cliente de GitHub (paquete github)
description: Qué hay que respetar al añadir llamadas a GitHub (GraphQL por client.query, errores por classify, ErrUnavailable, sin estado de cupo, el token solo en el transporte y su host, plazo por petición), cómo se comportan de verdad go-github v93, githubv4 y la API, qué queda por comprobar contra GitHub y cómo se prueba con httptest.
tags: []
sources:
  - resource: /software-factory/engine/internal/github/
  - resource: /agents_plans/2026-12-03-software-factory-go/arquitectura.md
  - resource: /agents_plans/2026-12-03-software-factory-go/task/task16.md
  - resource: /agents_plans/2026-12-03-software-factory-go/task/task18.md
  - resource: ADR.md
---

# El cliente de GitHub (paquete github)

Qué hace el paquete y en qué clases quedan sus errores está en arquitectura §3.10, §7 y §9, en
[`doc.go`](/software-factory/engine/internal/github/doc.go) y en el comentario de `Client` en
[`github.go`](/software-factory/engine/internal/github/github.go). Aquí va lo que no se ve ahí.

## Reglas al añadir una llamada

- **Toda llamada GraphQL pasa por `client.query`**, y toda mutación por un `client.mutate` igual
  (tarea 18); nunca se llama a `c.gql` directamente. githubv4 solo no deja saber el código HTTP ni
  el `type` de los errores, y sin eso un error del tablero o un cupo agotado se clasificaría mal
  (ADR-66 de [ADR.md](ADR.md)). Con error no se usan los datos parciales de la respuesta.
- **Todo error REST pasa por `classify`** antes de salir del paquete, con `board` a `true` si la
  petición es del tablero. Los 404 que no son error (`BranchExists`, `Permission`) se tratan
  **antes** de `classify` (arquitectura §3.10).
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

## Cómo se comportan de verdad las bibliotecas y la API

- **go-github v93**:
  - Sin `WithDisableRateLimitCheck`, tras una respuesta con `X-RateLimit-Remaining: 0` corta las
    peticiones siguientes con su propio `*RateLimitError`, y mientras dura un `Retry-After`, con
    `*AbuseRateLimitError`, sin salir a la red.
  - `*RateLimitError` y `*AbuseRateLimitError` de go-github no son `*ErrorResponse`: `classify`
    los toma como infraestructura.
  - `ErrorResponse.Response.Request` es la petición que llegó al transporte: si llevara el token,
    el error también. Por eso el transporte pone el token en una copia.
- **shurcooL/githubv4 (shurcooL/graphql)**: con una respuesta que no es 200 da
  `non-200 OK status code: …` como un error de texto, sin tipo ni código. Con 200 decodifica de
  cada error solo `message` y `locations`: el `type` se pierde.
- **`net/http`**: `http.Client` quita `Authorization` al seguir un redirect a otro host, pero no ve
  la que pone el transporte después. El error de `http.Client.Timeout` cumple
  `errors.Is(err, context.DeadlineExceeded)`.
- **GitHub** corta en su lado las peticiones que pasan de 10 s.

## Por comprobar contra GitHub (tareas 18 y 19)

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
- La constante con el token de prueba tiene que ser de poca entropía: `gosec` G101 salta con una
  como `ghp_tokenDePrueba1234567890` (ver [compilar y probar](compilar-y-probar.md#trampas-de-golangci-lint-v2-215)).
