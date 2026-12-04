---
type: tecnico
title: Tarea 18 · Paquete github (GraphQL)
description: Cards con la consulta de bajo coste, Editors (userContentEdits), SetIssueStatus con planningStatuses, AddCard y SetColumn, probados con httptest.
---

# Tarea 18 · Paquete `github`: GraphQL de cada vuelta

## Objetivo

Las consultas y mutaciones GraphQL que usa cada vuelta:

- leer el tablero de una vez y barato;
- leer quién ha editado un comentario;
- poner el issue status;
- añadir y mover tarjetas.

## Depende de

Tarea 16.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): los métodos de esta tarea se añaden también a la interfaz `Client` de `github.go` (tarea 16).

En `engine/internal/github/`:

```go
type Board struct { ProjectID, StatusFieldID string; Options map[string]string; Number int }
type Card struct { ItemID string; Issue int; Column string; IssueStatus string; Closed bool }

func (c *client) Cards(ctx context.Context, b Board) ([]Card, error)               // paginado de 100
func (c *client) Editors(ctx context.Context, commentNodeID string) ([]string, error) // userContentEdits; "ghost" si borrada
func (c *client) SetIssueStatus(ctx context.Context, n int, status string) error   // nunca a un cerrado
func (c *client) AddCard(ctx context.Context, b Board, issueNodeID string) (string, error) // idempotente
func (c *client) SetColumn(ctx context.Context, b Board, itemID, column string) error
```

- **`Cards`**: la consulta de bajo coste de arquitectura §3.10, la misma que `item ls` de `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/util/kanban.sh`:
  - `repositoryOwner(login) { ... on ProjectV2Owner { projectV2(number) { items(first:100, after:$cursor) ...` con `fieldValueByName(name:"Status")`;
  - solo se quedan las tarjetas de issues de **este** repositorio (`Repository.NameWithOwner`);
  - `Card.IssueStatus`: si REST no da el issue status (tarea 17, «Resultado»), se añade aquí `status { name }` del issue (*a comprobar* el nombre del campo; arquitectura §3.10);
  - **nunca** el equivalente de `gh project item-list`, que cuesta unos 1186 puntos.
- **`SetIssueStatus`**:
  - lee los ids con `planningStatuses` del repositorio y aplica la mutación `setIssueStatus`, como `util/github.sh` en bash;
  - si el issue está cerrado, no hace nada y devuelve nil (especificación §5);
  - las entradas que githubv4 no trae generadas se declaran en el paquete con el mismo nombre de tipo GraphQL (*a comprobar*; apuntarlo en «Resultado»).
- **`AddCard`**: `addProjectV2ItemById`, que devuelve el item existente si ya está.
- **`SetColumn`**: `updateProjectV2ItemFieldValue` con el id de la opción de `b.Options[column]`. Una columna desconocida es un error.
- **`Editors`**: `userContentEdits` del comentario (`IssueComment` por `node(id:)`), paginado; los autores nulos salen como `ghost`.
- Los errores pasan por el `rateTransport` y `classify` (tarea 16), también los de GraphQL que llegan con HTTP 200, que se clasifican por su `type` (arquitectura §3.10).
- **Tablero desaparecido** (arquitectura §3.10, decisión 32): `Cards`, `AddCard` y `SetColumn` son peticiones del tablero. En ellas, un `NOT_FOUND` del proyecto o del campo `Status`, o un 422 por una opción de `Status` que ya no existe, es `*BoardGoneError` con lo que falta (proyecto, campo u opción) en `Msg`, no `*PermanentError`. Rehacer el tablero y repetir la operación lo hace `factory` (`boardOp`, tarea 25).

## Fuera de esta tarea

- Crear o completar el tablero (tarea 19).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/github/...
golangci-lint run
```

Con `httptest.Server` que comprueba el **texto de la consulta y las variables** que llegan:

- [x] Los métodos nuevos están en la interfaz `Client`.
- [x] `Cards` envía `fieldValueByName(name: "Status")`, recorre dos páginas con el cursor, descarta las tarjetas de otro repositorio y rellena `Column`, `Closed` e `IssueStatus`.
- [x] `Editors` devuelve los logins y `ghost` para un editor nulo.
- [x] `SetIssueStatus` sobre un issue abierto envía `setIssueStatus` con el id correcto de `planningStatuses`; sobre uno cerrado no envía nada.
- [x] `SetColumn` envía el id de la opción; con una columna desconocida da error sin llamar.
- [x] Una respuesta 200 con `errors` de `type` `NOT_FOUND` en `Editors` da `*PermanentError`; con `RATE_LIMITED`, `*RateLimitError`; con un `type` desconocido, un error de infraestructura.
- [x] `Cards` con un `NOT_FOUND` del proyecto y `SetColumn` con un 422 por una opción que ya no existe dan `*BoardGoneError` (`errors.As`), no `*PermanentError`.
- [x] Lo comprobado sobre los tipos de entrada de githubv4 está en «Resultado».

## Resultado

Comprobado el 2026-12-04 con consultas de solo lectura (`gh api graphql` con `query`, sin mutaciones) contra prueba-bucle-ralph y leyendo el código de githubv4 de `go.mod`:

- **Tipos de entrada de githubv4**: trae generados `AddProjectV2ItemByIdInput`, `UpdateProjectV2ItemFieldValueInput` y `ProjectV2FieldValue`, pero **no** `SetIssueStatusInput`. Se declara en el paquete como `SetIssueStatusInput` (`issueId`, `statusId`), **exportado y con ese nombre exacto**: shurcooL/graphql escribe el tipo de la variable `$input` con `reflect.Type.Name()`, así que un tipo sin exportar daría `$input:setIssueStatusInput!`. En el esquema de GitHub (introspección), `setIssueStatus(input: SetIssueStatusInput!)` con `issueId: ID!`, `statusId: ID!`, `clientMutationId` y `duplicateIssueId`.
- **Issue status en GraphQL**: el campo es `status { name }` del `Issue` (tipo `PlanningStatus`, nulo si no tiene). Los `planningStatuses` del repositorio son Backlog, Todo, In progress, In review, Done, Not planned y Duplicate, con ids `IS_…` propios del repositorio.
- **`fieldValueByName(name: "X")` con un campo que no existe da `null` sin error**: la consulta de §3.10 no ve un campo `Status` borrado o renombrado (las tarjetas saldrían en Backlog). `projectV2 { field(name: "X") }` sí da `NOT_FOUND` («Could not resolve to a Unions::ProjectV2FieldConfiguration with the name X»). Ver «Cambios respecto al plan».
- **Errores reales con HTTP 200**: `projectV2(number: 999)` da `NOT_FOUND` «Could not resolve to a ProjectV2 with the number 999.»; `node(id:)` con un id que no existe y `issue(number:)` de uno que no existe, también `NOT_FOUND`. Un `node(id:)` de otro tipo con `... on IssueComment` da `{}` sin error.
- **`userContentEdits`** da una entrada por edición: la misma cuenta se repite.
- **shurcooL/graphql** pasa los nombres de campo Go a camelCase con sus reglas de iniciales: `ProjectV2Item` saldría `projectV2item`; necesita la etiqueta `graphql:"projectV2Item"`.
- **gosec G115** avisa al pasar un `int` a `githubv4.Int` (int32): `graphQLInt` comprueba el rango y da `*PermanentError` si no cabe.
- **Pendiente para la tarea 19** (necesita mutaciones reales): que las tres mutaciones funcionan contra GitHub; el error de una opción de `Status` borrada en `SetColumn` (422 HTTP, `UNPROCESSABLE` o sin `type`); el `NOT_FOUND` de un `issueNodeID` o de un `itemID` que ya no existen (con `board` son `*BoardGoneError`).

Las respuestas grabadas están en `engine/internal/github/testdata/` (`cards-1.json`, `cards-2.json`, `comment-edits.json`, `issue-status.json`, `project-not-found.json`, `status-field-not-found.json`, `node-not-found.json`), saneadas: `nameWithOwner` es `dueño/repo` y el editor, `autora`. En `cards-*.json` la clave del valor de `Status` es `fieldValueByName` (la consulta del código no lleva alias). Las respuestas de las mutaciones están escritas a mano en las pruebas.

## Cambios respecto al plan

- **Las llamadas GraphQL pasan por `client.query`** (de la tarea 16): githubv4 pierde el código HTTP y el `type` de los errores, así que `client.query(ctx, board, q, vars)` pide al transporte una copia de la respuesta y clasifica con ella. Las mutaciones necesitan un `client.mutate` igual (con el `input`), que se añade en esta tarea; ningún método llama a `c.gql` directamente. Con error no se usan los datos parciales de la respuesta. El comentario de `Client` en `github.go` nombra entonces `*BoardGoneError` entre sus errores.
- **A comprobar contra GitHub** (tarea 19): con `board`, cualquier `NOT_FOUND` es `*BoardGoneError`, también el de un `issueNodeID` que ya no existe en `AddCard`; y si GitHub da el error de opción desconocida de `Status` sin `type`, sería infraestructura y no `*BoardGoneError`.
- **`Card.IssueStatus` sale de esta consulta** (tarea 17, «Resultado»): la API REST sí manda el issue status (`status.name`), pero go-github v93 no lo expone y `Issue` no lo lleva, así que se cumple el caso «no viene en REST con go-github» de arquitectura §3.10: `Cards` añade `status { name }` del issue (*a comprobar* el nombre del campo GraphQL; comprobado, ver «Resultado»).
- **`Cards` pide además `field(name: "Status") { ... on ProjectV2SingleSelectField { id } }`** (decidido al implementar): `fieldValueByName` con un campo que no existe da `null` sin error, así que la consulta de arquitectura §3.10 tal cual no cumple «un `NOT_FOUND` del campo `Status` es `*BoardGoneError`», y con el campo desaparecido todas las tarjetas saldrían en Backlog y `factory` pondría el issue status Backlog a todos los issues. Con `field`, GitHub da `NOT_FOUND` y `classify` lo hace `*BoardGoneError`; si el id no es `b.StatusFieldID` (campo vuelto a crear o que no es de selección única), `*BoardGoneError{Msg: "campo Status"}`. Cuesta lo mismo.
- **`SetIssueStatus` no escribe si el issue ya tiene ese status** (especificación §7 «solo si cambia», ADR-73), como `util/github.sh`: lo lee en la misma consulta que `planningStatuses`. Un nombre que no está en `planningStatuses` es `*PermanentError` (422) sin mutación.
- **`SetColumn` con una columna que no está en `b.Options` es `*PermanentError`** (422), no `*BoardGoneError`: las columnas salen del Brain y `EnsureBoard` las crea todas, así que es un error de programación, y como `*BoardGoneError` `boardOp` lo acabaría reintentando para siempre como infraestructura.
- **`Editors` devuelve cada cuenta una vez**, en el orden en que aparece: GitHub da una entrada por edición (bash hacía `sort -u`).
- **A comprobar contra GitHub** (tarea 19), como el de `issueNodeID`: con `board`, el `NOT_FOUND` de un `itemID` que ya no existe en `SetColumn` (la persona ha quitado la tarjeta) también es `*BoardGoneError`, y `boardOp` rehace el tablero sin necesidad y repite con el mismo `itemID`.

## Referencias

- `../arquitectura.md` §3.10 (consulta de tarjetas y clasificación de errores), §6 («Tablero desaparecido»), §9, decisión 32.
- `../especificacion.md` §5, §6.9 (tablero o columna borrados), §7.
- Versión en bash: `factory/util/kanban.sh` (`project_query`, `item ls`) y `factory/util/github.sh` (`setIssueStatus`, `planningStatuses`).

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
