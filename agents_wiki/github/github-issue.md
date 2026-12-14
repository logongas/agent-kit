---
description: Cómo está hecho github-issue.sh (issues, comentarios, etiquetas, issue status y cuentas) - qué endpoints REST y GraphQL usa, cómo construye el JSON y el texto con gh --jq, cómo valida el número de issue, cómo pagina list (y su tope en --search), el orden de efectos de create, edit y close, cómo funciona status con planningStatuses y --skip-closed, permission, comment-editors y whoami, las reglas de idempotencia y de error de cada subcomando y qué se ha comprobado contra la API real y qué no.
---

# github-issue.sh

`/github/github-issue.sh` gestiona los issues de un repositorio de GitHub: crear, ver, listar, editar,
comentar, cerrar y reabrir, el issue status y las etiquetas del repositorio. Además contesta tres cosas sobre
cuentas: qué permiso tiene una en el repositorio, quién ha editado un comentario y de quién es el token. Las
opciones, la salida y los
códigos de salida comunes a toda la carpeta están en [arquitectura.md](arquitectura.md); los subcomandos, sus
opciones y sus campos JSON, en `github-issue.sh --help` y `github-issue.sh SUBCOMANDO --help`, que es donde se
consultan (esta página no los copia).

Los tableros y sus columnas no son cosa de esta orden sino de [github-kanban.sh](github-kanban.md): lo que ella
cambia es el issue status del repositorio, que no es la columna de un kanban (ver abajo y el
[glosario](glosario.md)).

## Cómo hace las cosas

- **Todo con `gh api`**, REST salvo el issue status y los editores de un comentario, que son GraphQL
  ([ADR-01](ADR.md)). Los cuerpos de las
  peticiones se montan en JSON con `ghc_json_str` y `json_array` y se pasan por `--input -` (`api_json`).
- **El JSON y el texto de salida los da `gh --jq`**, no la orden: los filtros están al principio del script
  (`JQ_ISSUE` para el issue en JSON, `JQ_LINE` para una línea de texto, `JQ_VIEW`, `JQ_LABEL_*`...). Con `--json`
  cada elemento sale con `| tojson`, en una línea. Un issue sin cuerpo da `""`, un autor borrado `ghost` y las
  etiquetas son sus nombres. El `gh` real escribe las claves de un `tojson` en orden alfabético, así que su orden no
  es parte del contrato. Con `view --comments --json`, cada comentario lleva además su `node_id` y su `url`
  (el `html_url`), para pedir sus editores o enlazarlo.
- **`blocked_by` cuenta solo los bloqueos abiertos** (`issue_dependencies_summary.blocked_by`): un issue
  bloqueado solo por uno ya cerrado da 0 (`total_blocked_by` cuenta también los cerrados).
- **`NUMBER` es un entero positivo escrito con dígitos ASCII** (`parse_number`). La expresión regular lista los
  dígitos (`[123456789][0123456789]*`) en vez de usar `[1-9]` y `[0-9]`: en una locale UTF-8 un rango también
  casa dígitos de otras escrituras (árabes, por ejemplo). Lo mismo con `--limit` y el milestone numérico.
- **Dos errores de uso fuera de lo habitual**: `--body` y `--body-file` juntos, y `edit` sin ninguna opción que
  cambie algo (`nothing to change`, código 2, sin llamar a GitHub).

## `create`

1. Si hay `--milestone`, lo resuelve (`resolve_milestone`): un valor numérico es el número del milestone y no se
   consulta; si no, busca el título exacto entre los milestones del repositorio (`state=all`) y, si no hay, código 3.
2. Crea las etiquetas que no existan (`ensure_label`: lee la etiqueta y, si da 404, la crea sin color ni
   descripción; cualquier otro error para).
3. `POST repos/{o}/{r}/issues` con título, cuerpo, etiquetas, asignados y milestone.

Sin `--json` escribe solo el número del issue.

## `list`

- Del más antiguo al más nuevo, sin pull requests: el endpoint de issues de GitHub devuelve también los pull
  requests, así que el filtro `jq` quita los que traen `pull_request`.
- Sin `--search` usa `repos/{o}/{r}/issues` con `state`, `labels` (todas a la vez), `assignee`, y con `--search`
  usa `search/issues` con `repo:... is:issue`, el estado, las etiquetas como `label:"..."`, el asignado y la
  consulta del usuario añadida al final.
- **Pagina a mano**, de 100 en 100, con `--jq`: la primera línea de cada página que devuelve el filtro es cuántos
  elementos tenía (pull requests incluidos), y con eso decide si hay otra página (menos de 100 es la última).
  Se para además al llegar a `--limit` (por defecto 30; `0` = todos).
- **`--label` va con retraso**: justo después de poner una etiqueta, GitHub puede no dar aún el issue.
- **Con `--search`, la paginación acaba en la página 10**: la API de búsqueda solo da los primeros 1000
  resultados, así que `--limit 0` con `--search` no devuelve más de eso.

## `edit`, `comment`, `close`, `reopen`

- **`edit` no es atómico**: hace sus cambios en este orden (título y cuerpo con un `PATCH`, añadir etiquetas,
  quitar etiquetas, añadir asignados, quitar asignados) y al final vuelve a leer el issue y lo enseña. Si un paso
  falla, los anteriores ya están hechos. Las etiquetas a añadir se crean antes si no existen.
- **Quitar una etiqueta que el issue no tiene no es un error**: el `DELETE` da 404 y se ignora (cualquier otro
  error, no). Si el que no existe es el issue, el 404 (código 3) sale en el primer paso que no sea quitar una
  etiqueta o, si no hay otro, en la lectura final.
- **`close` comenta antes de cerrar**: con `--comment`, publica el comentario y después hace el `PATCH` con
  `state=closed` y `state_reason` (`completed` por defecto o `not_planned`). Cerrar un issue cerrado, o reabrir
  uno abierto, no es un error. Cerrar con otro motivo uno cerrado lo cambia: `close --reason not_planned` sobre uno
  cerrado como `completed` le deja `state_reason` `not_planned` y el issue status `Not planned`.

## `status`

El «issue status» es un estado propio de GitHub, distinto del `state` (abierto o cerrado) y de la columna de
un tablero: cada repositorio tiene una lista (`planningStatuses`) y cada issue puede tener uno. Es una llamada
GraphQL.

- Una sola consulta trae el id del issue, su `state`, su estado actual y los posibles. Sin `STATUS`, los enseña.
  Con `STATUS`, lo cambia con la mutación `setIssueStatus`. Los posibles se leen en cada llamada porque cada
  repositorio tiene los suyos, con ids propios (en el de pruebas: `Backlog`, `Todo`, `In progress`,
  `In review`, `Done`, `Not planned` y `Duplicate`). REST también da el estado de un issue (`status`), pero la
  orden lo lee por GraphQL.
- **Poner un estado abierto a un issue cerrado lo reabre.** Con `--skip-closed`, un issue cerrado no se toca: sale
  con 0 sin escribir nada o, con `--json`, lee el issue por REST y lo da con `"skipped":true`. Se decide antes de
  validar `STATUS`, así que en un issue cerrado tampoco es un error un estado que no existe ni un repositorio sin
  ninguno.
- El nombre se busca primero tal cual y, si no, sin distinguir mayúsculas.
- **Si el issue ya tiene ese estado, no hace la mutación**: lee, comprueba y enseña.
- Es código 3 (con la lista de los que hay) un `STATUS` que el repositorio no tiene, un repositorio sin ninguno
  (`planningStatuses` vacío), un esquema de GraphQL que no tiene `planningStatuses` (una instalación sin esa
  función) y un issue que no existe.
- Los filtros `--jq` de las dos llamadas devuelven el cuerpo entero si hay `errors`, para que `ghc_call` los
  clasifique (ver [arquitectura.md](arquitectura.md)).

## `permission`

`GET repos/{o}/{r}/collaborators/{login}/permission`, y da su `.permission`: `admin`, `write`, `read` o `none`
(el rol fino, como `maintain` o `triage`, llega ya reducido a uno de ellos).

- **Falla cerrado** ([ADR-09](ADR.md)): la única respuesta de error que es `none` es el 404 cuyo mensaje dice
  `is not a user`. Un repositorio que no existe o que el token no ve es código 3.
- **`none` no es «sin relación con el repositorio»**: en un repositorio público, una cuenta que existe y no tiene
  nada que ver con él, como `ghost`, da 200 con `read`. El 404 solo sale con una cuenta que no existe.
- El login va en la ruta de la llamada, así que se valida antes (`check_login`: letras ASCII, dígitos, `-`, `_` y
  el `[bot]` de las apps). Otra cosa es un error de uso.

## `comment-editors`

Las cuentas que han editado un comentario, sin repetir y en el orden en que GitHub da las ediciones (`ghost` la
que ya no existe). Uno que nunca se ha editado no da ninguna.

- **`ID` es el número del comentario o su `node_id`.** Con el número se lee antes el `node_id` con
  `GET repos/{o}/{r}/issues/comments/{id}`. Con el `node_id` no hay esa lectura y `--repo` no limita nada: el
  nodo puede ser de otro repositorio. El `id` del JSON sale entonces de la `url` del comentario
  (`#issuecomment-N`).
- La consulta es `node(id:)` con `... on IssueComment { url userContentEdits }`, paginada. Pide `url` porque un
  `node(id:)` de otra clase llega vacío y sin error: sin `url` es código 3 `comment not found`, y no «nadie lo ha
  editado».
- `userContentEdits` da una entrada por edición, así que la misma cuenta llega repetida.
- **Nunca da una lista a medias** ([ADR-09](ADR.md)).

## `whoami`

`gh api -i user`: `login`, `id`, `name` y los scopes, que solo vienen en la cabecera `X-OAuth-Scopes`; la orden
separa las cabeceras del cuerpo. En JSON, `scopes` es `null` si la cabecera falta (un token que no es clásico,
como uno de permisos finos) y `[]` si está vacía (uno clásico sin scopes); en texto, las dos cosas salen igual.
El token OAuth de `gh` (`gh auth token`, `gho_…`) lleva la cabecera como uno clásico.
No necesita repositorio ni mira `--repo`.

## `label`

- `label create NAME` sobre una etiqueta que ya existe **es el código 1**, salvo con `--force`, que la
  actualiza (un `PATCH` solo con lo que se haya dado; sin `--color` ni `--description`, no cambia nada y la
  enseña). Sin `--force` no es idempotente a propósito: es la excepción a la regla de idempotencia, para que
  quien llama sepa que la etiqueta ya estaba.
- `label delete NAME` sobre una que no existe **es el código 3**: otra excepción, decidida igual.
- `--color` son seis dígitos hexadecimales (se admite un `#` delante, que se quita).
- Los nombres van escapados con `ghc_urlencode` en la ruta (espacios, `/`, UTF-8).

## Comprobado contra la API real

Con [`tests/e2e.sh`](pruebas.md#la-prueba-contra-github-de-verdad-e2esh) (`gh` 2.45.0, un token clásico, un
repositorio de una cuenta de usuario):

- `permission` da `admin` o `write` para la cuenta del token (`admin` si es la dueña), `read` para `ghost` y
  `none` para una que no existe: `gh api` escribe en su error el `is not a user` del que depende.
- `whoami` saca los scopes de las cabeceras de `gh api -i`.
- `comment-editors` funciona con el número del comentario y con su `node_id`: de uno editado da quién lo editó y de
  uno sin editar, nada.
- `status` lee y escribe (el repositorio de pruebas tiene issue status aunque es de una cuenta de usuario), un
  estado que no existe es código 3 y `--skip-closed` sobre un issue cerrado no escribe.
- `create`, `view` (con `node_id` y `url` en los comentarios), `list --state open --limit 0`, `edit` (con
  `--add-label` y `--remove-label`), `label create --force` cambiando el color, `comment --body-file -` (conserva
  las comillas y los saltos de línea), `close --reason completed`, el código 3 de un issue que no existe y el 4 de
  un token que no vale (`Bad credentials (HTTP 401)`).
- Poner una etiqueta a un issue que no existe es código 3 (404), y `label create --force` sin `--description`
  conserva la que hubiera.
- Un comentario de 70 000 caracteres se acepta; uno de 262 145 da un 422 (código 1).
- `status` sobre un issue cerrado con `--skip-closed` sale con 0, y cerrar un issue cerrado, también.
- `comment-editors` de un comentario sin ediciones da una lista vacía, y un `node_id` que no existe es código 3.

**Sin comprobar**: `reopen`, `list --search`, la paginación de más de una página, los milestones y asignados, el
corte por exceso de peticiones (6), un 403 y `status` en un repositorio sin issue status.

## Lo que no hace

No usa `gh issue`, no borra issues, no toca pull requests ni tableros y no crea milestones (solo asigna uno
existente al crear).
