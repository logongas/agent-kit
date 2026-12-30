# github

Dos órdenes de bash para trabajar con GitHub desde un script, un agente o a mano, sin escribir
llamadas a la API:

- `github-issue.sh`: los issues de un repositorio (crear, ver, listar, editar, comentar, cerrar,
  reabrir, issue status) y sus etiquetas; además, el permiso de una cuenta, quién ha editado un
  comentario y la cuenta del token.
- `github-kanban.sh`: un kanban, que es un proyecto v2 de GitHub cuyas columnas son las opciones
  de un campo de selección única (`Status` por defecto): proyectos, columnas y tarjetas (los issues
  del tablero).

Son **genéricas**: no saben nada de quien las llama (ni de los skills del
kit) ni usan nombres de columnas o etiquetas propios; todo lo decide quien llama, con los argumentos.
Y no dependen de la sesión de `gh`: funcionan con un token dado por `--token` o por una variable, sin
`gh auth login`.

Lo que no hacen: pull requests, hitos (solo asignar uno al crear un issue), iteraciones, campos del
proyecto que no sean el de las columnas, borradores, borrar issues, GitLab.

Cómo están hechas, en `agents_wiki/github/`.

## Requisitos

- bash 4 o posterior.
- `gh` (la CLI de GitHub) 2.40 o posterior. Se usa solo como cliente de la API (`gh api`); no hace falta
  que tenga sesión.
- `git`, solo para deducir el repositorio de la carpeta actual (ver «Repositorio»).

Nada más: no usan `jq` (filtran con el `--jq` que lleva `gh`). Si falta `gh` o es demasiado antiguo,
salen con el código 5. El instalador del kit instala `gh` si falta, pero no actualiza el que ya hay.

## Instalación

No hay que hacer nada aparte: `agent-kit-install.sh` enlaza siempre las dos órdenes en `~/.local/bin`,
también con `--update` y desde el hook `post-merge` del kit, sin ninguna opción ni entrada en
`agents.config.json`. Si `gh` no está en el `PATH`, avisa y las enlaza igual. Un fichero con ese nombre
en `~/.local/bin` que no sea un enlace se deja como está y se avisa. En Windows no tienen `.cmd`: son de
bash y se usan desde Git Bash, donde quedan los enlaces.

## Cómo se lanzan

Por su nombre, o por su ruta en el kit (funcionan desde un enlace):

```bash
github-issue.sh --help
<kit>/github/github-kanban.sh --help
```

La forma es `<orden> <subcomando> [argumentos] [opciones]`. Las opciones globales valen en cualquier
posición (antes o después del subcomando). `<orden> SUBCOMANDO --help` (o `<orden> help SUBCOMANDO`)
dice las opciones de cada subcomando y los campos de su salida JSON; esa ayuda es la referencia, y
este README no la repite.

## Token

El token se busca, por orden de preferencia, en:

1. `--token TOKEN`.
2. La variable `GH_TOKEN`.
3. La variable `GITHUB_TOKEN`.
4. La sesión de `gh` (`gh auth login`), si la hay.

Si no hay ninguno, error de autenticación (código 4) que dice las tres formas de darlo. El token se
exporta como `GH_TOKEN` solo para `gh` y nunca se escribe en la salida ni en los errores.

Mejor la variable que `--token`: en la línea de órdenes, el token se ve con `ps`.

```bash
export GH_TOKEN=ghp_xxx
```

Scopes:

- Issues y etiquetas: `repo`.
- Proyectos (el kanban): `repo` y `project`. Hace falta un **token clásico (PAT)**: los fine-grained
  no sirven para los proyectos de una cuenta de usuario. Sin el scope `project`, las órdenes del
  kanban salen con el código 4.

## Repositorio

Se busca, por orden de preferencia, en:

1. `--repo OWNER/REPO`.
2. La variable `GH_REPO`.
3. El remoto `origin` de la carpeta actual, si es una URL de github.com (`https`, `ssh` o
   `git@github.com:`).

Si no sale ninguno (o `--repo` o `GH_REPO` no son `OWNER/REPO`), error de uso (código 2).
`github-issue.sh whoami` es la excepción: no necesita repositorio.

En el kanban, el dueño del proyecto (`--owner`, un usuario o una organización) es por defecto el del
repositorio. Con `--owner`, el repositorio pasa a ser opcional y solo se exige donde hace falta
(`create` sin `--no-link`, `ensure`, `link`, `unlink` y las tarjetas: `add`, `move`, `remove` e
`items`); en otro caso, código 2. Sin repositorio, `view` enseña los issues de cualquier repositorio.

## Salida y códigos de salida

- **Sin `--json`**: texto para personas, una línea por elemento y, en los listados, columnas separadas
  por tabuladores. `create` de issues escribe solo el número del issue, `comment` solo el id del
  comentario y `kanban create` y `ensure` solo el número del proyecto, para poder usarlos en un
  script.
- **Con `--json`**: un objeto JSON (o un array, en los listados) en **una sola línea**. Es el contrato
  para los programas que las llamen. Los campos de cada subcomando están en su `--help`.
- **Errores**: a stderr, en inglés, empezando por `<orden>: error: `. Los de la API acaban en
  `(HTTP nnn)` cuando se sabe el estado.
- **Corte por exceso de peticiones** (primario o secundario): código 6 y, en stderr, antes del error,
  una línea `rate limit; reset=<epoch>` (cuándo se recupera la cuota, en segundos Unix) o
  `rate limit; retry-after=60` (corte secundario, o si no se puede saber el reset).

| Código | Cuándo |
|---|---|
| 0 | Bien. |
| 1 | Error de GitHub o de `gh` no clasificado. |
| 2 | Uso incorrecto (opción desconocida, falta un argumento, repositorio no deducible). |
| 3 | No existe (issue, etiqueta, proyecto, columna). |
| 4 | Autenticación o permisos (sin token, token no válido, falta el scope `project`). |
| 5 | Falta un requisito (`gh` no instalado o demasiado antiguo, bash anterior a 4). |
| 6 | Corte por exceso de peticiones. |

Lo que se pide que exista y ya existe no es un error: añadir una tarjeta que ya está, mover a la
columna en la que ya está, quitar una etiqueta que el issue no tiene, cerrar un issue cerrado.

## `github-issue.sh`

| Subcomando | Qué hace |
|---|---|
| `create --title T` | Crea un issue (`--body` o `--body-file`, `--label`, `--assignee`, `--milestone`). Las etiquetas que no existan se crean antes. |
| `view NUMBER` | Muestra el issue (con `--comments`, también sus comentarios; con `--json`, cada uno lleva su `node_id` y su `url`). |
| `list` | Lista issues, sin pull requests, del más antiguo al más nuevo (`--state`, `--label`, `--assignee`, `--search`, `--limit`). |
| `edit NUMBER` | Cambia título, cuerpo, etiquetas o asignados (`--add-label`, `--remove-label`, `--add-assignee`, `--remove-assignee`...). |
| `comment NUMBER` | Añade un comentario (`--body` o `--body-file`). |
| `close NUMBER` | Cierra el issue (`--reason completed` o `not_planned`; `--comment` lo añade antes). |
| `reopen NUMBER` | Reabre el issue. |
| `status NUMBER [STATUS]` | Sin `STATUS`, da el issue status del issue y los posibles; con `STATUS`, lo cambia. Si el repositorio no tiene issue statuses, código 3. Con `--skip-closed`, un issue cerrado no se toca (ponerle un estado abierto lo reabriría) y sale con 0; con `--json`, devuelve el issue con `"skipped":true`. |
| `permission LOGIN` | Da el permiso de la cuenta en el repositorio: `admin`, `write`, `read` o `none` (también `none` si la cuenta no existe). |
| `comment-editors ID` | Da las cuentas que han editado un comentario (`ID`: su id numérico o su `node_id`), sin repetir. |
| `whoami` | Da la cuenta del token y sus scopes. No necesita repositorio. |
| `label list` | Lista las etiquetas del repositorio. |
| `label create NAME` | Crea una etiqueta (`--color`, `--description`); con `--force`, si existe la actualiza. |
| `label delete NAME` | Borra la etiqueta del repositorio. |

Mover un issue de columna es cosa del kanban (`github-kanban.sh move`).

## `github-kanban.sh`

Opciones propias, además de las globales:

| Opción | Qué hace |
|---|---|
| `--owner LOGIN` | Dueño del proyecto (usuario u organización). Por defecto, el del repositorio. |
| `--project NUMBER\|TITLE` | El proyecto: su número o su título exacto entre los del dueño (si hay varios con ese título, código 2). Obligatoria salvo en `create`, `ensure` y `list`. |
| `--field NAME` | El campo de selección única que hace de columnas. Por defecto `Status`. |

| Subcomando | Qué hace |
|---|---|
| `create --title T` | Crea el proyecto, lo enlaza al repositorio (salvo `--no-link`), deja las columnas de cada `--column C` (en orden; sustituyen a `Todo`, `In Progress` y `Done`, que son las de serie) y crea una vista de tablero `Kanban`. |
| `ensure --title T --column C[:COLOR]...` | Deja el kanban como se pide: busca el proyecto por su título, sin distinguir mayúsculas (o lo crea), lo enlaza al repositorio, deja esas columnas, en ese orden, y crea la vista de tablero si falta (`--view`, por defecto `Kanban`). Se puede repetir: solo escribe lo que cambia. |
| `list` | Lista los proyectos del dueño (con `--closed`, también los cerrados). |
| `view` | Muestra el proyecto con sus columnas, en orden, y las tarjetas de cada una; las que no tienen columna, en `(none)`. |
| `delete --yes` | Borra el proyecto (los issues no se tocan). Sin `--yes` no hace nada (código 2). |
| `link` / `unlink` | Enlaza o desenlaza el proyecto del repositorio. |
| `columns` | Lista las columnas, en orden: nombre, color y número de tarjetas. |
| `columns set C1 C2 ...` | Deja exactamente esas columnas, en ese orden. Las que ya existen (por nombre) se quedan como están, con sus tarjetas; las nuevas se crean y las que sobran se borran (si tienen tarjetas, solo con `--yes`). |
| `column add NAME` | Añade una columna (`--color`, `--description`, `--position`; por defecto, al final). |
| `column rename OLD NEW` | Cambia el nombre. Las tarjetas siguen en la columna. |
| `column edit NAME` | Cambia el color o la descripción (`--color`, `--description`). |
| `column move NAME --position N` | Cambia el orden (1 es la primera). |
| `column delete NAME` | Borra la columna; sus tarjetas quedan sin columna. Con tarjetas, solo con `--yes`. |
| `add NUMBER` | Añade el issue al tablero (y lo pone en la columna de `--column`, si se da). |
| `move NUMBER --column C` | Pone el issue en esa columna; si no está en el tablero, lo añade antes. |
| `remove NUMBER` | Quita la tarjeta del tablero (el issue no se toca). |
| `items` | Lista las tarjetas: número, título, columna y estado del issue (`--column`, `--state open\|closed\|all`). Con `--json`, además el issue status de cada una (`issue_status`, o `null`). |

- **Colores** de las columnas: `GRAY` (por defecto), `BLUE`, `GREEN`, `YELLOW`, `ORANGE`, `RED`,
  `PINK` y `PURPLE`, en mayúsculas o minúsculas.
- **Nombres de columna**: se comparan sin distinguir mayúsculas. Una columna que no existe es código 3,
  con la lista de las que hay.
- **Columnas con `ensure`**: el color es lo que va tras el último `:`, así que un nombre que lleve
  `:` necesita su color (`"Fase: uno:GRAY"`). Una columna que ya existe conserva sus tarjetas y, si
  no se pide otro, su color. Una que no se pide se borra solo si está vacía: si tiene alguna tarjeta
  (de cualquier tipo, también archivada), o si el token no puede ver todas las del proyecto, no se
  borra nunca y se queda al final. Para borrarla está `column delete`.
- **Varios proyectos con el mismo título**: `ensure` usa el único enlazado al repositorio; si no hay
  exactamente uno, código 2 y no escribe nada.
- **Cambiar columnas no mueve tarjetas**: toda operación de columnas manda a GitHub las columnas que
  se conservan con su `id`, así que sus tarjetas se quedan donde estaban.
- **Tarjetas**: solo se enseñan las que son issues del repositorio; las de pull requests, borradores
  e issues de otros repositorios no salen en `view` ni en `items`.

## Ejemplos

```bash
export GH_TOKEN=ghp_xxx                    # o --token ghp_xxx en cada llamada
n=$(github-issue.sh create --repo me/app --title "Login falla" --label bug --body-file nota.md)
github-kanban.sh create --repo me/app --title app --column Backlog --column Doing --column Done
github-kanban.sh move "$n" --repo me/app --project app --column Doing
github-issue.sh comment "$n" --repo me/app --body "Arreglado en abc123"
github-issue.sh close "$n" --repo me/app
github-kanban.sh view --repo me/app --project app --json
```

`ensure` deja el kanban listo tanto si existe como si no, así que un script lo puede lanzar cada vez
que arranca. Escribe el número del proyecto:

```bash
p=$(github-kanban.sh ensure --repo me/app --title app \
    --column Backlog --column Doing:YELLOW --column Done:GREEN)
github-kanban.sh move "$n" --repo me/app --project "$p" --column Doing
```

Más ejemplos, en una carpeta que es un clon con `origin` en github.com (sin `--repo`):

```bash
github-issue.sh list --state all --label bug --json
github-issue.sh edit 12 --add-label "needs review" --remove-label wip
github-issue.sh status 12 "In progress"
github-kanban.sh columns --project app
github-kanban.sh items --project app --column Doing --state open --json
github-kanban.sh columns set Backlog Doing Review Done --project app
github-kanban.sh column rename Doing "In work" --project app
```

## Cómo se prueba

Desde la raíz del kit:

```bash
python3 -m unittest discover -s github/tests
```

Son tests de `unittest` (sin dependencias, pero hace falta `jq`: si falta, se saltan). Lanzan las dos
órdenes como subproceso con un `gh` falso delante en el `PATH`, así que **ningún test habla con el GitHub
de verdad**: lo que comprueban es lo que las órdenes le piden a `gh`, su salida y sus códigos. Cómo
funciona el falso, en `tests/README.md`.

Lo que sí habla con GitHub es `tests/e2e.sh`, una prueba de punta a punta que **solo se lanza a mano**
(no la lanza `unittest`). Necesita un repositorio de pruebas y un token clásico con `repo` y `project`:

```bash
GITHUB_E2E_REPO=me/test GH_TOKEN=ghp_xxx github/tests/e2e.sh
GITHUB_E2E_REPO=me/test github/tests/e2e.sh --token ghp_xxx
```

Crea en esa cuenta dos etiquetas, un issue con dos comentarios y dos proyectos con columnas (todos con
`[e2e]` en el nombre), los mueve y los cambia, y al final (también si falla a medias) borra los proyectos,
cierra el issue como `not_planned` (GitHub no borra issues) y borra las etiquetas. Sin `GITHUB_E2E_REPO` o sin token, no hace nada: explica
cómo se lanza y sale con 0.
