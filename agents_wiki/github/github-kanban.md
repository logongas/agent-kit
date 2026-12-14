---
description: Cómo está hecho github-kanban.sh (proyectos v2 como kanban, sus columnas y sus tarjetas) - las opciones --owner, --project y --field, cómo se resuelven el dueño y el proyecto (número y, si no, título exacto), cómo se lee el campo de las columnas y cómo se cuentan sus items (los archivados no, salvo en ensure), cómo cambia las columnas mandando la lista entera con el id de las que se conservan, las reglas de cada operación de columnas, qué es una tarjeta y cómo se leen (issues del repositorio, con su issue status), cómo funcionan add, move, remove, items y view con tarjetas, los pasos de create y de ensure y qué pasa si uno falla, link y unlink idempotentes y qué se ha comprobado contra la API real y qué no.
---

# github-kanban.sh

`/github/github-kanban.sh` gestiona un [kanban](glosario.md) de GitHub: un proyecto v2 cuyas
[columnas](glosario.md) son las opciones de un campo de selección única (`Status` por defecto). Crea, lista,
ve, borra, enlaza y desenlaza proyectos, deja un tablero como se le pide (`ensure`), gestiona sus columnas y
mueve las [tarjetas](glosario.md) (los issues del tablero) de una columna a otra. Las
opciones globales, la salida y los códigos de salida comunes a toda la carpeta están en
[arquitectura.md](arquitectura.md); los subcomandos, sus opciones y sus campos JSON, en
`github-kanban.sh --help` y `github-kanban.sh SUBCOMANDO --help`, que es donde se consultan (esta página no los
copia).

Todo va con `gh api graphql` ([ADR-01](ADR.md)). Los proyectos piden el scope `project` en el token, y un token
fine-grained no sirve para los proyectos de una cuenta de usuario.

## Opciones propias

Además de las globales, y válidas en cualquier posición dentro de cada subcomando:

- `--owner LOGIN`: el dueño del proyecto (usuario u organización). Por defecto, el dueño del repositorio. Con
  `--owner` el repositorio es opcional (`kb_init` llama a `ghc_init --repo-optional`) y lo exige solo quien lo
  necesita (`kb_require_repo`): `create` sin `--no-link`, `ensure`, `link`, `unlink` y las tarjetas (`add`, `move`, `remove`
  e `items`, que hablan de los issues del repositorio). `view` no lo necesita (ver [Las tarjetas](#las-tarjetas)).
- `--project NUMBER|TITLE`: el proyecto. Obligatoria salvo en `create`, `ensure` (que usa `--title`) y `list`; sin
  ella, código 2 antes de llamar a GitHub.
- `--field NAME`: el campo cuyas opciones son las columnas. Por defecto `Status`. `create` no la admite: sus
  columnas van siempre en `Status`.

## Cómo está el script

Los filtros `--jq` y el estado compartido van al principio, después la ayuda (un `help_*` por subcomando), los
ayudantes `kb_*` y un `cmd_*` por subcomando. `main` solo despacha los subcomandos que existen, y la ayuda
solo lista esos.

- Lo que leen las consultas llega como líneas de texto sacadas con `gh --jq` y se carga en variables y arrays
  (`PROJECT_*`, `FIELD_ID`, `OPT_IDS`/`OPT_NAMES`/`OPT_COLORS`/`OPT_DESCS`, que son arrays paralelos en el orden
  de las columnas). Las opciones del campo van separadas por el carácter 0x1f y no por tabuladores, porque
  `read` colapsa los tabuladores y se perderían los campos vacíos (el color y la descripción pueden estarlo).
- `kb_gql` y `kb_gql_try` envuelven el filtro como en `github-issue.sh`: si la respuesta trae `errors`, el
  filtro devuelve el cuerpo entero para que `ghc_call` lo clasifique (ver [arquitectura.md](arquitectura.md)).
  `kb_gql` sale con el código del error; `kb_gql_try` lo devuelve, para los pasos que tienen que contar qué falló.
- Las variables de GraphQL que son texto o números van con `-f` y `-F`; las que no son escalares (la lista de
  opciones) van en el cuerpo de la petición por `--input -` (`kb_gql_body_try`).

## El dueño y el proyecto

`kb_resolve_owner` busca el dueño (código 3 si no existe) y su tipo; con `--with-repo` también el id del
repositorio. `kb_resolve_project` resuelve `--project`:

1. Si es un número (de 1 a 9 dígitos ASCII, listados uno a uno como en `github-issue.sh`), pide ese proyecto
   del dueño.
2. Si no es un número, o ningún proyecto tiene ese número, lo busca como **título exacto, distinguiendo
   mayúsculas**, entre todos los proyectos del dueño, abiertos y cerrados. Por eso un proyecto que se llama
   `2024` se encuentra con `--project 2024`.
3. Sin ninguno, código 3; con varios con ese título, código 2 diciendo sus números (hay que usar el número).

## El campo y las columnas

`kb_load_field` lee el campo `--field` del proyecto y deja sus opciones en los arrays `OPT_*`.

- **Un campo que no existe** es código 3 `field not found`: GitHub contesta `field: null` y se mira por separado
  de un error. **Uno que existe pero no es de selección única** también es 3, con otro mensaje (el fragmento
  de selección única no devuelve nada).
- **La descripción de una columna se lee con los saltos de línea y los tabuladores cambiados por espacios**, así
  que cualquier escritura que reenvíe una columna con ese texto la guarda ya con espacios.
- **Contar los items** (`kb_count_items`) recorre todos los del proyecto, paginando, y suma por id de opción
  (más los que no tienen columna). **Cuenta items de cualquier tipo** (issues de cualquier repositorio, pull
  requests y borradores), no solo las [tarjetas](glosario.md): una columna los contiene a todos y borrarla los
  deja a todos sin columna, así que `--yes` también hace falta para una columna que solo tenga un pull request.
  Se hace antes de cambiar nada y sigue valiendo después, porque las opciones que se conservan conservan su id.
- **Los items archivados no se cuentan**: la conexión `items` de GraphQL solo los da si se piden
  (`archivedStates`) y `kb_count_items` no los pide. Por eso **`column delete` y `columns set` borran sin pedir
  `--yes` una columna que solo tenga items archivados**, y esos items pierden su columna. `ensure` no usa esa
  función para decidir qué borra, sino `kb_read_usage_try`, que sí los pide ([`ensure`](#ensure)).

## Cómo se cambian las columnas

Las operaciones de columnas (`column add`, `rename`, `edit`, `move`, `delete` y `columns set`) siguen el mismo
camino, decidido en [ADR-03](ADR.md) (`ensure`, que manda la lista entera igual, la calcula por su cuenta:
[`ensure`](#ensure)):

1. `kb_columns_open`: resuelve el proyecto, lee el campo y sus opciones, cuenta las tarjetas y guarda una
   firma de las opciones (ids, nombres, colores y descripciones).
2. El subcomando cambia los arrays `OPT_*` en memoria (`kb_insert_option`, `kb_remove_option`, o a mano).
3. `kb_columns_commit`: si la lista se ha quedado vacía, código 2 (un campo necesita al menos una columna); si
   la firma ha cambiado, `kb_write_options` manda **la lista entera** a `updateProjectV2Field`, cada opción que
   se conserva **con su `id`**, las nuevas sin él y sin las que se borran; y por último imprime las columnas que
   resultan, igual que `columns` (después de escribir, los arrays se rellenan con lo que contesta GitHub, con
   los ids de las nuevas).

`updateProjectV2Field` conserva el id y las tarjetas de cada opción que llega con su `id`, crea las que van sin
él y borra las demás, también las de serie de un proyecto nuevo (medido).

**Si nada cambia, no se manda nada a GitHub** (es lo que hace idempotentes a `column add` de una columna que ya
existe, a `rename` al mismo nombre y a `move` donde ya está), y se imprimen las columnas igualmente.

Reglas de cada operación:

- **Nombres de columna**: se comparan sin distinguir mayúsculas (`kb_find_option`). Una columna que no existe es
  código 3 con la lista de las que hay.
- **Colores**: los de GitHub (`GRAY`, `BLUE`, `GREEN`, `YELLOW`, `ORANGE`, `RED`, `PINK`, `PURPLE`), en
  mayúsculas o minúsculas; otro valor es código 2 al leer la opción, antes de llamar a nada. Por defecto
  `GRAY`.
- **Posiciones** (`--position`): un entero de 1 o más; 1 es la primera y una posición más allá del final es la
  última. Cero, negativo o no numérico, código 2.
- **`column add`**: una columna que ya existe no es un error y no cambia nada, aunque el color o la descripción
  que se den sean otros. Sin `--position`, al final.
- **`column rename OLD NEW`**: `NEW` igual a otra columna es código 2. Cambiar solo las mayúsculas de la misma
  columna sí vale.
- **`column edit`**: sin `--color` ni `--description`, código 2; `--description ""` quita la descripción.
- **`column delete`**: con tarjetas exige `--yes` (código 2 sin él; las archivadas no cuentan, ver
  [El campo y las columnas](#el-campo-y-las-columnas)); las tarjetas se quedan en el proyecto sin columna. Borrar
  la única columna que queda es código 2 en local, sin llamar a GitHub.
- **`columns set C1 C2 ...`**: deja exactamente esas columnas en ese orden. Las que ya existen (por nombre)
  se conservan tal cual, con su id, su color, su descripción y sus tarjetas, aunque el nombre que se dé difiera
  en mayúsculas; las nuevas se crean `GRAY`; las que sobran se borran, y si alguna tiene tarjetas hace falta
  `--yes` (si no, código 2 con la lista de las que perderían tarjetas). Un nombre vacío, repetido o una lista
  vacía son código 2. `--yes` en `columns` sin `set` también.

## Las tarjetas

Una tarjeta es un item del proyecto cuyo contenido es **un issue del repositorio** ([ADR-05](ADR.md)). Los pull
requests, los borradores y los issues de otros repositorios que haya en el proyecto no son tarjetas: ningún
subcomando de tarjetas los enseña ni los toca, y un número de issue siempre es el de este repositorio.

**Cómo se leen** (`kb_read_cards`): una consulta con `items(first: 100, after: $endCursor)` y `--paginate` trae,
de cada item, su id, su valor del campo de las columnas (`fieldValueByName`, con `name` y `optionId`) y su
contenido como `... on Issue { number title state status { name } repository { nameWithOwner } }`, donde `status`
es el [issue status](glosario.md) del issue. La consulta no pide los archivados, así que una tarjeta archivada no
sale en `view` ni en `items`. Un pull request o un borrador
no encajan en ese fragmento y llegan con el contenido vacío, sin `number`: el filtro `--jq` se queda con los que
lo tienen y, si hay repositorio, con los que tienen `nameWithOwner` igual al de `--repo` **sin distinguir
mayúsculas** (GitHub puede devolver el nombre con otras mayúsculas). Cada tarjeta sale como una línea con
campos separados por 0x1f (`JQ_CARD_LINE`, con el título al final y sus tabuladores y saltos de línea cambiados
por espacios) y se carga en arrays paralelos `CARD_*` (id del item, número, estado en minúsculas, id de la opción
y nombre de la columna, issue status, título). `kb_find_card` busca una por número de issue.

**Si GitHub falla por el campo `status`** (el esquema no lo tiene, o el error apunta a él:
`kb_issue_status_failed`), las tarjetas se vuelven a leer sin ese campo y el issue status queda vacío. Vale para
todos los subcomandos que leen tarjetas, no solo para `items`. Cualquier otro error (también el corte por exceso
de peticiones y los de permisos) no se reintenta.

**Comprobaciones, antes de escribir nada.** Primero las que no llaman a GitHub: el número de issue (un entero
positivo, 2 si no lo es) y, en `move`, que haya `--column`. Después `kb_cards_open`, común a los cuatro
subcomandos: `--project` (2), requisitos, repositorio (2) y token, y el proyecto (3). Luego, si hay `--column`,
que la columna exista (3, con la lista de las que hay), y solo entonces se leen las tarjetas y se pregunta por el
issue. Así un error de uso o una columna que no existe no hacen llamadas inútiles ni dejan nada escrito.

**Cómo contesta GitHub a lo que ya no está** (medido): `addProjectV2ItemById` con un issue que no existe y
`updateProjectV2ItemFieldValue` con un item borrado dan `NOT_FOUND`; con un id de opción que no es del campo, la
mutación contesta HTTP 200 con `type: VALIDATION`, no `UNPROCESSABLE`. `addProjectV2ItemById` de un issue que ya
tiene tarjeta devuelve el mismo item.

- **`add NUMBER [--column C]` y `move NUMBER --column C`** son la misma función (`cmd_card_put`): `move` exige
  `--column`, `add` no.
  - Si el issue **ya tiene tarjeta**, se reutiliza su item: no se llama a REST ni a `addProjectV2ItemById`.
    Si no la tiene, se lee su `node_id` con `GET repos/{o}/{r}/issues/N` (`kb_issue_node_id`: 404 es código 3
    y **un pull request es código 3** también, aunque REST lo devuelva como issue) y se añade con
    `addProjectV2ItemById`.
  - La columna se escribe con `updateProjectV2ItemFieldValue` **solo si la tarjeta no está ya en ella**: mover a
    la columna en la que está no escribe nada. **`add` sin `--column` nunca cambia la columna**: añade la
    tarjeta sin columna o deja la que tiene.
  - Si la tarjeta se acaba de añadir y falla ponerla en la columna, el error dice que el issue ya está en el
    proyecto pero que la columna falló (y sale con el código del fallo); la tarjeta se queda sin columna. Con una
    tarjeta que ya estaba, es un error normal.
  - Salida: número, id del item y columna (`(none)` si no tiene), separados por tabuladores; con `--json`,
    `number`, `item_id` y `column` (`null` si no tiene).
- **`remove NUMBER`** quita la tarjeta con `deleteProjectV2Item` (el issue no se toca). Si el issue no está en el
  tablero **no es un error y no escribe nada**, pero antes mira por REST que el issue existe (404 es código 3,
  también si es un pull request), para no dar por bueno un número que no es de nada. Sin `--json` no escribe
  nada; con `--json` escribe `number`, `item_id` (`null` si no estaba) y `removed`. Este JSON no estaba en la
  especificación: lo ha decidido la implementación.
- **`items [--column C] [--state open|closed|all]`** lee siempre el campo de las columnas antes que las
  tarjetas: con un campo que no existe, `fieldValueByName` da `null` sin error, y sin esa lectura un campo
  borrado o renombrado daría todas las tarjetas sin columna en vez de código 3. Lista las tarjetas en el orden de
  GitHub. El estado es el del
  issue (`all` por defecto; otro valor, código 2) y `--column` una columna que tiene que existir (código 3; un
  filtro sin tarjetas no es un error y da una lista vacía). Texto: número, título, columna (`(none)` si no tiene)
  y estado, separados por tabuladores; JSON: un array de `number`, `title`, `state`, `column`, `issue_status`
  (`null` si no tiene o GitHub no lo da) e `item_id`. El issue status solo sale en JSON.
- **`view`** lee el campo y las tarjetas y enseña cada columna, en orden, con las suyas (en texto, una línea
  `#N (estado) título` bajo cada columna). El grupo **sin columna** (`(none)` en texto y una entrada con `name` y
  `color` a `null` en JSON) solo sale si hay alguna tarjeta sin columna o en una opción que ya no está en el
  campo; si no, no hay grupo. A diferencia del resto, **`view` no necesita repositorio**: con `--owner` y sin
  `--repo` enseña los issues de cualquier repositorio que haya en el proyecto, porque no hay con qué compararlos.
- **Como en todas las opciones, el valor de `--column` es el token siguiente aunque empiece por `--`**: un valor
  vacío es código 2.

## `create`

Los pasos van por separado ([ADR-04](ADR.md)); crear el proyecto, enlazarlo y crear la vista son funciones
(`kb_create_project`, `kb_link_try` y `kb_create_view_try`) que comparte con `ensure`:

1. El dueño y, si se va a enlazar, el repositorio.
2. `createProjectV2` sin repositorio.
3. `linkProjectV2ToRepository` (salvo `--no-link`).
4. Las columnas, **solo si hay `--column`**: se lee el campo `Status`, se descartan las de serie (`Todo`, `In
   Progress`, `Done`) y se manda una lista nueva: todas las pedidas, en ese orden, sin id y `GRAY`. Sin
   `--column` se quedan las de serie. Un `--column` vacío o repetido es código 2 antes de llamar a nada.
5. `createProjectV2View` con el nombre `Kanban` y la disposición de tablero.

Sin `--json` escribe solo el número del proyecto. No es idempotente: lanzarlo dos veces crea dos proyectos.

## `ensure`

`ensure --title T --column NOMBRE[:COLOR]... [--view NOMBRE]` deja el kanban del repositorio como se pide y se
puede repetir: solo escribe lo que es distinto, y si ya está así no hace ninguna mutación ([ADR-08](ADR.md)).

1. Valida los argumentos sin llamar a GitHub. Hace falta al menos un `--column`; el color es lo que va tras el
   **último** `:`, así que un nombre que lleve `:` necesita su color (`Fase: uno:GRAY`). Un nombre repetido (sin
   distinguir mayúsculas) es código 2.
2. Busca entre todos los proyectos del dueño, **también los cerrados** (que no reabre), los que se llaman `T` sin
   distinguir mayúsculas; el título tiene que ser entero. Con varios, se queda con el único enlazado al
   repositorio; si no hay exactamente uno, código 2 con la lista (`kb_ensure_project`).
3. Sin ninguno, lo crea.
4. Lee el campo de las columnas (`--field`; sin él, código 3) y, en un proyecto que ya existía, si está enlazado y
   si tiene una vista **de tablero** llamada `--view` (`Kanban` por defecto; sin distinguir mayúsculas, y una
   vista de tabla con ese nombre no cuenta).
5. Calcula la lista de columnas: primero las pedidas, en su orden. Una que ya existe (por nombre, sin distinguir
   mayúsculas) conserva su `id`, su nombre, su descripción y su color, salvo que se pida otro color; una nueva es
   `GRAY` si no se da. Detrás, las que sobran y no se pueden borrar.
6. Enlaza, escribe las columnas si la lista ha cambiado y crea la vista si falta.

**Cuándo borra una columna que sobra** (`kb_read_usage_try`): solo si ningún item la tiene, de cualquier clase y
**también los archivados**, y consta que se han visto todos: tantos como dice `totalCount` y ninguno oculto al
token (de tipo `REDACTED` o sin tipo). Si no consta, se quedan todas las que sobran.

Sin `--json` escribe solo el número del proyecto; con `--json`, `number`, `id`, `title`, `url` y `columns` (cada
una con `name`, `id`, `color` y `count`, que como en `columns` no cuenta los archivados).

Lo que conviene saber:

- En un proyecto recién creado, una columna pedida que se llame como una de serie (`Todo`, `In Progress`,
  `Done`) es esa, con su color y su descripción de serie, no una `GRAY` como en `create`.
- Todo lo de un proyecto que ya existe se lee antes de la primera escritura, así que un error al leer lo deja como
  estaba.
- Si un paso falla después de crear el proyecto, el error dice que `#N` se creó y en qué paso
  ([ADR-04](ADR.md)); repetir `ensure` sigue desde ahí.
- `ensure` no crea campos: con un `--field` que un proyecto nuevo no tiene, crea el proyecto y sale con 3.

## `list`, `view`, `delete`, `link` y `unlink`

- **`list`** recorre las páginas de proyectos del dueño y enseña los abiertos; con `--closed`, también los
  cerrados.
- **`view`** enseña el proyecto y sus columnas en orden, cada una con sus tarjetas (ver
  [Las tarjetas](#las-tarjetas)).
- **`delete`** exige `--yes`, y lo comprueba antes de llamar a GitHub (código 2). Borra el proyecto con sus
  tarjetas; los issues no se tocan.
- **`link` y `unlink`** necesitan repositorio. Miran primero a qué repositorios está enlazado el proyecto (pagina)
  y solo llaman a la mutación si el estado cambia, así que enlazar un proyecto ya enlazado o desenlazar uno que
  no lo está no es un error. No escriben nada, o el proyecto con `--json`.

## Comprobado contra la API real

Los tests usan un `gh` falso ([pruebas.md](pruebas.md)); lo que depende de cómo responde GitHub se comprueba con
[`tests/e2e.sh`](pruebas.md#la-prueba-contra-github-de-verdad-e2esh) (`gh` 2.45.0, un token clásico, proyectos de
una cuenta de usuario):

- `createProjectV2View` crea la vista `Kanban` como tablero (`BOARD_LAYOUT`), y el proyecto queda enlazado al
  repositorio.
- `updateProjectV2Field` acepta el `id` de cada opción en `singleSelectOptions`: la tarjeta sigue en su columna
  tras `column rename` y `columns set`.
- `addProjectV2ItemById` y `updateProjectV2ItemFieldValue` añaden la tarjeta y le ponen la columna.
- El issue status de las tarjetas (`items` lo da en `issue_status`), las vistas y los items con los archivados:
  `ensure` borra la columna vacía que sobra, así que `totalCount` coincide con lo que lee.
- Repetir `ensure` y mover a la columna en la que ya está no escriben nada, y una columna que no existe es código 3.
  Mover a un proyecto que no existe, o un issue que no existe, también.

**Sin comprobar**:

- `add` y `remove` por sí solos, y con ellos `deleteProjectV2Item`.
- La paginación de más de una página de las conexiones (`projectsV2`, `items`, `repositories`).
- Que un pull request o un borrador lleguen con el contenido vacío (sin `number`) al fragmento `... on Issue`, que
  es en lo que se apoya el filtro de las tarjetas.
- Las tarjetas archivadas.
- `ensure` con varios proyectos con el mismo título.
- Con qué texto falla GitHub al pedir `status` en un repositorio sin issue status, o si siquiera falla:
  `kb_issue_status_failed` lo supone. Si fuera otro, los subcomandos de tarjetas darían código 1 en vez de
  leerlas sin él.

## Lo que no hace

No usa `gh project`, no toca issues ni pull requests (de un issue solo toca su tarjeta) y no crea campos. De las
vistas solo crea una de tablero (`create`, la `Kanban`; `ensure`, la de `--view`) y no cambia ni borra ninguna.

Tampoco toca la sincronización del proyecto con el issue status: la API no deja leerla ni cambiarla
(`UpdateProjectV2Input` solo admite `title`, `shortDescription`, `readme`, `closed` y `public`, y los workflows
del proyecto solo se pueden leer y borrar), así que se apaga a mano en la web.
