---
type: tecnico
title: Tarea 17 · Paquete github (REST)
description: OpenIssues con bloqueos, Issue, Comments paginados, Permission, etiquetas, Comment, Close con motivo y BranchExists, probados con httptest.
---

# Tarea 17 · Paquete `github`: llamadas REST

## Objetivo

Todo lo que el Engine lee y escribe en GitHub por REST, paginado y con los structs planos que usará `factory`.

## Depende de

Tarea 16.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): los métodos de esta tarea se añaden también a la interfaz `Client` de `github.go` (tarea 16).

En `engine/internal/github/` (arquitectura §3.10):

```go
type Issue struct { Number int; NodeID, Title, Body, URL, Author string; Open bool; Created time.Time; BlockedBy int }
type Comment struct { ID int64; NodeID, Author, Body, URL string; Created time.Time }
type CloseReason string // completed | not_planned

func (c *client) OpenIssues(ctx context.Context) ([]Issue, error)   // paginado de 100, sin pull requests
func (c *client) Issue(ctx context.Context, n int) (Issue, error)
func (c *client) Comments(ctx context.Context, n int) ([]Comment, error) // SIEMPRE paginado
func (c *client) Permission(ctx context.Context, login string) (string, error) // admin|write|read|none; 404 → "none", nil
func (c *client) EnsureLabel(ctx context.Context, name, color string) error  // crear o actualizar color
func (c *client) AddLabel(ctx context.Context, n int, name string) error
func (c *client) RemoveLabel(ctx context.Context, n int, name string) error // 404 no es error
func (c *client) RemoveLabelEverywhere(ctx context.Context, name string) error // abiertos y cerrados
func (c *client) Comment(ctx context.Context, n int, body string) (string, error) // devuelve la URL
func (c *client) Close(ctx context.Context, n int, reason CloseReason) error
func (c *client) BranchExists(ctx context.Context, branch string) (bool, error) // 404 → false, nil
```

- Paginación con `ListOptions{PerPage: 100}` y `resp.NextPage`.
- `BlockedBy` sale de `issue_dependencies_summary.blocked_by`.
- **A comprobar** (arquitectura «Sin comprobar»):
  - si go-github expone `issue_dependencies_summary` y el issue status (`status.name`);
  - si no expone `issue_dependencies_summary`, se decodifica a mano de la respuesta cruda;
  - `Issue` no lleva el issue status (arquitectura §3.10): va en `Card.IssueStatus` (tarea 18). Si REST no lo da, la tarea 18 añade `status { name }` del issue a la consulta de tarjetas;
  - se apunta en «Resultado».
- Los errores pasan por `classify` (tarea 16): un 422 o un 404 de algo que debe existir es `*PermanentError`; un 401 lleva `ErrUnauthorized`.
- **404 que no son errores**, tratados antes de `classify` (arquitectura §3.10; especificación §6.9): en `BranchExists` es «la rama no existe» (false, nil); en `Permission` es «sin permiso» (`none`, nil: cuenta sin relación con el repositorio o borrada). En `RemoveLabel`, que el issue no tenga la etiqueta tampoco es error.
- Una cuenta borrada sale como `ghost`.
- `RemoveLabelEverywhere` busca los issues con la etiqueta (`labels=<nombre>&state=all`) y la quita de cada uno.

## Fuera de esta tarea

- GraphQL y tablero (tareas 18 y 19).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/github/...
golangci-lint run
```

Con `httptest.Server` y respuestas JSON grabadas en `testdata/`. Se pueden sacar de la documentación de la API o de una llamada real con `curl` contra prueba-bucle-ralph, quitando datos personales.

- [ ] Los métodos nuevos están en la interfaz `Client`.
- [ ] `OpenIssues` recorre tres páginas (comprobando `page` y `per_page` en las peticiones), quita las PR y lee `BlockedBy`.
- [ ] `Comments` pagina: 130 comentarios en dos páginas llegan todos.
- [ ] `Permission` devuelve el permiso de la respuesta; con un 404 da `none` sin error.
- [ ] `BranchExists` da true con un 200, false sin error con un 404 y `*PermanentError` con un 422.
- [ ] `Issue` lee título, cuerpo, autor, estado y `BlockedBy`; con un 404 da `*PermanentError`.
- [ ] `AddLabel` envía la etiqueta pedida.
- [ ] `RemoveLabelEverywhere` pide `labels=<nombre>&state=all` (paginado) y quita la etiqueta de cada issue, abiertos y cerrados.
- [ ] `Close` envía `state: closed` y `state_reason` correcto para los dos motivos.
- [ ] `RemoveLabel` sobre una etiqueta que no tiene el issue (404) no es error.
- [ ] `EnsureLabel` crea si no existe (404) y actualiza el color si existe.
- [ ] `Comment` con un 422 da `*PermanentError`; con un 502, un error que no es `*PermanentError`; con un 401, `ErrUnauthorized`.
- [ ] Lo comprobado sobre el issue status y los bloqueos está en «Resultado».

## Resultado

_(Se rellena al hacer la tarea.)_

## Referencias

- `../arquitectura.md` §3.10, §9, §13 (`github`).
- `../especificacion.md` §6.1.10 (quitar la etiqueta de todos), §6.9 (404 que no son errores), §7.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
