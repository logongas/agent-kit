---
type: tecnico
title: Tarea 16 · Paquete github (cliente y cupo)
description: Client con go-github y githubv4 sobre un rateTransport que pone el token, lee X-RateLimit y devuelve RateLimitError; clasificación de errores con PermanentError, BoardGoneError y ErrUnauthorized; Account con los scopes.
---

# Tarea 16 · Paquete `github`: cliente, cupo y cuenta

## Objetivo

Crear el cliente de GitHub (REST y GraphQL) con un solo transporte que tiene el token, reconoce el cupo agotado y lo convierte en un error tipado. También leer la cuenta del token y sus *scopes*.

## Depende de

Tarea 02.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): `Client` en `github.go`, implementada por `client`; `New` devuelve `Client` (`newWithURLs`, solo para las pruebas del paquete, devuelve `*client`). `Account`, `Issue`, `Board`... y los errores tipados son structs de datos, sin interfaz.

En `engine/internal/github/`. Es el único paquete con go-github (la última versión mayor al implementar) y `github.com/shurcooL/githubv4`.

```go
type client struct { rest *gogithub.Client; gql *githubv4.Client; repo config.Repo }
func New(token config.Secret, repo config.Repo) Client
func newWithURLs(token config.Secret, repo config.Repo, restURL, gqlURL string, timeout time.Duration) *client // para httptest

type Account struct{ Login string; ID int64; Name string; Scopes []string }
func (c *client) Account(ctx context.Context) (Account, error) // GET /user, cabecera X-OAuth-Scopes

type RateLimitError struct{ Reset time.Time }
func (e *RateLimitError) Error() string

// PermanentError is a GitHub error that repeating cannot fix (422, 404 of something that must exist).
type PermanentError struct{ Status int; Msg string }
func (e *PermanentError) Error() string

// BoardGoneError: the board, its Status field or one of its options no longer exists.
// factory rebuilds the board once (boardOp, tarea 25).
type BoardGoneError struct{ Msg string }
func (e *BoardGoneError) Error() string

// ErrUnauthorized: 401. Infraestructura (se reintenta), pero el log dice que el token no es válido.
var ErrUnauthorized = errors.New("token no válido")
```

- **`rateTransport`** (`http.RoundTripper`):
  - pone `Authorization: bearer <token>` (el token solo vive aquí);
  - no guarda el cupo entre llamadas: lo lee de la respuesta en curso;
  - convierte 403/429 con `X-RateLimit-Remaining: 0` o con `Retry-After` en `*RateLimitError`, con `Reset` sacado de la cabecera o de `Retry-After`;
  - nunca usa la consulta `rateLimit`.
- **Clasificación de errores** (arquitectura §3.10, decisión 20): el `rateTransport` y una función sin exportar `classify`, que usan todas las llamadas de las tareas 17-19, dejan cada error en una de tres clases:
  - `*RateLimitError`: esperar hasta `Reset`;
  - `*PermanentError`: 4xx que no son cupo ni 401 (un 422, un 404 de algo que debe existir). Es un fallo de la vuelta del issue (especificación §6.9);
  - el resto (5xx, red, 401) se devuelve envuelto sin tipo propio: es infraestructura. Un 401 se envuelve además con `ErrUnauthorized`, para que el log diga «token no válido».

  Además, `classify` admite que quien llama diga que la petición es **del tablero**: entonces un `NOT_FOUND` del proyecto o del campo `Status`, o un 422 por una opción de `Status` que ya no existe, es `*BoardGoneError` y no `*PermanentError` (no es culpa del issue; arquitectura §3.10, decisión 32). Lo usan las tareas 18 y 19.

  Los errores de GraphQL que llegan con HTTP 200 se clasifican por su `type`: `RATE_LIMITED` es `*RateLimitError`; `NOT_FOUND`, `FORBIDDEN` y `UNPROCESSABLE` son `*PermanentError`; cualquier otro, o uno desconocido, es infraestructura.

  `factory` no mira códigos HTTP. Las llamadas en las que un 404 no es error lo tratan **antes** de `classify` (tarea 17): en `BranchExists` es «no existe» (false) y en `Permission` es «sin permiso» (`none`).
- `Account`:
  - si falta `X-OAuth-Scopes`, `Scopes` es nil: el token no es clásico;
  - quien llama (tarea 24) comprueba que hay `repo`, `project` y `workflow` (`workflow` hace falta para subir commits que cambian `.github/workflows/`; especificación §2.2, decisión 45).
- Los errores no llevan la cabecera ni el token. Los de go-github llevan la URL, y eso vale.
- Cada petición lleva el `ctx` (linter `noctx`).
- El cliente no tiene estado. La caché de permisos irá en `factory`.

## Fuera de esta tarea

- El resto de llamadas (tareas 17-19).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/github/...
golangci-lint run
```

Con `httptest.Server` (no se mockea go-github: se le da otro `BaseURL`):

- [x] `github.go` solo tiene `Client`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [x] `Account` lee login, id, nombre y `X-OAuth-Scopes: repo, project, workflow, read:org` como cuatro scopes; sin cabecera, `Scopes` es nil.
- [x] El servidor recibe `Authorization` con el token, y el token no aparece en ningún error devuelto.
- [x] Un 403 con `X-RateLimit-Remaining: 0` y `X-RateLimit-Reset` da `*RateLimitError` con esa hora; un 429 con `Retry-After: 60`, ahora + 60 s.
- [x] Una petición GraphQL de prueba pasa por el mismo transporte.
- [x] Tabla de `classify`: 422 y 404 → `*PermanentError` con el código y el mensaje; 401 → `errors.Is(err, ErrUnauthorized)`, sin `*PermanentError`; 500 y un error de red → ni `*PermanentError` ni `*RateLimitError`; 403 de cupo → `*RateLimitError`.
- [x] En una petición del tablero, un `NOT_FOUND` del proyecto y un 422 por una opción que no existe dan `*BoardGoneError`, no `*PermanentError`.
- [x] Tabla de errores GraphQL con HTTP 200 por `type`: `RATE_LIMITED` → `*RateLimitError`; `NOT_FOUND`, `FORBIDDEN` y `UNPROCESSABLE` → `*PermanentError`; otro `type` o ninguno → infraestructura.

## Cambios respecto al plan

- **No se guarda el cupo** (decisión de la persona; cambia arquitectura §3.10, que ya lo dice, y la tarea 19). El cupo se lee de las cabeceras de la respuesta que lo agota (el 403/429 en `rateTransport`, el `RATE_LIMITED` con HTTP 200 en `client.query`) y no se guarda `X-RateLimit-Remaining/Reset`, y `client` no tiene el campo `limits`: nadie los leería. `Reset` sale de `Retry-After` o de `X-RateLimit-Reset` con `Remaining: 0`; un `RATE_LIMITED` de GraphQL o un 403 de cupo sin ninguna de las dos es infraestructura. go-github va con `WithDisableRateLimitCheck`, para que no corte peticiones con su propio cupo. La prueba manual del cupo gastado (tarea 19) se hace con `GET /rate_limit`, que no gasta cupo. En la tarea 19 se vio que `GET /rate_limit` no refleja el gasto al momento, y se midió con `X-RateLimit-Remaining` de las respuestas.
- **GraphQL por `client.query`**: githubv4 pierde el código HTTP de una respuesta que no es 200 y el `type` de los errores. `client.query` pone en el `ctx` un hueco donde `rateTransport` apunta una copia de la respuesta (sin interpretarla, como `httptrace`) y clasifica con ella: si no es 200, con `gogithub.CheckResponse` (los mismos tipos que REST); si es 200 con `errors`, por su `type`. Un `type` permanente lleva el código HTTP equivalente (`NOT_FOUND` 404, `FORBIDDEN` 403, `UNPROCESSABLE` 422). `classify(err, board bool)`: con `board`, un 404 o 422 (HTTP o `NOT_FOUND`/`UNPROCESSABLE`) es `*BoardGoneError`.
- **`ErrUnavailable`**: centinela nuevo que envuelve todo error de infraestructura (5xx, red, plazo vencido, 401, error GraphQL desconocido, límite secundario sin `Retry-After`, 429 sin cabeceras), para que el `classify` de `factory` (tarea 25) pueda reconocer la lista cerrada de arquitectura §7. Un 401 lleva `ErrUnavailable` y `ErrUnauthorized`. El `ctx` cancelado sale tal cual.
- **Plazo de 60 s por petición** HTTP en los dos clientes: sin él, una conexión colgada pararía la factoría. `newWithURLs` recibe además el plazo (`New` pasa 60 s).
- **El token solo va al host de la petición del Engine**: un redirect a otro host sale sin `Authorization`.

## Referencias

- `../arquitectura.md` §3.10, §7, §9, §13 (`github`), «Contexto / Bibliotecas», decisiones 20 y 32.
- `../especificacion.md` §2.2 (token y scopes), §6.1.3, §6.9, §7, decisión 45.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
