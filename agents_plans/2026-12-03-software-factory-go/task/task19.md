---
type: tecnico
title: Tarea 19 · Paquete github (EnsureBoard) y prueba real
description: Buscar, crear, enlazar y completar el tablero de forma idempotente, con su vista Kanban, y comprobarlo todo contra logongas/prueba-bucle-ralph.
---

# Tarea 19 · Paquete `github`: `EnsureBoard` y prueba contra GitHub real

## Objetivo

Que el Engine deje el tablero del repositorio como tiene que estar, sin que nadie lo prepare a mano:

- buscar el tablero por el nombre del repositorio, o crearlo;
- enlazarlo al repositorio;
- completar sus columnas conservando ids y colores;
- crear la vista `Kanban`.

Después, comprobar contra GitHub de verdad todo lo del paquete `github`.

## Depende de

Tareas 17 y 18.

## Qué hay que hacer

**Interfaz del paquete** (arquitectura principio 1 y §5): los métodos de esta tarea se añaden también a la interfaz `Client` de `github.go` (tarea 16).

1. Código:
   ```go
   type Column struct { Name, Color string }
   func (c *client) EnsureBoard(ctx context.Context, columns []Column) (Board, error)
   // ErrAmbiguousBoard: several projects named like the repository and no single one linked to it.
   var ErrAmbiguousBoard = errors.New("tablero ambiguo")
   ```
   Pasos (especificación §6.1.7), todos idempotentes:
   - Entre los proyectos de la cuenta dueña, los que se llaman como el repositorio:
     - si hay varios, el enlazado al repositorio;
     - si sigue siendo ambiguo (ninguno o más de uno enlazado), `ErrAmbiguousBoard`: `factory` lo apunta y espera (arquitectura §6, `waitReady`);
     - si no hay ninguno, `createProjectV2`.
   - Si no está enlazado, `linkProjectV2ToRepository`.
   - Opciones del campo `Status`:
     - `updateProjectV2Field` con la lista **completa**, conservando los ids y colores de las existentes y añadiendo las que faltan en el orden pedido;
     - las que sobran se borran solo si ninguna tarjeta las usa; si alguna la usa, se quedan al final;
     - solo se llama si hay algo que cambiar.
   - Vista de tablero `Kanban` (`createProjectV2View`, layout BOARD) si no existe.
   - La sincronización automática del proyecto con el issue status queda **apagada**.
   - Devuelve `Board` con `Options` = nombre → id.
2. Pruebas con `httptest`: proyecto inexistente (crea, enlaza, columnas y vista), proyecto completo (ninguna mutación), una fase nueva (una sola mutación de campo con los ids antiguos), opción sobrante en uso (se queda al final) y dos proyectos con el nombre: uno enlazado (lo usa), ninguno enlazado y los dos enlazados (`ErrAmbiguousBoard`, sin mutaciones).
3. **Prueba manual contra `logongas/prueba-bucle-ralph`** con un token clásico (`repo`, `project`, `workflow`). Una prueba con `//go:build e2e` y `SF_E2E_CONFIG=<fichero de configuración>`, o un pequeño programa de prueba que no se commitea:
   - `Account` con scopes (los tres);
   - `BranchExists` de una rama que existe y de una que no (false, sin error);
   - `Permission` de una cuenta sin relación con el repositorio (`none`, sin error);
   - `EnsureBoard` dos veces, la segunda sin mutaciones;
   - `Cards`, `OpenIssues` (con bloqueos), `Comments`, `Permission`;
   - `SetIssueStatus` en un issue abierto de prueba;
   - `Editors` de un comentario editado.

   **Tablero existente**: el repositorio tiene ya un tablero de la versión en bash (`factory.tablero: 2`). La persona ha decidido que el Engine lo **adopte** (`../task.md` decisión 14): si se llama como el repositorio, `EnsureBoard` lo usa y completa lo que falte, conservando ids y colores. Es el caso de un tablero que ya existe. Antes de lanzarlo contra GitHub, se lee el tablero (nombre, enlace, opciones de `Status`, vistas) y se enseña a la persona qué va a cambiar.
4. **A comprobar**: si todo vale igual con repositorios y proyectos de **organización**. Si no se puede probar, se apunta como pendiente en «Resultado».

## Fuera de esta tarea

- Llamarlo desde el arranque (tarea 24).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/github/...
SF_E2E_CONFIG=~/factorias/prueba.json go test -tags e2e ./engine/internal/github/...
golangci-lint run
```

- [ ] Los métodos nuevos están en la interfaz `Client`.
- [ ] Las pruebas con `httptest` de todos los casos pasan.
- [ ] Antes de lanzarlo, la persona ha visto qué cambia en el tablero de bash.
- [ ] Contra prueba-bucle-ralph: el tablero de bash se adopta (mismo número) y queda con Backlog, Pendiente, las cuatro fases, Hecho, Humano y Respondido en ese orden y con los colores de especificación §5. La segunda ejecución no cambia nada.
- [ ] Contra prueba-bucle-ralph: el resto de llamadas funcionan y el cupo gastado por `Cards` es de pocos puntos (se mira con `GET /rate_limit`, que no gasta cupo, antes y después: el cliente no guarda el cupo; tarea 16).
- [ ] «Resultado» dice lo comprobado y lo que queda (organizaciones).

## Resultado

_(Se rellena al hacer la tarea.)_

## Cambios respecto al plan

- **Lo que la tarea 18 deja por comprobar contra GitHub** (necesita mutaciones; ver su «Resultado» y «Cambios respecto al plan»), que se añade a la prueba manual del punto 3:
  - `AddCard` (`addProjectV2ItemById`), `SetColumn` (`updateProjectV2ItemFieldValue`) y `SetIssueStatus` (`setIssueStatus` con el `SetIssueStatusInput` declarado en el paquete) funcionan, y `AddCard` de un issue que ya tiene tarjeta devuelve el mismo item.
  - Qué da `SetColumn` con el id de una opción de `Status` que ya no existe: 422 HTTP o `UNPROCESSABLE` es `*BoardGoneError`; sin `type` sería infraestructura y `boardOp` no rehará el tablero.
  - Qué da `AddCard` con un `issueNodeID` y `SetColumn` con un `itemID` que ya no existen: con `board`, un `NOT_FOUND` es `*BoardGoneError`, y `boardOp` rehace el tablero sin necesidad.
- **`Cards` pide `field(name: "Status")`** además de lo de arquitectura §3.10 (tarea 18): `EnsureBoard` no tiene que hacer nada por ello, pero el `StatusFieldID` del `Board` que devuelve tiene que ser el id de ese campo, o `Cards` dará `*BoardGoneError`.

## Referencias

- `../especificacion.md` §2.2 (token), §5, §6.1.7, §7.
- `../arquitectura.md` §3.10, §6 (`waitReady`), «Sin comprobar todavía».

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
