---
description: Tres fases para construir en github/ las órdenes github-issue.sh y github-kanban.sh en bash sobre gh api, con token por --token o GH_TOKEN, tests con un gh falso y la documentación.
sources:
  - resource: especificacion.md
---

# Tareas · github-issue.sh y github-kanban.sh

Construir en la carpeta `github/` del kit las dos órdenes que define la
[especificación](especificacion.md), en tres fases que dejan cada una algo que
funciona y tiene tests.

## Intención

La de la [especificación](especificacion.md): dos órdenes genéricas (no saben
nada de la Software Factory ni de los skills) para gestionar issues y un
kanban de GitHub desde scripts, agentes o a mano, que funcionan con un token
pasado por `--token` o por `GH_TOKEN`, sin `gh auth login`, y con una salida
JSON y unos códigos de salida estables.

**Regla para quien aplique el plan.** El usuario pidió no ser preguntado y
revisarlo todo al final. Las dudas que no cambian la interfaz de la
especificación (nombres de funciones o ficheros internos, texto de mensajes,
detalles de formato de la salida en texto) **las decide el agente solo**, sin
parar: lo más coherente con el resto, anotado en el resumen de la tarea.
Si algo de la especificación resulta imposible en GitHub, se hace lo más
parecido y se cuenta en el resumen.

## Contexto

- **Carpeta**: `github/` en la raíz del kit (no existe todavía). No se toca
  nada fuera de ella salvo el `AGENTS.md` del kit (una línea en
  «Estructura», fase 3) y la wiki (la actualiza `/do-plan-aplicar`).
- **Estructura que se crea**:

  ```
  github/
  ├── README.md               uso de las dos órdenes, token, ejemplos
  ├── bin/
  │   ├── github-issue.sh
  │   └── github-kanban.sh
  ├── lib/
  │   └── common.sh           token, repositorio, errores, llamadas a gh
  └── tests/
      ├── README.md
      ├── fakegh.py           ayuda para los tests: prepara el gh falso
      ├── fakes/gh            gh falso (python)
      ├── test_common.py
      ├── test_issue.py
      ├── test_kanban.py
      └── e2e.sh              prueba contra GitHub de verdad, solo a mano
  ```

- **Convenciones del kit** (como `agent-sandbox/` y `human-markdown/`):
  - Lanzadores con `#!/usr/bin/env bash`, `set -euo pipefail` y su carpeta
    resuelta con `readlink -f "${BASH_SOURCE[0]}"` (se podrán enlazar desde
    otro sitio): `agent-sandbox/bin/agent-sandbox.sh:6`.
  - Tests con `unittest` de python, lanzando el `.sh` como subproceso y con
    ejecutables falsos en `tests/fakes/` puestos los primeros en el `PATH`,
    que apuntan sus llamadas en un `calls.jsonl`: `agent-sandbox/tests/`
    (`fakesbx.py`, `fakes/sbx`, `test_cli.py:10`). Se lanzan con
    `python3 -m unittest discover -s github/tests` desde la raíz del kit.
  - `.gitattributes` fuerza LF.
- **Las órdenes son en inglés** (ayuda, opciones, mensajes); los comentarios
  del código, en inglés también para que el fichero sea homogéneo; los README,
  en español como el resto del kit.
- **gh sin sesión**: `GH_TOKEN` tiene preferencia sobre la sesión guardada
  (`gh help environment`). `common.sh` hace `export GH_TOKEN="$token"` solo
  cuando se ha dado `--token` (o hay `GITHUB_TOKEN` sin `GH_TOKEN`); si no
  hay ningún token ni sesión (`gh auth token` falla), código 4.
- **Cómo se hace cada cosa en GitHub** (todo con `gh api`; `{o}/{r}` es el
  repositorio):

  | Qué | Llamada |
  |---|---|
  | Crear issue | `POST repos/{o}/{r}/issues` (`title`, `body`, `labels[]`, `assignees[]`, `milestone` = número; si se da un título, buscarlo en `GET repos/{o}/{r}/milestones`) |
  | Ver issue | `GET repos/{o}/{r}/issues/N` (`issue_dependencies_summary.blocked_by`); comentarios `GET .../issues/N/comments --paginate` |
  | Listar | `GET repos/{o}/{r}/issues?state=..&labels=a,b&assignee=..&sort=created&direction=asc&per_page=100` (`--paginate`, quitar los que tienen `pull_request`); con `--search`, `GET search/issues?q=repo:{o}/{r} is:issue ...` |
  | Editar | `PATCH repos/{o}/{r}/issues/N`; etiquetas `POST .../issues/N/labels` y `DELETE .../issues/N/labels/{nombre escapado}` (404 = ya no estaba); asignados `POST`/`DELETE .../issues/N/assignees` |
  | Comentar | `POST .../issues/N/comments` |
  | Cerrar / reabrir | `PATCH .../issues/N` con `state=closed`, `state_reason=completed\|not_planned` / `state=open` |
  | Issue status | GraphQL: `repository{planningStatuses{id name}}` (si el campo no existe en el esquema o el repositorio no tiene, código 3 con un mensaje claro), estado actual del issue, y `mutation setIssueStatus(input:{issueId, statusId})` |
  | Etiquetas | `GET repos/{o}/{r}/labels --paginate`, `POST repos/{o}/{r}/labels`, `PATCH .../labels/{nombre}`, `DELETE .../labels/{nombre}` |
  | Proyecto | GraphQL `repositoryOwner(login){id ... on ProjectV2Owner{projectV2(number){...} projectsV2(first:100){nodes{number title url id closed}}}}`; `createProjectV2(input:{ownerId,title,repositoryId})`, `deleteProjectV2`, `linkProjectV2ToRepository`, `unlinkProjectV2FromRepository`, `createProjectV2View(input:{projectId,name:"Kanban",layout:BOARD_LAYOUT})` |
  | Columnas | campo `field(name:$field){... on ProjectV2SingleSelectField{id options{id name color description}}}`; cambiarlas con `updateProjectV2Field(input:{fieldId, singleSelectOptions:[{id?,name,color,description}]})`, **mandando siempre las que se conservan con su `id`** |
  | Tarjetas | node id del issue (`GET .../issues/N` → `node_id`), `addProjectV2ItemById(input:{projectId,contentId})` (si ya está, devuelve el mismo item), `updateProjectV2ItemFieldValue(input:{projectId,itemId,fieldId,value:{singleSelectOptionId}})`, `deleteProjectV2Item`, items con `items(first:100,after:$cursor){nodes{id fieldValueByName(name:$field){... on ProjectV2ItemFieldSingleSelectValue{name optionId}} content{... on Issue{number title state repository{nameWithOwner}}}}}` paginando |

  Lo medido por la SF sobre estas llamadas (que `updateProjectV2Field`
  conserva las tarjetas de las opciones con `id`, errores GraphQL con HTTP
  200, etc.) está en
  `agents_wiki/software-factory/integraciones/github/comportamiento-de-la-api.md`
  y su código de referencia en
  `software-factory/engine/internal/integraciones/github/` (`board.go`,
  `ensureboard.go`, `issues.go`, `labels.go`). Se puede leer para ver los
  campos exactos de GraphQL; no se usa ni se importa nada de allí.
- **Errores de `gh api`**: sale con código distinto de 0 y escribe en stderr
  `gh: <mensaje> (HTTP <código>)`; en GraphQL, los errores pueden llegar con
  HTTP 200 y un campo `errors` (`"type": "NOT_FOUND"`). `common.sh` los pasa a
  los códigos de la especificación: 401 → 4, 403 por scopes (mensaje con
  `scope` o `INSUFFICIENT_SCOPES`) → 4, 404 o `NOT_FOUND` → 3, resto → 1.
- **jq**: las órdenes no lo usan (filtran con `gh --jq`); los tests sí, para
  que el `gh` falso aplique de verdad los filtros `--jq` de los scripts. Está
  en esta máquina (`/usr/bin/jq`); si falta, los tests se saltan con un aviso.

## Tareas

1. [Fase 1 · Base y `github-issue.sh`](tareas-001.md): `common.sh`, el gh
   falso de los tests y `github-issue.sh` completo (issues, comentarios,
   etiquetas, issue status), con sus tests.
2. [Fase 2 · `github-kanban.sh`: proyectos y columnas](tareas-002.md):
   crear, listar, ver, borrar y enlazar proyectos, y todas las operaciones de
   columnas, con sus tests.
3. [Fase 3 · Tarjetas y documentación](tareas-003.md): `add`, `move`,
   `remove` e `items`, `view` con tarjetas, la prueba e2e manual, los README
   y la línea en `AGENTS.md`.

## Decisiones

Las de la [especificación](especificacion.md), más estas (las ha tomado el
agente, el usuario las revisará):

- **Bash sobre `gh api`, sin python ni jq en las órdenes**: son pequeñas y
  `gh` ya trae jq.
- **Tests con un `gh` falso**, sin red, como el `sbx` falso de
  `agent-sandbox`. La prueba contra GitHub (`e2e.sh`) solo se lanza a mano
  con un repositorio y un token de pruebas; quien aplica el plan no la lanza,
  porque crearía cosas en GitHub.
- **Tres fases**: issues, proyecto y columnas, tarjetas y documentación.

## Documentación

Al acabar cada fase, en `agents_wiki/` (siguiendo `k-wiki`):

- **Fase 1**: una carpeta nueva `agents_wiki/github/` con una página de
  arquitectura de las dos órdenes (qué son, que son genéricas, token sin
  `gh auth login`, `common.sh`, códigos de salida, tests con gh falso) y lo
  de `github-issue.sh`; entrada en `index.md`.
- **Fase 2**: lo de `github-kanban.sh` (proyecto, columnas como opciones del
  campo, que se mandan con su `id` para no mover tarjetas).
- **Fase 3**: tarjetas y cómo se lanza `e2e.sh`.
- **ADR** (candidatas): «Las órdenes de `github/` van sobre `gh api` con
  `GH_TOKEN`, no sobre `gh issue`/`gh project` ni `curl`» y «Las órdenes de
  `github/` son genéricas: no saben nada de quien las llama», en
  `agents_wiki/github/ADR.md`.

## Dudas pendientes

Ninguna.

## Descartado

Lo de la [especificación](especificacion.md), más:

- **Escribirlas en python**: el usuario pidió órdenes `.sh` y son sencillas.
- **Lanzar `e2e.sh` al aplicar el plan**: crearía issues y proyectos en una
  cuenta real de GitHub.

## Fuera de alcance

Lo de la [especificación](especificacion.md).
