---
description: Por qué las órdenes de github/ van sobre gh api con el token en GH_TOKEN (y no sobre gh issue, gh project ni curl), por qué son genéricas y no saben nada de quien las llama, por qué cada cambio de columnas manda a GitHub la lista entera con el id de las que se conservan, por qué create de un kanban hace cada paso por separado y deja el proyecto si uno falla, por qué una tarjeta es solo un issue del repositorio (lo demás del proyecto no se enseña ni se toca), por qué el instalador del kit las enlaza siempre, sin opción para pedirlas, por qué el corte por exceso de peticiones sale con 6 y los errores dicen su HTTP, por qué ensure se puede repetir y no borra una columna con items, por qué permission y comment-editors fallan antes que dar un resultado que no consta, y qué se descartó en cada caso.
---

# Decisiones de github

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Las órdenes de github/ van sobre `gh api` con `GH_TOKEN`, no sobre `gh issue`/`gh project` ni `curl`

**Contexto:** se quería trabajar con issues, etiquetas, el issue status y los kanban de GitHub desde scripts y agentes, con
una interfaz estable (salida JSON, códigos de salida) y en máquinas o contenedores donde nunca se hizo
`gh auth login`. Los skills del kit usan `gh issue` y `gh label` con la sesión de `gh`, pero eso ata a quien
llama a tener esa sesión.
**Decisión:** las órdenes llaman a `gh api` (REST y GraphQL) y reciben el token por `--token` o por las variables
`GH_TOKEN` y `GITHUB_TOKEN`; `common.sh` lo deja en `GH_TOKEN` para `gh`, que le da preferencia sobre su sesión
guardada y no pide login. La sesión de `gh` es solo el último recurso. El formato de salida lo ponen las órdenes
con `gh --jq`, y el código de salida sale de clasificar el error de `gh` (ver
[arquitectura.md](arquitectura.md)).
**Alternativas descartadas:**
- *`gh issue`, `gh label` y `gh project`*: su salida es la de cada versión de `gh`, no la JSON de la API con los
  campos que se quiere fijar; y lo que las órdenes necesitan de GitHub (el issue status por GraphQL, y las
  mutaciones de los tableros de proyectos v2 de `github-kanban.sh`, como las opciones de un campo con su `id` o la
  vista de tablero) o no está en esas órdenes o no con el detalle que hace falta.
- *`curl` contra la API sin `gh`*: obligaría a reimplementar la paginación, GraphQL y el tratamiento de errores
  que `gh api` ya hace, y a llevar la autenticación a mano. `gh` con `GH_TOKEN` ya no necesita login.
- *Leer el token de un fichero (`--token-file`)*: la variable `GH_TOKEN` ya evita que el token se vea en `ps`;
  se puede añadir otro día.
- *Escribirlas en Python o con `jq`*: son órdenes de pocas líneas por subcomando y `gh` ya lleva su `jq` dentro,
  así que bash más `gh --jq` bastan sin más requisitos que `gh` y bash 4.
**Consecuencias:** hace falta `gh` 2.40 o posterior, pero no su login. Los errores se clasifican leyendo el texto
que escribe `gh` y el cuerpo de la respuesta, así que un cambio en esos textos puede descolocar un código de
salida: por eso la clasificación está en un solo sitio (`ghc_call`) y cubierta por tests. Los errores de GraphQL
llegan con HTTP 200 y hay que mirarlos aparte. Hacia fuera, cuando un código de salida junta cosas distintas,
quien llama las distingue por el mensaje, así que esos mensajes también son parte del contrato
([arquitectura.md](arquitectura.md)). Los tests necesitan un `gh` falso y un `jq` de verdad
([pruebas.md](pruebas.md)).

## ADR-02 · Las órdenes de github/ son genéricas: no saben nada de quien las llama

**Contexto:** el kit está sacando piezas independientes y reutilizables (como
[agent-sandbox](../agent-sandbox/ADR.md)). Estas son las de GitHub, y las usan o pueden usar un
skill, un script o una persona, cada uno con sus nombres de etiquetas y de estados.
**Decisión:** las órdenes no llevan nada de un uso concreto: ni los skills del kit ni
nombres, colores o estados por defecto propios (salvo los de serie de GitHub). Todo eso lo decide quien llama con
los argumentos. Su contrato son las opciones, la salida JSON en una línea y los códigos de salida. Los skills
`do-git-*` no las usan.
**Alternativas descartadas:**
- *Hacerlas a medida de los skills del kit o de un programa*: las ataría a un solo consumidor y a su forma de
  trabajar; cada consumidor usa la interfaz como cualquier otro.
- *Una sola orden `github.sh` con todo*: se prefirió una orden por cosa (issues, y aparte el tablero), cada una
  con su ayuda.
**Consecuencias:** quien las llama pasa siempre lo que es suyo (etiquetas, estados, repositorio). Los cambios de
la interfaz se hacen con cuidado, porque no se sabe quién las usa: la salida y los códigos de salida están
fijados en [arquitectura.md](arquitectura.md).

## ADR-03 · Cada operación de columnas manda a GitHub la lista entera, con el `id` de las columnas que se conservan

**Contexto:** las columnas de un kanban son las opciones de un campo de selección única, y se cambian con
`updateProjectV2Field`, que recibe la lista completa de opciones del campo y no un cambio sobre una. Cada tarjeta
guarda el id de la opción en la que está. Está medido que esa mutación conserva el id y las tarjetas de cada
opción que llega con su `id`, crea las que llegan sin él y borra las demás, también las de serie de un proyecto
nuevo.
**Decisión:** todas las operaciones de `github-kanban.sh` que cambian columnas (añadir, renombrar, editar, mover,
borrar, `columns set` y `ensure`) leen las opciones actuales, calculan la lista nueva en memoria y mandan la lista
entera. Las columnas que se conservan van siempre con su `id`, aunque cambien de nombre, de color o de posición;
las nuevas van sin él y las que se borran no van. Si la lista no cambia, no se manda nada.
**Alternativas descartadas:**
- *Mandar solo los nombres y colores, sin ids, y dejar que GitHub lo arregle*: cada opción sería nueva y las
  anteriores se borrarían, así que todas las tarjetas se quedarían sin columna. Renombrar o mover una columna
  sería, en la práctica, vaciar el tablero.
- *Hacer `rename` y `move` como borrar y volver a crear la columna*: el mismo problema, solo para esa columna.
**Consecuencias:** cada operación lee antes de escribir las opciones y también los items del proyecto, para no
borrar sin avisar una columna con tarjetas (`ensure` solo los lee si sobra alguna columna o hay que dar los
recuentos en JSON). La lectura y la escritura no están protegidas contra
otra escritura a la vez: si dos procesos cambian las columnas del mismo campo, gana la última lista que llega. Las
descripciones se reenvían tal como se leyeron, con los saltos de línea y tabuladores ya cambiados por espacios.
`create` es la única que manda todas las opciones nuevas, porque las de serie sobran
([github-kanban.md](github-kanban.md)).

## ADR-04 · `create` de un kanban hace cada paso por separado y, si uno falla, deja el proyecto creado y dice qué falló

**Contexto:** montar un kanban son varias llamadas a GitHub (crear el proyecto, enlazarlo al repositorio, dejar sus
columnas y crear la vista de tablero), y cualquiera de las posteriores a la primera puede fallar cuando el
proyecto ya existe.
**Decisión:** `createProjectV2` se llama sin repositorio y el enlace es una mutación aparte
(`linkProjectV2ToRepository`), seguida de las columnas y de la vista. Si un paso falla después de crear el
proyecto, el error dice que el proyecto `#N` (con su URL) se creó, cuál fue el paso que falló y sale con el código
de ese fallo; el proyecto no se borra.
**Alternativas descartadas:**
- *Crear el proyecto ya con `repositoryId` en una sola llamada*: junta en un solo error dos fallos distintos
  (crear y enlazar) y quien llama no sabría si el proyecto quedó creado.
- *Borrar el proyecto si falla un paso (deshacer)*: un borrado no se puede deshacer, y lo que queda se puede
  arreglar con otros subcomandos (`ensure`, `link`, `columns set`) o borrar con `delete --yes`, a gusto de quien
  llama.
**Consecuencias:** quien llama a `create` tiene que mirar el error para saber si quedó un proyecto a medias.
Volver a lanzar `create` crea otro proyecto con el mismo título (después, `--project` por título da código 2 por
estar repetido: hay que usar el número).

## ADR-05 · Una tarjeta es un issue del repositorio: lo demás que hay en el proyecto no se enseña ni se toca

**Contexto:** un proyecto v2 puede tener items de tres clases (issues, pull requests y borradores) y los issues
pueden ser de cualquier repositorio del dueño. Los subcomandos de tarjetas (`add`, `move`, `remove`, `items` y
`view`) hablan de un issue por su número, y un número solo identifica un issue dentro de un repositorio: el
`#1` del proyecto puede ser de dos repositorios a la vez.
**Decisión:** una tarjeta es un item cuyo contenido es un issue del repositorio con el que se trabaja
(`--repo`, `GH_REPO` u `origin`, comparado sin distinguir mayúsculas). Los pull requests, los borradores y los
issues de otros repositorios se ignoran: no salen en `view` ni en `items`, `move` y `remove` no los tocan y su
número no cuenta al buscar una tarjeta. `add`, `move`, `remove` e `items` exigen repositorio (código 2 si no
sale); `view` no, y sin él enseña los issues de cualquier repositorio.
**Alternativas descartadas:**
- *Enseñar todos los items, con su repositorio y su clase*: obligaría a cambiar la salida (número, título,
  estado) de todos los subcomandos y a que `move 1` tuviera que adivinar de qué repositorio es el `#1`. El
  contrato de la salida son los issues.
- *Dar error si hay items de otra clase*: un proyecto compartido con pull requests o con issues de otros
  repositorios dejaría de poder usarse con estas órdenes.
**Consecuencias:** los items del proyecto pueden ser más que las tarjetas que enseñan estas órdenes. Los
recuentos de columnas (`columns`, `column delete`, `columns set` y `ensure`) cuentan los items **de cualquier
clase**, porque una columna los contiene a todos y borrarla los deja sin columna: pueden dar más que lo que enseña
`items`. No cuentan los archivados, que solo mira `ensure` para decidir si borra una columna
([ADR-08](#adr-08--ensure-deja-un-kanban-como-se-pide-se-puede-repetir-y-no-borra-una-columna-con-items); ver
[github-kanban.md](github-kanban.md)). Que un pull request sea código 3 en `add`, `move` y `remove` (no es un
issue, aunque REST lo sirva igual) es consecuencia de esto.

## ADR-06 · El instalador enlaza siempre las órdenes de github/, sin opción para pedirlas

**Contexto:** para lanzar las órdenes por su nombre tienen que estar en `~/.local/bin`, y el kit tiene dos formas
de dejar allí un comando: siempre, como el de agent-progress, o solo si se pide con una opción, como las
aplicaciones.
**Decisión:** cada ejecución del instalador enlaza `github-issue.sh` y `github-kanban.sh`, también con
`--update` y desde el hook `post-merge`, sin ninguna opción ni entrada en `agents.config.json`, porque se quieren
tener siempre. `gh` es uno de los programas que instala si faltan; si aun así no está en el `PATH`, avisa y las enlaza igual. En Windows solo deja los enlaces, para
Git Bash.
**Alternativas descartadas:**
- *Enlazarlas a mano quien las quiera*: es un paso que repetir en cada máquina.
- *Pedirlas con `--github`, guardándolo en el config o solo en la máquina*: se quieren siempre, como
  agent-progress, y no hay nada que bajar ni compilar.
- *Un `.cmd` para Windows*: las órdenes son de bash y allí se usan desde Git Bash.
**Consecuencias:** quien instala el kit tiene las dos órdenes aunque no las use, y no hay opción para quitarlas.
Un fichero con ese nombre en `~/.local/bin` que no sea un enlace se respeta y se avisa. Instalarlas no las hace
menos genéricas (ADR-02).

## ADR-07 · El corte por exceso de peticiones sale con 6 y todo error de la API dice su estado HTTP

**Contexto:** quien llama y quiere reintentar necesita distinguir un corte por exceso de peticiones (hay que
esperar) de un fallo del servidor (se puede reintentar) y de una petición que GitHub no va a aceptar nunca.
**Decisión:** el corte, primario o secundario, tiene su propio código, el 6, y antes del error va a stderr una
línea `rate limit; reset=<epoch>` o `rate limit; retry-after=60`. El reset se pregunta con `gh api rate_limit`,
que no gasta cuota; los 60 segundos son para un corte secundario o si no se puede leer el reset. Además, todo
mensaje de error acaba en `(HTTP nnn)` cuando se sabe el estado
([arquitectura.md](arquitectura.md#llamar-a-la-api)).
**Alternativas descartadas:**
- *Salir con 1, como los demás errores de GitHub, y dejar el dato solo en el texto*: obliga a quien llama a
  leer el mensaje, que es el de `gh`, para saber si tiene que esperar.
**Consecuencias:** el código 1 no incluye el corte. Las órdenes no esperan ni reintentan: eso lo decide quien
llama.

## ADR-08 · `ensure` deja un kanban como se pide, se puede repetir y no borra una columna con items

**Contexto:** asegurar un tablero (buscarlo o crearlo, enlazarlo, dejar sus columnas y su vista) pide varias
llamadas, y quien lo hace al arrancar lo repite sin nadie delante. `create` no vale para eso: cada vez crea otro
proyecto.
**Decisión:** `github-kanban.sh ensure` busca el proyecto por título sin distinguir mayúsculas (con varios, se
queda con el único enlazado al repositorio), lo crea si no hay ninguno, y solo escribe lo que es distinto de lo
pedido. Las columnas que se conservan mantienen su `id` (ADR-03). Una columna que no se ha pedido solo se borra
si consta que está vacía: si tiene algún item, de cualquier clase y también archivado, o si no se han podido ver
todos los del proyecto, se queda detrás de las pedidas. No tiene `--yes`. Los pasos, en
[github-kanban.md](github-kanban.md#ensure).
**Alternativas descartadas:**
- *Que quien llama lo componga con los demás subcomandos*: son varias llamadas y no hay subcomando que cree la
  vista de un proyecto que ya existe.
- *Buscar el proyecto con `projectsV2(query:)`*: es una búsqueda que casa trozos del título (`bucl` encuentra
  `prueba-bucle`), así que daría proyectos con otro nombre; por eso se recorren todos.
**Consecuencias:** `ensure` puede dejar más columnas de las pedidas, y para borrarlas está `column delete`, que no
cuenta los items archivados: una columna que solo los tenga la borra sin pedir `--yes`, igual que `columns set`
([github-kanban.md](github-kanban.md#el-campo-y-las-columnas)). Con
varios proyectos con el mismo título y sin un único enlazado, no escribe nada y sale con 2. Si un paso falla no
deshace nada (como en ADR-04): al repetirlo sigue desde donde está.

## ADR-09 · `permission` y `comment-editors` fallan antes que dar un resultado que no consta

**Contexto:** con el permiso de una cuenta y con quién ha editado un comentario, quien llama decide de quién
fiarse. GitHub contesta con un 404 tanto si la cuenta no existe como si el repositorio no existe o el token no lo
ve.
**Decisión:** `permission` solo da `none` ante un 404 cuyo mensaje dice que no es un usuario (`is not a user`);
cualquier otro fallo, y una respuesta con un permiso que no sea `admin`, `write`, `read` o `none`, es un error y no
escribe ningún permiso. `comment-editors` no escribe una lista vacía ni a medias: si falla una página, falta un
dato o la última página leída dice que hay más, es un error.
**Alternativas descartadas:**
- *Dar `none` ante cualquier 404*: un repositorio mal escrito o un token sin acceso parecerían «nadie tiene
  permiso», y quien llama descartaría en silencio en vez de enterarse del fallo.
**Consecuencias:** `permission` depende del texto de GitHub: si cambiara, una cuenta que no existe daría código 3
en vez de `none`.
