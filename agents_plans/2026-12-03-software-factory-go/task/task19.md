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
   - La sincronización automática del proyecto con el issue status queda **apagada**. *(Cambiado: la API no deja tocarla; la apaga la persona a mano, ver «Cambios respecto al plan».)*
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

- [x] Los métodos nuevos están en la interfaz `Client`.
- [x] Las pruebas con `httptest` de todos los casos pasan.
- [x] Antes de lanzarlo, la persona ha visto qué cambia en el tablero de bash (nada: `EnsureBoard` no manda ninguna mutación sobre él; ver «Resultado»).
- [x] Contra prueba-bucle-ralph: el tablero de bash se adopta (mismo número) y queda con Backlog, Pendiente, las cuatro fases, Hecho, Humano y Respondido en ese orden y con los colores de especificación §5. La segunda ejecución no cambia nada.
- [x] Contra prueba-bucle-ralph: el resto de llamadas funcionan y el cupo gastado por `Cards` es de pocos puntos (se mira con `GET /rate_limit`, que no gasta cupo, antes y después: el cliente no guarda el cupo; tarea 16). `GET /rate_limit` no refleja el gasto al momento, así que se midió con `X-RateLimit-Remaining` de las respuestas (ver «Resultado»).
- [x] «Resultado» dice lo comprobado y lo que queda (organizaciones).

## Resultado

**Tablero de bash antes de lanzar nada** (2026-12-04, solo lecturas): la cuenta `logongas` tiene un solo proyecto, el 2, «prueba-bucle-ralph», abierto y enlazado al repositorio. Su campo `Status` tiene, en este orden, Backlog (GRAY), Pendiente (GRAY), Planeando (BLUE), Implementando (YELLOW), Creando tests (ORANGE), Depurando (PURPLE), Hecho (GREEN), Humano (RED) y Respondido (PINK), todas sin descripción; sus 20 tarjetas son issues cerrados en Hecho. Vistas: «View 1» (tabla) y «Kanban» (tablero). Workflows activos: «Auto-add sub-issues to project» e «Item added to project». Con las columnas de especificación §5 y las fases de java-angular, `EnsureBoard` no manda ninguna mutación (lo comprueba `TestEnsureBoardComplete` sobre la respuesta grabada). La persona lo vio antes de lanzar la e2e.

**Primera ejecución de la e2e** (2026-12-04, `RUN` 20261204-212129, token de `gh auth token`; falló):

- **Token OAuth de `gh`**: GitHub manda `X-OAuth-Scopes` (`gist, project, read:org, repo, workflow`), así que `Account` lo da por bueno igual que a uno clásico, y sirve para Projects v2 de una cuenta de usuario.
- `Permission`: la cuenta del token, `admin`; `ghost`, `read`; una cuenta que no existe, `none` sin error. `BranchExists` de `developer`, `true`; de una que no existe, `false` sin error.
- **`EnsureBoard` contra el tablero de bash**: lo adopta (tablero 2, el mismo número) con **0 mutaciones** en las dos llamadas, el mismo `Board` las dos veces, y las columnas, el enlace y la vista quedan como arriba.
- **Escrituras de `EnsureBoard`**, sobre el proyecto de usar y tirar 4: `createProjectV2` (sin `repositoryId`, la respuesta con los campos y las vistas se decodifica), `linkProjectV2ToRepository`, `updateProjectV2Field` (borra las opciones de serie) y `createProjectV2View` funcionan. Al cambiar las fases con una tarjeta en Depurando: una sola mutación, **`updateProjectV2Field` conserva los ids de las opciones que se mandan con `id`**, la opción sobrante en uso queda al final, la que no usa nadie se borra, y la tarjeta sigue en su columna.
- `AddCard` funciona, y otra vez con el mismo issue devuelve el mismo item. `SetIssueStatus` y `SetColumn` funcionan. `Comment`, `Comments` y `Editors` de un comentario editado (da la cuenta del token) funcionan. La dependencia de bloqueo se crea (`total_blocked_by: 1`).
- **Errores**:
  - `SetColumn` con un id de opción que no es del campo (lo que deja una opción borrada): HTTP 200 con un error GraphQL **`type: VALIDATION`**, «The single select option Id does not belong to the field». Era infraestructura, no `*BoardGoneError`: `boardOp` no habría rehecho el tablero y se reintentaría para siempre. **La persona aprobó añadir `VALIDATION` como 422** a la clasificación de §3.10 (ver «Cambios respecto al plan»); la segunda ejecución lo comprueba, también con una opción borrada de verdad.
  - `AddCard` de un `issueNodeID` que no existe (`I_noexiste`): `NOT_FOUND` («Could not resolve to a node with the global id of …»), `*BoardGoneError`.
  - `SetColumn` de un item borrado (`deleteProjectV2Item`): `NOT_FOUND`, `*BoardGoneError`. En los dos, `boardOp` rehará el tablero sin necesidad.
- **Lo que falló en la prueba**: justo después de escribir, `OpenIssues` no veía los dos issues recién creados y `Cards` no veía la tarjeta recién añadida (en la lectura siguiente, sí). Parece que las lecturas de GitHub tardan en reflejar lo escrito; la e2e se cambió para esperar (cada 2 s, hasta 30 s) y apuntar cuánto tarda (ver la segunda ejecución).
- **Cupo de `Cards`**: `GET /rate_limit` antes y después dio 0 puntos (quedaban 4983), con 20 tarjetas. Parece que `GET /rate_limit` tarda en reflejar lo gastado (ver la segunda ejecución).
- **Cómo quedó GitHub**: la limpieza de la prueba cerró los issues 24 y 25 como not planned (issue status Not planned), con su tarjeta en Hecho, y borró el proyecto 4. Ningún issue abierto; el tablero 2 tiene 22 tarjetas, las 22 en Hecho, y sus opciones sin cambios.

**Cambiado en la e2e después de la primera ejecución**: las lecturas tras escribir esperan a ver lo escrito; antes de quitar fases se espera a que la tarjeta se vea en Depurando (si no, `optionsInUse` podría no verla y borrar la opción); tras quitarlas se compara el `optionId` de la tarjeta, no solo el nombre; se mide `SetColumn` con una opción borrada de verdad (Creando tests en el proyecto de usar y tirar); y el cupo de `Cards` se mide con `X-RateLimit-Remaining` de las respuestas GraphQL, que sale al momento, apuntando también `GET /rate_limit`.

**Segunda ejecución de la e2e** (2026-12-05, `RUN` 20261205-005201, lanzada por la persona; pasa entera, `--- PASS: TestE2E (44.56s)`):

- `Permission` (`admin`, `read`, `none`), `BranchExists` y `Account` pasan.
- `OpenIssues` da los bloqueos: `BlockedBy` 1 en el issue bloqueado y 0 en el que bloquea.
- **`EnsureBoard` contra el tablero de bash**: lo adopta (tablero 2) con 0 mutaciones en las dos llamadas.
- **Cupo de `Cards`**: 22 tarjetas en una página, **3 puntos** según `X-RateLimit-Remaining` (de 4997 a 4994). `GET /rate_limit`, antes y después, siguió en 4997: no refleja el gasto al momento y no sirve para medirlo.
- **Retraso de las lecturas tras escribir, confirmado**: `OpenIssues` tardó 5 s en ver los issues recién creados (26 y 27); `Cards` tardó 3 s en ver el issue status In review de la tarjeta, 1 s en ver la columna Humano y 3 s en ver la columna Depurando en el proyecto de usar y tirar; las columnas, el enlace y la vista del proyecto recién preparado, de 0 a 1 s; el `optionId` de la tarjeta tras quitar fases, 0 s. Es decir, hasta 5 s en `OpenIssues` y hasta 3 s en `Cards` (se mira cada 2 s, así que son cotas por arriba).
- **Escrituras de `EnsureBoard`** sobre el proyecto de usar y tirar 5: como en la primera; `updateProjectV2Field` vuelve a conservar los ids de las opciones.
- **Errores**: `SetColumn` con un id de opción ajeno y con una opción **borrada de verdad** (Creando tests, quitada por `EnsureBoard`) dan lo mismo, `VALIDATION` «The single select option Id does not belong to the field», y ahora `*BoardGoneError`. `AddCard` de `I_noexiste` y `SetColumn` de un item borrado, `NOT_FOUND`, `*BoardGoneError`, como en la primera.
- **Cómo quedó GitHub**: issues 26 y 27 cerrados como not planned, con su tarjeta en Hecho; proyecto 5 borrado; ningún issue abierto; solo queda el proyecto 2.

**Para `factory` (tareas 25 y 27)**: GitHub tarda hasta 5 s en enseñar lo escrito (medido arriba). Un `Cards` justo después de un `SetColumn` puede leer la columna vieja, `OpenIssues` puede no ver un issue recién creado, y un `EnsureBoard` justo después de mover una tarjeta puede no ver que usa una opción sobrante y borrarla. Cómo lo resuelve `factory` se decide en esas tareas; aquí solo se apunta el hecho.

**Pendiente**: organizaciones (repositorio y proyecto de organización) sin probar: no hay una con la que probar; queda para la tarea 39.

## Cambios respecto al plan

- **Lo que la tarea 18 deja por comprobar contra GitHub** (necesita mutaciones; ver su «Resultado» y «Cambios respecto al plan»), que se añade a la prueba manual del punto 3:
  - `AddCard` (`addProjectV2ItemById`), `SetColumn` (`updateProjectV2ItemFieldValue`) y `SetIssueStatus` (`setIssueStatus` con el `SetIssueStatusInput` declarado en el paquete) funcionan, y `AddCard` de un issue que ya tiene tarjeta devuelve el mismo item.
  - Qué da `SetColumn` con el id de una opción de `Status` que ya no existe: 422 HTTP o `UNPROCESSABLE` es `*BoardGoneError`; sin `type` sería infraestructura y `boardOp` no rehará el tablero.
  - Qué da `AddCard` con un `issueNodeID` y `SetColumn` con un `itemID` que ya no existen: con `board`, un `NOT_FOUND` es `*BoardGoneError`, y `boardOp` rehace el tablero sin necesidad.
- **`Cards` pide `field(name: "Status")`** además de lo de arquitectura §3.10 (tarea 18): `EnsureBoard` no tiene que hacer nada por ello, pero el `StatusFieldID` del `Board` que devuelve tiene que ser el id de ese campo, o `Cards` dará `*BoardGoneError`.

- **Decidido al implementar (tarea 19, primera vuelta)**:
  - **Proyectos de la cuenta**: se recorren todos, paginados, y se comparan por título sin distinguir mayúsculas (ADR-78). No se usa `projectsV2(query:)`: es una búsqueda (casa trozos del título, sin distinguir mayúsculas, y acepta `is:open`), y si no viera aún un proyecto recién creado, `EnsureBoard` crearía otro.
  - **Crear y enlazar van aparte**: `createProjectV2` sin `repositoryId` y después `linkProjectV2ToRepository`. Con `repositoryId`, una respuesta perdida y un segundo intento dejarían dos proyectos enlazados, y el tablero sería ambiguo para siempre.
  - **Opciones en uso**: se miran por el `optionId` de las tarjetas (de cualquier repositorio, y también las que no son issues), porque `updateProjectV2Field` borra las opciones cuyo id no va en la lista. Solo se leen las tarjetas si sobra alguna opción. El recorrido de items es el de `Cards` (`boardItems`), sin genérico de paginación (decididor: ADR-77 se mantiene; con tres listas solo comparten el cursor y `pageInfo`).
  - **La sincronización del proyecto con el issue status** no se puede cambiar por la API, ni leer (introspección del esquema: `UpdateProjectV2Input` solo lleva `title`, `shortDescription`, `readme`, `closed` y `public`; los workflows del proyecto se leen, con `name` y `enabled`, pero solo se pueden borrar, y ninguno de los del tablero de bash es esa sincronización). `EnsureBoard` no la toca: queda como esté en los ajustes del proyecto, y se mira a mano en la web.
  - **Errores de `EnsureBoard`**: un proyecto sin campo `Status`, o que desaparece mientras se prepara (las peticiones sobre el proyecto elegido van con `board`), es `*BoardGoneError`, como en `Cards` (ADR-75): `boardOp` también llama a `EnsureBoard`, y un tablero roto no es culpa del issue (arquitectura, decisión 32). Buscar y crear el proyecto van sin `board`; leer los proyectos elegidos (`nodes(ids:)`) va con `board`, y uno borrado después de buscarlo (llega como `null`) también es `*BoardGoneError`. `ErrAmbiguousBoard` va sin escribir nada.
  - **Proyectos cerrados**: se adoptan como los abiertos (la especificación no dice nada). **Decisión de la persona** (2026-12-04): se adoptan.
  - **`ProjectV2SingleSelectFieldOptionInput` de githubv4 no tiene `id`**, y githubv4 no trae `CreateProjectV2ViewInput`: el paquete declara `UpdateProjectV2FieldInput` y `CreateProjectV2ViewInput` con esos nombres (como `SetIssueStatusInput`).
- **Prueba e2e** (decididor, por consenso, y revisión): crea sus propios issues, `[e2e:github] <RUN> bloqueante` y `[e2e:github] <RUN> bloqueado` (con la dependencia, un comentario editado, su tarjeta en Humano e issue status In review), y al acabar los deja cerrados como not planned y con la tarjeta en Hecho, como la P0 de `goal.md`. Las comprobaciones van por `Client`; `c.rest` solo prepara los datos. No se lanza con un Engine ni la fábrica de bash en marcha. `SetColumn` se prueba con un id de opción que no es del campo en el tablero real y, con una opción borrada de verdad (Creando tests, al quitar fases), en el proyecto de usar y tirar: en el tablero real no se borra ninguna opción. Las lecturas justo después de escribir esperan (cada 2 s, hasta 30 s) a ver lo escrito y apuntan cuánto tardan. Como el tablero de bash ya está completo y `EnsureBoard` no manda ninguna mutación sobre él, las escrituras de `EnsureBoard` (crear, enlazar, `updateProjectV2Field` conservando ids con una tarjeta en una fase quitada, vista) se prueban sobre un proyecto de usar y tirar, `[e2e:github] <RUN>`, que se borra al acabar (`deleteProjectV2`); en él se borra también la tarjeta (`deleteProjectV2Item`) para ver qué da `SetColumn` con un item que ya no existe. Lo que dan `AddCard` con un issue que no existe y `SetColumn` con un item borrado se apunta en el log, sin exigir la clase.
- **Testdata saneadas**: los ids de nodo del proyecto, de su campo y de sus items (`PVT_…`, `PVTSSF_…`, `PVTI_…`) llevan dentro el id de la cuenta dueña; en `testdata/` y en las pruebas pasan a `PVT_tablero`, `PVTSSF_status` y `PVTI_tablero_…`, también en `cards-*.json` (tarea 18).
- **`VALIDATION` en GraphQL** (decisión de la persona, a propuesta del decididor, tras la primera ejecución de la e2e): `SetColumn` con una opción de `Status` que no es del campo da HTTP 200 con `type: VALIDATION`. Se añade a la clasificación de arquitectura §3.10 como 422: con `board`, `*BoardGoneError` (así `boardOp` rehace el tablero); sin `board`, `*PermanentError`. Cambia `arquitectura.md` §3.10 y `graphQLStatus`; la e2e exige ahora `*BoardGoneError` con un id de opción ajeno y con una opción borrada de verdad. Anotado en las tareas 24, 25 y 27.
- **`Permission` de una cuenta sin relación** da `read` en un repositorio público (medido en la tarea 17), no `none`: la prueba e2e mira `ghost` (no tiene `write`) y una cuenta que no existe (`none`, sin error).
- **Sincronización del proyecto con el issue status** (decisión de la persona): como la API no deja leerla ni cambiarla, el Engine no la toca y la apaga la persona a mano en la web al preparar el tablero. Cambiada la especificación §6.1.7; el README del Engine lo dice (tarea 38).

## Referencias

- `../especificacion.md` §2.2 (token), §5, §6.1.7, §7.
- `../arquitectura.md` §3.10, §6 (`waitReady`), «Sin comprobar todavía».

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
