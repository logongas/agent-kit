---
type: tecnico
title: Tarea 16 · Paquete github (cliente y cupo)
description: Client con go-github y githubv4 sobre un rateTransport que pone el token, lee X-RateLimit y devuelve RateLimitError; clasificación de errores con PermanentError, BoardGoneError y ErrUnauthorized; Account con los scopes.
---

# Tarea 16 · Paquete `github`: cliente, cupo y cuenta

## Objetivo

Crear el cliente de GitHub (REST y GraphQL) con un solo transporte que tiene el token, vigila el cupo y convierte el cupo agotado en un error tipado. También leer la cuenta del token y sus *scopes*.

## Depende de

Tarea 02.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): `Client` en `github.go`, implementada por `client`; `New` devuelve `Client` (`newWithURLs`, solo para las pruebas del paquete, devuelve `*client`). `Account`, `Issue`, `Board`... y los errores tipados son structs de datos, sin interfaz.

En `engine/internal/github/`. Es el único paquete con go-github (la última versión mayor al implementar) y `github.com/shurcooL/githubv4`.

```go
type client struct { rest *gogithub.Client; gql *githubv4.Client; repo config.Repo; limits *rateTransport }
func New(token config.Secret, repo config.Repo) Client
func newWithURLs(token config.Secret, repo config.Repo, restURL, gqlURL string) *client // para httptest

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
  - guarda `X-RateLimit-Remaining` y `X-RateLimit-Reset`;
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
- El cliente no tiene estado salvo las cabeceras de cupo que guarda el transporte. La caché de permisos irá en `factory`.

## Fuera de esta tarea

- El resto de llamadas (tareas 17-19).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/github/...
golangci-lint run
```

Con `httptest.Server` (no se mockea go-github: se le da otro `BaseURL`):

- [ ] `github.go` solo tiene `Client`. `<paquete>.go` solo tiene la interfaz, con un comentario por método; la implementación es un tipo sin exportar con `var _ <Interfaz> = (*<tipo>)(nil)`; quien la usa la guarda como interfaz.
- [ ] `Account` lee login, id, nombre y `X-OAuth-Scopes: repo, project, workflow, read:org` como cuatro scopes; sin cabecera, `Scopes` es nil.
- [ ] El servidor recibe `Authorization` con el token, y el token no aparece en ningún error devuelto.
- [ ] Un 403 con `X-RateLimit-Remaining: 0` y `X-RateLimit-Reset` da `*RateLimitError` con esa hora; un 429 con `Retry-After: 60`, ahora + 60 s.
- [ ] Una petición GraphQL de prueba pasa por el mismo transporte.
- [ ] Tabla de `classify`: 422 y 404 → `*PermanentError` con el código y el mensaje; 401 → `errors.Is(err, ErrUnauthorized)`, sin `*PermanentError`; 500 y un error de red → ni `*PermanentError` ni `*RateLimitError`; 403 de cupo → `*RateLimitError`.
- [ ] En una petición del tablero, un `NOT_FOUND` del proyecto y un 422 por una opción que no existe dan `*BoardGoneError`, no `*PermanentError`.
- [ ] Tabla de errores GraphQL con HTTP 200 por `type`: `RATE_LIMITED` → `*RateLimitError`; `NOT_FOUND`, `FORBIDDEN` y `UNPROCESSABLE` → `*PermanentError`; otro `type` o ninguno → infraestructura.

## Referencias

- `../arquitectura.md` §3.10, §7, §9, §13 (`github`), «Contexto / Bibliotecas», decisiones 20 y 32.
- `../especificacion.md` §2.2 (token y scopes), §6.1.3, §6.9, §7, decisión 45.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
