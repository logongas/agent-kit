---
description: Cómo se prueba github/ - sin red con python3 -m unittest discover -s github/tests (el gh falso con sus reglas, sus cabeceras, su registro de llamadas y su jq de verdad, el driver de common.sh y qué cubre cada fichero de tests, con las clases base de columnas, de tarjetas y de ensure) y contra GitHub de verdad con tests/e2e.sh (qué necesita, cómo se lanza, qué comprueba, qué crea, qué no cubre y cómo se limpia).
---

# Pruebas de github/

Desde la raíz del kit:

```bash
python3 -m unittest discover -s github/tests
```

Van en la receta `just test-offline-slow`, sin `tests/e2e.sh`, que se lanza a mano.

Solo `unittest` y ningún test llama a GitHub. Hace falta `jq`: el `gh` falso lo usa para aplicar de verdad los
filtros `--jq` de las órdenes, y sin él los tests que usan el falso se saltan con `skipTest`. Cómo se usa el
falso, campo a campo, está en [`/github/tests/README.md`](/github/tests/README.md); esta página dice qué hay y
qué hay que respetar. Que el instalador enlace las órdenes no se prueba aquí, sino en los tests del instalador
(`GithubTest` en `/bin/tests/test_agent_kit_install.py`).

## El gh falso

- `tests/fakes/gh` es un script de Python que se pone el primero en el `PATH` y hace de `gh`. `tests/fakegh.py`
  (`FakeGh`) lo prepara: una carpeta de estado por test, reglas, lanzar una orden y leer lo que se llamó. Es el
  mismo esquema que el `sbx` falso de agent-sandbox.
- **Las respuestas son reglas** (`responses.json`): cada una dice qué tiene que contener la llamada (método,
  ruta, nombre de la mutación GraphQL, trozos de los argumentos...) y qué devuelve (`stdout`, `stderr`, `exit`).
  Gana la primera que casa; si ninguna casa, el falso sale con 1 y dice qué llamada no esperaba, así que un test
  falla si la orden hace una llamada que el test no previó.
- **Aplica `jq -r` de verdad** al `stdout` de la regla cuando la llamada lleva `--jq`. Es lo que prueba los
  filtros de las órdenes, que son donde está el formato de la salida. También imita `--paginate` (una página por
  elemento de `pages`, con el filtro aplicado a cada una), `--silent` y `-i`/`--include`: antes del cuerpo escribe
  la línea de estado y las cabeceras de la regla (`headers`), como `gh`, y `--jq` solo se aplica al cuerpo.
- **El registro** (`calls.jsonl`) guarda cada llamada con sus argumentos, el cuerpo que se mandó por `--input -`,
  la mutación o la consulta GraphQL y si había `GH_TOKEN` en el entorno. El valor del token solo está en su
  campo (`call.token`), nunca en los argumentos, para poder comprobar que llega a `gh` sin que se cuele en nada
  más.
- **El orden de las claves no es el de GitHub de verdad**: el falso usa `jq`, que deja las claves de un `tojson` en
  el orden del filtro, y el `gh` real las escribe en orden alfabético. Ni quien llama a las órdenes ni `e2e.sh`
  pueden depender del orden.
- Los errores de la API se imitan con `respond_http_error` (HTTP 4xx con su mensaje, `gh` sale con 1) y
  `respond_graphql_errors` (con `exit=0` llega como un HTTP 200 con `errors`, que es lo que hace GitHub).
- `gh --version` y `gh auth token` se configuran aparte (`set_version`, `set_session_token`), para probar un `gh`
  antiguo o la falta de sesión.
- **La carpeta de trabajo por defecto es una vacía que no es un repositorio**, para que ninguna prueba deduzca
  el `origin` del propio kit. Una prueba del `origin` crea el suyo.

## Los ficheros de tests

- `test_fakegh.py`: el propio falso (reglas, paginación, jq, registro, errores).
- `test_common.py`: `lib/common.sh`, a través de `tests/fakes/common-driver.sh`, un script de prueba que carga
  la librería, lee las opciones globales, hace `ghc_init` y ejecuta una sola cosa elegida por argumento (la
  fuente del token, el repositorio, `ghc_call`, `ghc_urlencode`, `ghc_json_str`, el fichero de cuerpo...). Cubre
  las cuatro fuentes del token y su orden, que el token no sale en stdout ni en stderr, las tres fuentes del
  repositorio y las formas de URL, un `gh` que falta o antiguo (5), y la clasificación de errores
  ([arquitectura.md](arquitectura.md)): 401, 403, 403 por scopes, 404, NOT_FOUND con HTTP 200, el `(HTTP nnn)`
  del mensaje y el corte por exceso de peticiones (6, con el reset de `core` o de `graphql` o `retry-after`).
- `test_issue.py`: cada subcomando de [github-issue.sh](github-issue.md) contra el falso, comprobando la llamada
  que se hace (método, ruta, cuerpo) y la salida en texto y en JSON. `PermissionTest` y `CommentEditorsTest`
  protegen sobre todo [ADR-09](ADR.md): que ningún fallo acabe en `none` ni en una lista vacía o a medias.
- `test_kanban.py`: cada subcomando de [github-kanban.sh](github-kanban.md) contra el falso, con las mismas
  comprobaciones (la llamada GraphQL y sus variables, la salida en texto y en JSON, los códigos de salida, que el
  token llega a `gh` y no se imprime). Todos los tests de una clase heredan de `KanbanBase`, que describe una
  cuenta de GitHub pequeña en atributos y, la primera vez que se lanza la orden (`sh()`), monta con ellos las
  reglas del falso: el dueño y el repositorio, los proyectos (`projects`, y `project`, el que se usa), el campo
  de las columnas (`field_name`, `options` con id, color y descripción), las tarjetas (`items`, el id de la
  opción de cada una, o `None` si no tiene columna) y a qué repositorios está enlazado el proyecto (`linked`).
  Un test cambia esos atributos, o añade sus propias reglas, antes de la primera llamada; gana la primera regla
  que casa. Ayudan a leer lo que pasó: `sequence()` (qué clase de llamada fue cada una, en orden), `mutations()`
  y `sent()`, que da las `singleSelectOptions` que mandó la orden. Como el falso no puede calcular lo que
  contesta GitHub a `updateProjectV2Field`, `will_write(...)` dice qué contesta en cada test. Lo que protegen
  estos tests es sobre todo ADR-03: que cada operación de columnas manda la lista entera, que las que se
  conservan llevan su `id` y que, si nada cambia, no se escribe.
  - Las clases de tarjetas heredan de `CardsBase`, que es `KanbanBase` con los items del proyecto y los issues
    de REST. `nodes` son los items con su contenido, en páginas de `page_size` (por defecto 3, para que
    haya varias páginas): tarjetas del repositorio, una con el mismo número que otra de `other/repo`,
    otra con el nombre del repositorio en otras mayúsculas, un pull request y un borrador. `issues` es lo que
    contesta REST para cada número de `o/r` (con el `node_id`, o `pull_request` si es uno); cualquier otro
    número es un 404. Una tarjeta sin columna o en una opción que ya no existe se prueba cambiando `nodes`.
    `nothing_written()` comprueba que no hubo ninguna mutación, que es lo que se exige a los errores (una
    columna o un issue que no existen) y a los que no hacen nada (mover a donde ya está). Las clases son
    `AddTest`, `MoveTest`, `RemoveTest`, `ItemsTest`, `ViewCardsTest` (las tarjetas dentro de `view`, con y sin
    columna, y sin repositorio) y `CardsTokenAndJsonTest` (el token llega a toda llamada de tarjetas y no se
    imprime, el JSON va en una línea y tiene la forma documentada, la ayuda no llama a `gh`).
    `ItemsIssueStatusTest` cubre el issue status de las tarjetas y la relectura sin él.
  - Las clases de `ensure` heredan de `EnsureBase` (otra `KanbanBase`). Protegen [ADR-08](ADR.md): que repetirlo
    no escribe nada y que no se borra una columna con items ni cuando no se han podido ver todos.

Para esto, las reglas del falso casan también con las variables de GraphQL (`gh.respond({"query": ...,
"variables": {...}})`), de modo que una misma consulta dé una respuesta u otra según el proyecto o el campo, y
usan `pages` en las consultas con `--paginate` (una página por elemento), que es como se devuelven las
conexiones de proyectos, tarjetas y repositorios.

## La prueba contra GitHub de verdad: `e2e.sh`

[`/github/tests/e2e.sh`](/github/tests/e2e.sh) es un script de bash, no un test de `unittest`: `discover` no lo
lanza. Comprueba lo que el falso no puede decir y se lanza a mano:

```bash
GITHUB_E2E_REPO=owner/repo GH_TOKEN=ghp_xxx github/tests/e2e.sh
GITHUB_E2E_REPO=owner/repo github/tests/e2e.sh --token ghp_xxx
```

- **Qué necesita**: un repositorio de pruebas donde se pueda escribir (`GITHUB_E2E_REPO=owner/repo`) y un token
  clásico con los scopes `repo` y `project` (`GH_TOKEN` o `--token`; los fine-grained no sirven para proyectos de
  una cuenta de usuario). Sin el repositorio o sin el token **no hace nada, explica cómo se lanza y sale con 0**; un
  `GITHUB_E2E_REPO` que no sea `OWNER/REPO` es código 2. Quita `GH_REPO` y `GITHUB_TOKEN` del entorno para que no se
  cuele otro repositorio ni otro token.
- **Qué comprueba de `github-issue.sh`**: `whoami`, `permission` (de la cuenta del token y de una que no existe),
  las etiquetas (crear y `--force`), `create`, `view`, `list`, `edit`, `comment` (con `--body` y `--body-file -`),
  `view --comments`, `comment-editors`, `status` (también `--skip-closed`), `close` y los códigos 3 y 4.
- **Qué comprueba de `github-kanban.sh`**: `create`, `move`, `column rename` y `columns set` (la tarjeta sigue en su
  columna), `ensure` sobre un proyecto que ya existe y sobre un título nuevo (lo crea, lo enlaza y crea la vista),
  `items` y `view`, y que repetir `ensure` o mover a la misma columna no escribe.
- **Cómo lo hace**: cada paso imprime `ok:` o `FAIL:` y para en el primero que falla. Las lecturas que siguen a una
  escritura se repiten hasta que cuadran, porque GitHub tarda unos segundos en enseñarla. Para comprobar que algo
  no escribe, pone delante del `gh` de verdad otro que apunta las llamadas que escriben.
- **Qué deja**: solo el issue cerrado (GitHub no borra issues). Crea dos etiquetas, un issue con dos comentarios y
  dos proyectos, todos con `[e2e]`, la fecha y el pid en el nombre; una trampa en `EXIT`, también si falla a
  medias, borra los proyectos, cierra el issue como `not_planned` y borra las etiquetas, sin parar si una de esas
  limpiezas falla (lo avisa por stderr).
- **Comprobado con**: GitHub real, `gh` 2.45.0, un token clásico y un repositorio de una cuenta de usuario. Lo que
  se sabe de cada orden gracias a ella está en [github-issue.md](github-issue.md#comprobado-contra-la-api-real) y
  [github-kanban.md](github-kanban.md#comprobado-contra-la-api-real).
- **Qué no cubre**: `add` y `remove` por sí solos (el `move` ejercita añadir y poner la columna, pero no
  `deleteProjectV2Item`), la paginación de más de una página, el filtro de los pull requests y borradores del
  tablero, las tarjetas archivadas, `status` en un repositorio sin issue status, `reopen`, `list --search`, los
  milestones y asignados, el corte por exceso de peticiones y los proyectos de una organización.

## Al añadir una orden o un subcomando

- Hacer los tests con el falso, comprobando la llamada (con `gh.calls(...)`) y la salida; no con `gh` de verdad.
- Si la orden usa GraphQL con `--jq`, probar también que un `errors` con HTTP 200 acaba en el código que toca.
- Una orden que cambia el estado de GitHub (crear, borrar) no se prueba contra GitHub desde estos tests: si hay
  que comprobarla de verdad, se añade un paso a `e2e.sh`, que limpia lo que crea.
- Lo que solo se puede saber contra GitHub de verdad (por ejemplo, lo que `e2e.sh` no cubre, ver
  [github-kanban.md](github-kanban.md) y [github-issue.md](github-issue.md)) se anota en la página
  de la orden, no se da por bueno porque el falso lo acepte.
