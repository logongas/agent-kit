---
description: Cómo está hecho github-issue.sh (issues, comentarios, etiquetas e issue status) - qué endpoints REST y GraphQL usa, cómo construye el JSON y el texto con gh --jq, cómo valida el número de issue, cómo pagina list (y su tope en --search), el orden de efectos de create, edit y close, cómo funciona status con planningStatuses y las reglas de idempotencia y de error de cada subcomando.
---

# github-issue.sh

`/github/bin/github-issue.sh` gestiona los issues de un repositorio de GitHub: crear, ver, listar, editar,
comentar, cerrar y reabrir, el issue status y las etiquetas del repositorio. Las opciones, la salida y los
códigos de salida comunes a toda la carpeta están en [arquitectura.md](arquitectura.md); los subcomandos, sus
opciones y sus campos JSON, en `github-issue.sh --help` y `github-issue.sh SUBCOMANDO --help`, que es donde se
consultan (esta página no los copia).

Los tableros y sus columnas no son cosa de esta orden sino de [github-kanban.sh](github-kanban.md): lo que ella
cambia es el issue status del repositorio, que no es la columna de un kanban (ver abajo y el
[glosario](glosario.md)).

## Cómo hace las cosas

- **Todo con `gh api`**, REST salvo el issue status, que es GraphQL ([ADR-01](ADR.md)). Los cuerpos de las
  peticiones se montan en JSON con `ghc_json_str` y `json_array` y se pasan por `--input -` (`api_json`).
- **El JSON y el texto de salida los da `gh --jq`**, no la orden: los filtros están al principio del script
  (`JQ_ISSUE` para el issue en JSON, `JQ_LINE` para una línea de texto, `JQ_VIEW`, `JQ_LABEL_*`...). Con `--json`
  cada elemento sale con `| tojson`, en una línea. Un issue sin cuerpo da `""`, un autor borrado `ghost` y las
  etiquetas son sus nombres.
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
  uno abierto, no es un error.

## `status`

El «issue status» es un estado propio de GitHub, distinto del `state` (abierto o cerrado) y de la columna de
un tablero: cada repositorio tiene una lista (`planningStatuses`) y cada issue puede tener uno. Es una llamada
GraphQL.

- Una sola consulta trae el id del issue, su estado actual y los posibles. Sin `STATUS`, los enseña. Con `STATUS`,
  lo cambia con la mutación `setIssueStatus`.
- El nombre se busca primero tal cual y, si no, sin distinguir mayúsculas.
- **Si el issue ya tiene ese estado, no hace la mutación**: lee, comprueba y enseña.
- Es código 3 (con la lista de los que hay) un `STATUS` que el repositorio no tiene, un repositorio sin ninguno
  (`planningStatuses` vacío), un esquema de GraphQL que no tiene `planningStatuses` (una instalación sin esa
  función) y un issue que no existe.
- Los filtros `--jq` de las dos llamadas devuelven el cuerpo entero si hay `errors`, para que `ghc_call` los
  clasifique (ver [arquitectura.md](arquitectura.md)).

## `label`

- `label create NAME` sobre una etiqueta que ya existe **es el código 1**, salvo con `--force`, que la
  actualiza (un `PATCH` solo con lo que se haya dado; sin `--color` ni `--description`, no cambia nada y la
  enseña). Sin `--force` no es idempotente a propósito: es la excepción a la regla de idempotencia, para que
  quien llama sepa que la etiqueta ya estaba.
- `label delete NAME` sobre una que no existe **es el código 3**: otra excepción, decidida igual.
- `--color` son seis dígitos hexadecimales (se admite un `#` delante, que se quita).
- Los nombres van escapados con `ghc_urlencode` en la ruta (espacios, `/`, UTF-8).

## Lo que no hace

No usa `gh issue`, no borra issues, no toca pull requests ni tableros y no crea milestones (solo asigna uno
existente al crear).
