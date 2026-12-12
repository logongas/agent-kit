---
description: Interfaz de github-issue.sh (issues, comentarios, etiquetas, issue status) y github-kanban.sh (proyectos v2 como kanban - columnas y tarjetas), dos órdenes bash sobre gh api que funcionan con un token pasado por argumento o variable, sin gh auth login; genéricas, para usarlas desde cualquier sitio (también, más adelante, la Software Factory, de la que no saben nada).
---

# Especificación · github-issue.sh y github-kanban.sh

Definir la interfaz de dos órdenes de bash, en la carpeta `github/` del kit:
`github-issue.sh`, que gestiona los issues de un repositorio de GitHub, y
`github-kanban.sh`, que gestiona un kanban (un proyecto v2 de GitHub con su
campo `Status` como columnas). Cómo se construyen queda para el plan
siguiente (`tareas.md`).

## Intención

- **Qué se quiere.** Dos órdenes sencillas, de una sola línea, para trabajar
  con GitHub desde un script, un agente o a mano: crear, leer, comentar,
  etiquetar y cerrar issues, y montar un kanban y mover sus tarjetas de
  columna.
- **Por qué.** El usuario está construyendo piezas independientes y
  reutilizables (`agent-sandbox.sh`, el plan anterior). Estas dos son las de
  GitHub: con ellas cualquiera trabaja con issues y con el tablero sin
  escribir llamadas a la API.
- **Genéricas.** No saben nada de quien las llama: ni de la Software Factory
  (que las podrá usar más adelante), ni de los skills del kit, ni de nombres
  de columnas o etiquetas concretos. Todo lo que es de un uso concreto lo
  decide quien llama, con los argumentos.
- **Sin `gh auth login`.** Las órdenes no dependen de la sesión de `gh`: se les
  puede pasar un token con `--token`. Así funcionan en una máquina o un
  contenedor sin sesión, con el token que tenga quien las llama.
- **Qué se quiere conseguir.** Una interfaz estable (opciones, salida JSON y
  códigos de salida) que cualquier programa pueda llamar sin sorpresas, y que
  también sea cómoda a mano.

## Contexto

- **Lo que ya se sabe de la API, por la Software Factory.** Solo como
  referencia de cómo se hacen las cosas en GitHub (las órdenes no dependen de
  ella ni de su código). La SF lo hace en Go (`software-factory/engine/internal/integraciones/github/`):
  - Issues por REST: listar abiertos sin PRs (`issues.go:36`), leer uno
    (`issues.go:56`, con `issue_dependencies_summary.blocked_by`), cerrar con
    `state_reason` `completed`/`not_planned` (`issues.go:64`), comentarios
    (`comments.go`), etiquetas: asegurar, añadir y quitar (`labels.go`).
  - Issue status por GraphQL: `setIssueStatus(issueId, statusId)` con los
    `planningStatuses` del repositorio (`issues.go:75-125`).
  - Kanban por GraphQL (`board.go`, `ensureboard.go`): `createProjectV2`,
    `linkProjectV2ToRepository`, `updateProjectV2Field` (opciones de
    `Status`), `createProjectV2View` (vista tablero), `addProjectV2ItemById`,
    `updateProjectV2ItemFieldValue`, y leer las tarjetas con
    `repositoryOwner{... on ProjectV2Owner{projectV2(number){...}}}`.
  - Comportamiento medido de la API en
    `agents_wiki/software-factory/integraciones/github/comportamiento-de-la-api.md`:
    - `updateProjectV2Field` conserva el id y las tarjetas de cada opción que
      se manda **con su `id`**, crea las que van sin él y borra las demás.
    - `addProjectV2ItemById` de un issue que ya tiene tarjeta devuelve el
      mismo item.
    - Los errores de GraphQL llegan con HTTP 200 (`NOT_FOUND`, validación).
- **Token.** La SF usa un PAT clásico con `repo`, `project` y `workflow`:
  los tokens fine-grained no sirven para proyectos de una cuenta de usuario
  (`software-factory/README.md:165-182`).
- **`gh` sin sesión** (`gh help environment`, gh 2.45 en esta máquina):
  `GH_TOKEN` (y, por detrás, `GITHUB_TOKEN`) se usa para las peticiones a
  github.com, tiene preferencia sobre la sesión guardada y evita que pida
  login. Así que basta con exportar `GH_TOKEN` para el proceso de `gh`.
  `gh api` hace REST y GraphQL, pagina (`--paginate`) y filtra la salida con
  `--jq` (lleva jq dentro).
- **Los skills del kit** usan `gh issue create/view/close` y `gh label` con la
  sesión de `gh auth login` (`skills/global/do-git-*`). No se cambian.

## Especificación

### Común a las dos órdenes

- **Dónde**: `github/bin/github-issue.sh` y `github/bin/github-kanban.sh`.
- **Forma**: `<orden> <subcomando> [argumentos] [opciones]`. Opciones largas en
  inglés y en kebab-case; subcomandos en inglés. Las opciones globales valen
  en cualquier posición.
- **Requisitos**: bash 4+, `gh` 2.40 o posterior y `git` (solo para deducir el
  repositorio). Nada más (el JSON se filtra con el `--jq` de `gh`).
- **Opciones globales**:

  | Opción | Qué hace |
  |---|---|
  | `--token TOKEN` | Token de GitHub. Se exporta como `GH_TOKEN` solo para `gh`. |
  | `--repo OWNER/REPO` | Repositorio. |
  | `--json` | Salida en JSON (ver «Salida»). |
  | `-h`, `--help` | Ayuda de la orden o del subcomando. |

- **Token, por orden de preferencia**: `--token`, la variable `GH_TOKEN`, la
  variable `GITHUB_TOKEN` y, si no hay ninguna, la sesión de `gh` si la hay.
  Si no hay nada, error de autenticación (código 4) diciendo las tres formas.
  El token nunca se escribe en la salida ni en los errores. La ayuda avisa de
  que en la línea de órdenes se ve con `ps` y que la variable es más segura.
- **Repositorio, por orden de preferencia**: `--repo`, la variable `GH_REPO` y
  el remoto `origin` de la carpeta actual (URL `https`, `ssh` o
  `git@github.com:`). Si no sale, error de uso (código 2).
- **Salida**:
  - Sin `--json`: texto para personas, una línea por elemento, con columnas
    separadas por tabuladores en los listados.
  - Con `--json`: un objeto JSON (o un array en los listados) en una sola
    línea, con los campos que dice cada subcomando. Es el contrato para los
    programas que las llamen.
  - Los mensajes de error van a stderr, en inglés, empezando por
    `<orden>: error: `.
- **Códigos de salida**:

  | Código | Cuándo |
  |---|---|
  | 0 | Bien. |
  | 1 | Error de GitHub o de `gh` no clasificado. |
  | 2 | Uso incorrecto (opción desconocida, falta un argumento, repositorio no deducible). |
  | 3 | No existe (issue, etiqueta, proyecto, columna). |
  | 4 | Autenticación o permisos (sin token, token no válido, falta el scope `project`). |
  | 5 | Falta un requisito (`gh` no instalado o demasiado antiguo). |

- **Idempotencia**: lo que se pide que exista y ya existe no es un error
  (crear una etiqueta que ya está con `--force`, añadir una tarjeta que ya
  está, mover a la columna en la que ya está, quitar una etiqueta que el issue
  no tiene).

### `github-issue.sh`

| Subcomando | Argumentos y opciones | Hace |
|---|---|---|
| `create` | `--title T` (obligatoria), `--body B` o `--body-file F` (`-` = stdin), `--label L` (repetible), `--assignee U` (repetible), `--milestone M` | Crea el issue. Las etiquetas que no existan se crean antes. |
| `view` | `NUMBER`, `--comments` | Muestra el issue (y sus comentarios). |
| `list` | `--state open\|closed\|all` (por defecto `open`), `--label L` (repetible, todas), `--assignee U`, `--search Q`, `--limit N` (por defecto 30, `0` = todos) | Lista issues, sin pull requests, del más antiguo al más nuevo. |
| `edit` | `NUMBER`, `--title T`, `--body B` / `--body-file F`, `--add-label L`, `--remove-label L`, `--add-assignee U`, `--remove-assignee U` (repetibles) | Cambia el issue. |
| `comment` | `NUMBER`, `--body B` / `--body-file F` | Añade un comentario. |
| `close` | `NUMBER`, `--reason completed\|not_planned` (por defecto `completed`), `--comment C` | Cierra (con un comentario antes, si se da). |
| `reopen` | `NUMBER` | Reabre. |
| `status` | `NUMBER [STATUS]` | Sin `STATUS`, da el issue status del issue y los posibles (`planningStatuses`). Con `STATUS`, lo cambia (`setIssueStatus`); si no es uno de los posibles, código 3 con la lista. |
| `label list` | | Etiquetas del repositorio. |
| `label create` | `NAME`, `--color RRGGBB`, `--description D`, `--force` | Crea; con `--force`, si existe la actualiza. |
| `label delete` | `NAME` | Borra la etiqueta del repositorio. |

**Mover un issue** de columna es cosa del kanban:
`github-kanban.sh move NUMBER --column C`.

**JSON**:

- Un issue (`create`, `view`, `edit`, `close`, `reopen`): `number`, `title`,
  `body`, `state` (`open`/`closed`), `state_reason`, `labels` (nombres),
  `assignees` (logins), `author`, `url`, `node_id`, `created_at`,
  `closed_at`, `blocked_by` (número de bloqueos abiertos); con `view
  --comments`, además `comments` (`id`, `author`, `body`, `created_at`).
- `list`: array de issues sin `body`.
- `comment`: `id`, `url`.
- `status`: `number`, `status` (nombre o `null`), `available` (nombres).
- `label list`/`create`: `name`, `color`, `description`.
- Sin `--json`, `create` escribe solo el número del issue y `comment` el id
  del comentario, para poder usarlos en un script.

### `github-kanban.sh`

El kanban es un proyecto v2 de GitHub y sus columnas son las opciones de un
campo de selección única (`Status` por defecto). Las tarjetas son issues del
repositorio.

**Opciones propias, además de las globales**:

| Opción | Qué hace |
|---|---|
| `--owner LOGIN` | Dueño del proyecto (usuario u organización). Por defecto, el del repositorio. |
| `--project NUMBER\|TITLE` | El proyecto. Un número es el número del proyecto; si no, se busca por título exacto entre los del dueño (si hay varios, código 2). Obligatoria salvo en `create` y `list`. |
| `--field NAME` | El campo que hace de columnas. Por defecto `Status`. |

| Subcomando | Argumentos y opciones | Hace |
|---|---|---|
| `create` | `--title T` (obligatoria), `--column C` (repetible, en orden), `--no-link` | Crea el proyecto, lo enlaza al repositorio (salvo `--no-link`), deja sus columnas (si se dan, sustituyen a las de serie `Todo`, `In Progress`, `Done`) y crea una vista de tablero `Kanban`. Escribe el número. |
| `list` | `--closed` | Proyectos del dueño (abiertos; con `--closed`, también los cerrados). |
| `view` | | Columnas, en orden, con sus tarjetas (número, título y estado del issue). Las tarjetas sin columna, en `(none)`. |
| `delete` | `--yes` (obligatoria) | Borra el proyecto. |
| `link` / `unlink` | | Enlaza o desenlaza el proyecto del repositorio. |
| `columns` | | Lista las columnas en orden: nombre, color, número de tarjetas. |
| `column add` | `NAME`, `--color C`, `--description D`, `--position N` (1 = primera; por defecto, al final) | Añade una columna. |
| `column rename` | `OLD NEW` | Cambia el nombre. Las tarjetas siguen en ella. |
| `column edit` | `NAME`, `--color C`, `--description D` | Cambia color o descripción. |
| `column move` | `NAME --position N` | Cambia el orden. |
| `column delete` | `NAME`, `--yes` (obligatoria si tiene tarjetas) | Borra la columna; sus tarjetas quedan sin columna. |
| `columns set` | `C1 C2 ...` | Deja exactamente esas columnas en ese orden: las que ya existen (por nombre) conservan sus tarjetas, las nuevas se crean y las que sobran se borran (con tarjetas, solo con `--yes`). |
| `add` | `NUMBER`, `--column C` | Añade el issue al tablero (y lo pone en la columna, si se da). |
| `move` | `NUMBER --column C` | Pone el issue en esa columna. Si no está en el tablero, lo añade antes. |
| `remove` | `NUMBER` | Quita la tarjeta del tablero (el issue no se toca). |
| `items` | `--column C`, `--state open\|closed\|all` | Tarjetas: número, título, columna, estado del issue. |

- **Colores**: los de GitHub, en mayúsculas o minúsculas (`GRAY`, `BLUE`,
  `GREEN`, `YELLOW`, `ORANGE`, `RED`, `PINK`, `PURPLE`). Por defecto `GRAY`.
- **Nombres de columna**: se comparan sin distinguir mayúsculas. Una columna
  que no existe es código 3 con la lista de las que hay.
- **Cambiar columnas no mueve tarjetas**: toda operación de columnas manda a
  `updateProjectV2Field` las opciones que se conservan con su `id`, así que
  sus tarjetas se quedan donde estaban.

**JSON**:

- Proyecto (`create`, `list`): `number`, `title`, `url`, `id`, `closed`.
- `view`: el proyecto más `columns`: array de `name`, `color`, `items` (array
  de `number`, `title`, `state`); las tarjetas sin columna, en una entrada con
  `name: null`.
- `columns`: array de `name`, `color`, `description`, `count`, `id`.
- `add`, `move`: `number`, `item_id`, `column`.
- `items`: array de `number`, `title`, `state`, `column`, `item_id`.

### Ejemplos

```bash
export GH_TOKEN=ghp_xxx                    # o --token ghp_xxx en cada llamada
n=$(github-issue.sh create --repo me/app --title "Login falla" --label bug --body-file nota.md)
github-kanban.sh create --repo me/app --title app --column Backlog --column Doing --column Done
github-kanban.sh move "$n" --repo me/app --project app --column Doing
github-issue.sh comment "$n" --repo me/app --body "Arreglado en abc123"
github-issue.sh close "$n" --repo me/app
github-kanban.sh view --repo me/app --project app --json
```

## Decisiones

Las ha tomado el agente, porque el usuario pidió que no se le preguntara
nada y que lo revisaría al final.

- **Sobre `gh api` (REST y GraphQL), no sobre `gh issue`/`gh project`.** La
  salida es JSON de la API en cualquier versión de `gh`, `--jq` da el formato
  propio y las mutaciones del kanban (opciones con `id`, vista tablero) no
  existen en `gh project`. `gh` sigue siendo necesario, pero no su login.
- **Token por `--token` exportado como `GH_TOKEN`**, con las variables y la
  sesión de `gh` por detrás. Responde a la pregunta del usuario: sí funcionan
  sin `gh auth login`.
- **Dos órdenes, no una**: lo pidió el usuario. Mover un issue de columna está
  en el kanban, que es quien tiene las columnas.
- **Columnas = opciones de un campo de selección única**, `Status` por
  defecto, como la SF y como el tablero de serie de GitHub.
- **Genéricas**: lo pidió el usuario. Nada de la SF ni de los skills dentro;
  sin columnas, etiquetas ni nombres por defecto propios (salvo los de serie
  de GitHub).
- **JSON en una línea y códigos de salida fijos** como contrato para quien
  las llame.
- **Parámetros y mensajes en inglés** (lo pidió el usuario para los
  parámetros; los mensajes, por coherencia).
- **Sin instalar en `~/.local/bin`** ni tocar el instalador: el usuario pidió
  todo en la carpeta `github/`.

## Documentación

Este plan no se aplica: lo que habrá que documentar lo dice `tareas.md`.

## Dudas pendientes

Ninguna.

## Descartado

- **`curl` contra la API sin `gh`**: habría que reimplementar paginación,
  GraphQL y errores; `gh` con `GH_TOKEN` ya no necesita login.
- **Proyectos clásicos (projects v1)**: GitHub los ha retirado.
- **Una sola orden `github.sh` con todo**: el usuario pidió dos.
- **Leer el token de un fichero (`--token-file`)**: la variable `GH_TOKEN` ya
  evita que se vea en `ps`; se puede añadir otro día.

## Fuera de alcance

- Integrarlas en la Software Factory (otro plan).
- Instalarlas con `agent-kit-install.sh`.
- GitLab.
- Pull requests, milestones (salvo asignar uno al crear), hitos, iteraciones,
  campos del proyecto distintos del de columnas, borradores (draft issues) y
  vistas distintas de la `Kanban` que crea `create`.
- Borrar issues.
