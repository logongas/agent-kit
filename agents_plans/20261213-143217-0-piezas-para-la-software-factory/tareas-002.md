---
description: Fase 2 - github-issue.sh y github-kanban.sh ganan el código 6 de rate limit y el HTTP en los errores, permission, comment-editors, whoami, node_id y url en los comentarios, issue status en items, status --skip-closed y github-kanban.sh ensure.
---

# Fase 2 · github

Al acabar, `github-issue.sh` y `github-kanban.sh` hacen todo lo que la Software Factory hace hoy con su cliente Go
de GitHub. Siguen siendo genéricas (ADR-02 de `agents_wiki/github/ADR.md`): nada de nombres de columnas, etiquetas o
estados de la SF.

Cómo está hecho hoy:
- Los ficheros son `github/github-issue.sh`, `github/github-kanban.sh` y `github/lib/common.sh`:
  - `ghc_call` clasifica los errores, `ghc_error` y `ghc_die_last` los escriben, y las constantes `GHC_E_*` son los
    códigos;
  - en `github-kanban.sh`, las funciones `kb_*` hacen el trabajo, con `kb_gql` y `kb_gql_try` para GraphQL.
- Los tests están en `github/tests/`: `test_common.py`, `test_issue.py` y `test_kanban.py`, con el `gh` falso de
  `fakegh.py` y `fakes/gh`. Se lanzan con `python3 -m unittest discover -s github/tests`.
- Para añadir un subcomando: su `help_*`, el uso en `help_main`, `show_help`, el `case` de `main` y el `cmd_*`, que
  procesa sus opciones con `ghc_opt_value`.
- Las salidas JSON son una línea y los campos nuevos son aditivos.
- Cómo lo hace hoy la SF, como referencia de la API:
  - `software-factory/engine/internal/integraciones/github/`: `account.go`, `repo.go`, `comments.go` (`Editors`),
    `ensureboard.go`, `board.go`, `issues.go` y `transport.go`;
  - sus notas, en `agents_wiki/software-factory/integraciones/github/`.

- [✅] **Código 6 y HTTP en los errores** (`lib/common.sh`).
  - Constante `GHC_E_RATELIMIT=6`.
  - En `ghc_call`, la rama de «rate limit» (primario o secundario) sale con 6 en lugar de 1 y escribe en stderr
    `rate limit; reset=<epoch>`. El epoch sale de `gh api rate_limit` (`.resources.core.reset` o
    `.resources.graphql.reset`, según la llamada); en un corte secundario, o si esa llamada falla,
    `retry-after=60`.
  - Todo error con estado HTTP conocido (`GHC_HTTP`) lleva `(HTTP nnn)` al final del mensaje.
  - Se respeta el orden de reglas de `ghc_call` descrito en `agents_wiki/github/arquitectura.md`.
  - Tests en `test_common.py`: cambiar los de rate limit (hoy esperan 1) y añadir los del HTTP.
  - Hecho cuando pasan y la tabla de códigos de `github/README.md` tiene el 6.
- [✅] **`github-issue.sh permission LOGIN`.**
  - Llama a `GET repos/<repo>/collaborators/<login>/permission` y da su `.permission`: `admin`, `write`, `read` o
    `none`.
  - Un 404 (cuenta que no existe) da `none` con salida 0.
  - Texto: la palabra; `--json`: `{"login":..,"permission":..}`.
  - Tests con el `gh` falso. Hecho cuando pasan.
- [✅] **`github-issue.sh comment-editors ID`.**
  - `ID` es el id numérico de un comentario o su `node_id`. Con el número, se saca el `node_id` de
    `GET repos/<repo>/issues/comments/<id>`.
  - GraphQL `node(id:){... on IssueComment{userContentEdits(first:100, after:...){pageInfo{hasNextPage endCursor}
    nodes{editor{login}}}}}`, paginado.
  - Da los logins sin repetir, en el orden en que aparecen. Un editor nulo es `ghost`.
  - Texto: un login por línea; `--json`: `{"id":..,"node_id":..,"editors":[..]}`.
  - Un comentario que no existe sale con 3.
  - Tests, también un error GraphQL con HTTP 200. Hecho cuando pasan.
- [✅] **`github-issue.sh whoami`.**
  - Llama a `gh api -i user` y separa las cabeceras del cuerpo.
  - Da `login`, `id`, `name` y `scopes`, sacados de la cabecera `X-OAuth-Scopes`: `null` si falta (token de grano
    fino) y `[]` si está vacía.
  - Texto: `login<TAB>scopes separados por comas`; `--json`: el objeto.
  - No necesita `--repo`.
  - El `gh` falso aprende a devolver cabeceras con `-i` (una clave `headers` en las reglas, documentada en
    `github/tests/README.md`).
  - Tests: con permisos, sin la cabecera y con la cabecera vacía. Hecho cuando pasan.
- [✅] **`node_id` y `url` en los comentarios.**
  - `JQ_COMMENTS_JSON` de `github-issue.sh` añade `node_id` y `url` (el `html_url`).
  - Se actualizan la ayuda de `view` y `COMMENT_FIELDS` de `test_issue.py`. Hecho cuando pasan los tests.
- [✅] **`status N --skip-closed`.**
  - La consulta del issue lee también su `state`.
  - Con `--skip-closed` y el issue cerrado, sale con 0 sin escribir nada (en `--json`, el issue con un campo
    `"skipped":true`).
  - Sin la opción, el comportamiento no cambia.
  - Tests. Hecho cuando pasan.
- [✅] **Issue status en `github-kanban.sh items`.**
  - La consulta de `kb_read_cards` pide `status { name }` dentro del fragmento `... on Issue`.
  - `JQ_CARD_LINE` y el `read` que la procesa ganan el campo (antes del título, que va el último).
  - `items --json` da `issue_status` en cada tarjeta, o `null` si el repositorio no tiene issue status o la
    consulta no lo devuelve. No falla por eso: si GitHub da un error por el campo, se repite sin él.
  - Se actualiza la ayuda de `items`. Tests en `test_kanban.py`. Hecho cuando pasan.
- [✅] **`github-kanban.sh ensure --title T --column NOMBRE[:COLOR]... [--view NOMBRE]`.**
  - `--view` vale por defecto `Kanban`. Reutiliza las funciones `kb_*` que ya hay.
  - Pasos:
    1. Busca entre los proyectos del dueño los que tienen ese título, sin distinguir mayúsculas.
    2. Si hay varios, se queda con el único enlazado al repositorio (consulta `repositories` de cada uno); si no
       queda uno solo, sale con 2 y los lista sin escribir nada.
    3. Si no hay ninguno, lo crea.
    4. Lo enlaza al repositorio si no lo está.
    5. Deja las opciones del campo de columnas (`--field`, por defecto `Status`) como las columnas pedidas, en su
       orden y con su color (GRAY si no se da). Conserva el `id`, el color y la descripción de las que ya
       existen, salvo el color si se pide otro. Las que sobran se borran si no tienen tarjetas (mirando `count`
       como en `columns --json`) y, si tienen, se dejan al final.
    6. Crea una vista de tablero con ese nombre si no existe (la mutación que ya usa `cmd_create`).
  - Solo escribe lo que cambia: un segundo `ensure` igual no hace ninguna mutación.
  - Si falta el campo de columnas, sale con 3.
  - Salida: el número del proyecto; `--json`: `{number,id,title,url,columns:[{name,id,color,count}]}`.
  - Tests en `test_kanban.py`: crear, ya existe igual (sin mutaciones), columnas nuevas con color, sobrante sin
    tarjetas (se borra), sobrante con tarjetas (al final), sin vista (la crea), varios con el mismo título
    (desempate y salida 2), y título con otras mayúsculas.
  - Se añade un paso a `github/tests/e2e.sh`.
  - Hecho cuando pasan los tests.
- [✅] **Documentación de las órdenes.**
  - `github/README.md`: la tabla de códigos con el 6, las tablas de subcomandos de las dos órdenes y un ejemplo de
    `ensure`.
  - Ayudas `--help` de todo lo nuevo.
- [✅] **Comprobar que todo funciona.**
  - `python3 -m unittest discover -s github/tests` pasa entero.
  - `bash -n github/github-issue.sh github/github-kanban.sh github/lib/common.sh` no da errores.
  - `github-issue.sh --help` y `github-kanban.sh --help` muestran lo nuevo.
  - Si hay un repositorio de pruebas y un token (`GITHUB_E2E_REPO`), se lanza `github/tests/e2e.sh` y se apunta en
    la wiki lo comprobado contra la API real.
