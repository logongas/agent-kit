---
description: Por qué el cliente de GitHub clasifica errores, pagina, crea el tablero y se prueba como lo hace y qué se descartó.
---

# Decisiones del cliente de GitHub

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Los errores GraphQL se clasifican con una copia de la respuesta que el transporte deja en un hueco del ctx

**Contexto:** los errores GraphQL se tienen que clasificar igual que los de REST: por el
código HTTP si no es 200 y por el `type` de cada error si llega con 200. githubv4
(shurcooL/graphql) no deja ver ninguna de las dos cosas: con un no 200 da un error de texto sin
tipo, y con 200 solo decodifica `message` y `locations`. Además, GitHub no siempre usa
`UNPROCESSABLE` para lo que REST daría como 422: un id de opción de `Status` que no es del campo
(una opción ajena o una borrada de verdad) llega con 200 y `type: VALIDATION` (medido, ver
[github.md](comportamiento-de-la-api.md#cómo-se-comportan-de-verdad-las-bibliotecas-y-la-api)).
**Decisión:** `client.query` mete en el ctx un hueco (como hace `httptrace`) y `rateTransport`
apunta ahí una copia de la respuesta y de su cuerpo, sin interpretarla. Con ella, `query` decide:
- si no es 200, la pasa por `gogithub.CheckResponse`, que da los mismos tipos que REST y así
  `classify` es una sola función para los dos;
- si es 200 con `errors`, un `RATE_LIMITED` en **cualquier** posición manda sobre el primer error
  (si hay que esperar, da igual qué más haya fallado); si no, se clasifica el primero por su
  `type`, y un `type` permanente lleva el código HTTP equivalente (`NOT_FOUND` 404, `FORBIDDEN`
  403, `UNPROCESSABLE` y `VALIDATION` 422), para que el «del tablero» de `classify` (un tablero desaparecido, que `boardOp` rehace)
  valga igual para REST y GraphQL. `VALIDATION` como 422 lo decidió la persona: GitHub lo da en `updateProjectV2ItemFieldValue` con un
  id de opción de `Status` que no es del campo, que es lo que deja una opción borrada, y como
  infraestructura se reintentaría para siempre sin rehacer el tablero;
- con error, los datos parciales de la respuesta no se usan.

Las mutaciones van por un `client.mutate` igual.
**Alternativas descartadas:** un `graphQLTransport` que convierta los errores, en una capa aparte
o dentro de `rateTransport`: rompe el contrato de `http.RoundTripper` (no interpretar la
respuesta) más allá de la única excepción, el cupo. Mirar solo el primer error: un `RATE_LIMITED`
detrás de otro error se tomaría por un fallo del issue o por infraestructura y no se esperaría
hasta `Reset`. Usar los datos parciales: quien llama no sabría qué parte vale. Dejar `VALIDATION`
como infraestructura: `SetColumn` con una opción borrada se reintentaría para siempre y `boardOp`
no rehará el tablero.
**Consecuencias:** ninguna llamada GraphQL usa `c.gql` directamente. Un 200 sin `errors` que no
se puede decodificar (una struct de consulta mal escrita) queda como infraestructura y se
reintentaría para siempre: las consultas se prueban con respuestas reales. Con `board`, cualquier
`NOT_FOUND` es `*BoardGoneError`, también el de un id que no es del tablero (el `issueNodeID` de
`AddCard` de un issue que no existe, el item de `SetColumn` que la persona ha quitado): `boardOp`
rehace el tablero sin necesidad y repite con el mismo id (medido).

## ADR-02 · go-github va sin su comprobación de cupo, y un límite que no dice hasta cuándo esperar es infraestructura

**Contexto:** el cliente no guarda el cupo entre llamadas: lo lee de la respuesta en curso
(decisión de la persona). go-github v93, por su cuenta, sí lo guarda: tras
una respuesta con `X-RateLimit-Remaining: 0` corta las peticiones siguientes con su propio
`*RateLimitError` sin salir a la red, y mientras dura un `Retry-After` con `*AbuseRateLimitError`.
Ninguno de los dos es `*ErrorResponse`.
**Decisión:** go-github va con `WithDisableRateLimitCheck`: toda petición sale a la red y el cupo
lo decide solo `rateTransport`. Lo que no es `*github.RateLimitError` del paquete (un
`*AbuseRateLimitError`, el `*RateLimitError` de go-github, un 429 sin cabeceras, un 403 de cupo
sin `Retry-After` ni `X-RateLimit-Reset`, un `RATE_LIMITED` de GraphQL sin cabeceras) es
infraestructura, nunca `*PermanentError`.
**Alternativas descartadas:** dejar la comprobación de go-github: sería un estado de cupo oculto,
y su error no lleva el `Reset` del paquete. Tomar el límite secundario
como `*PermanentError`: repetir sí lo arregla, y contaría como fallo del issue.
**Consecuencias:** un límite sin hora de espera se reintenta con la espera de infraestructura de
`infra` (1, 2, 5, 10… min). Nunca se usa la consulta `rateLimit`. Lo que gasta una llamada se mide
con `X-RateLimit-Remaining` de las propias respuestas: `GET /rate_limit` no lo gasta, pero tampoco
refleja el gasto al momento.

## ADR-03 · Cada petición a GitHub tiene un plazo de 60 s, en el `http.Client`

**Contexto:** las peticiones a GitHub no tenían plazo. Sin
él, una conexión colgada para la factoría para siempre. GitHub corta en su lado las que pasan de
10 s.
**Decisión:** 60 s por petición, del envío al final del cuerpo, en el `http.Client` de los dos
clientes (REST y GraphQL). `newWithURLs` recibe el plazo para que las pruebas usen uno corto.
**Alternativas descartadas:** el plazo en el ctx: el error no llevaría la URL y se confundiría con
la parada. En `factory.infra`: mide la operación entera, con todas sus páginas.
`Transport.ResponseHeaderTimeout`: no cubre la lectura del cuerpo.
**Consecuencias:** el error de `http.Client.Timeout` cumple
`errors.Is(err, context.DeadlineExceeded)`, así que por el error no se distingue de una parada:
quien tenga que saber si es la parada mira su propio `ctx.Err()`. Es infraestructura
(ADR-04).

## ADR-04 · Los errores de infraestructura de GitHub llevan el centinela `github.ErrUnavailable`, sin ser una clase nueva

**Contexto:** la infraestructura es una lista cerrada (lo que no está en
ella, con el issue elegido, es `*failure`), sin centinelas de más. Pero el `classify`
puro de `factory` no puede saber que un `*url.Error`, un 5xx o un error GraphQL sin clase vienen
de GitHub: un GitHub lento acabaría como fallo del issue.
**Decisión:** `github` envuelve con `ErrUnavailable` todo error de infraestructura: 5xx, red, plazo
vencido, 401 (que lleva además `ErrUnauthorized`), error GraphQL desconocido y límite que no dice
hasta cuándo esperar. No lo llevan `*RateLimitError`, `*PermanentError`, `*BoardGoneError` ni el
ctx cancelado, que sale tal cual. `factory` lo reconoce con `errors.Is`. Es lo mismo que
`sandbox.ErrUnavailable` y `git.ErrLimit` (ADR-01 de `integraciones/git/ADR.md`): **no añade ninguna clase** a esa lista, solo hace
reconocible una entrada que ya está en su lista («errores de GitHub que no son
`PermanentError`»).
**Alternativas descartadas:** que `factory` mire tipos de la red y de go-github: tendría que
conocer go-github, que solo puede importar `github` (depguard). Tomar como infraestructura todo
error sin clase: rompe la lista cerrada.
**Consecuencias:** un error de infraestructura nuevo de `github` se envuelve con `ErrUnavailable`
o acabará como `*failure`.

## ADR-05 · El token solo va al host de la petición que lanza el Engine

**Contexto:** `http.Client` quita `Authorization` al seguir un redirect a otro host, pero
`rateTransport` pone la cabecera después, en cada `RoundTrip`, también en los redirects. Además,
go-github guarda en sus errores la petición que llegó al transporte.
**Decisión:** `rateTransport` pone el token solo si la petición va al mismo host que la primera de
la cadena de redirects, y lo pone en una copia: la respuesta apunta a la petición sin el token.
**Alternativas descartadas:** no seguir redirects: GitHub los usa (repositorios renombrados).
Confiar en `http.Client`: no ve la cabecera, que aún no está puesta.
**Consecuencias:** lo comprueba `TestRedirectToOtherHostWithoutToken`. Quien añada otro transporte
o cliente HTTP en el paquete pone el token de la misma forma.

## ADR-06 · `BranchExists` usa `Git.GetRef`, no `Repositories.GetBranch`

**Contexto:** `BranchExists` necesita que el 404 llegue como `*ErrorResponse` (para darlo como
«no existe» antes de `classify`) y que la petición tenga el plazo de ADR-03. En go-github v93,
`Repositories.GetBranch` llama a `Transport.RoundTrip` directamente, sin pasar por el
`http.Client`, y da sus 404 y 422 como errores de texto.
**Decisión:** `BranchExists` pide `Git.GetRef("heads/"+rama)` (`GET /git/ref/heads/<rama>`).
GitHub busca la ref exacta y go-github escapa cada segmento de la rama.
**Alternativas descartadas:** `Repositories.GetBranch`: sin plazo, y `classify` tomaría su 404 por
infraestructura, así que una rama que no existe se reintentaría siempre. `GET /git/matching-refs`:
busca por prefijo (`issue-1` encontraría `issue-12`).
**Consecuencias:** `Repositories.GetBranch` no se usa en el paquete. Antes de usar otra llamada de
go-github se mira que pase por el `http.Client` y dé `*ErrorResponse`.

## ADR-07 · Las listas REST se leen enteras con un solo `allPages`, antes de escribir sobre ellas

**Contexto:** `OpenIssues`, `Comments` y `RemoveLabelEverywhere` paginan igual (100 por página,
`resp.NextPage`). `RemoveLabelEverywhere` lista los issues con la etiqueta y se la quita: si la
quita mientras pagina, la lista de GitHub encoge y la paginación por `page` se salta issues.
**Decisión:** un genérico `allPages[T]` en `client.go` lee todas las páginas y devuelve la lista
entera; quien escribe lo hace después, sobre esa lista. `RemoveLabelEverywhere` hace todos los
GET antes del primer DELETE.
**Alternativas descartadas:** un bucle de paginación en cada método: tres copias del mismo código.
Quitar la etiqueta página a página: se salta issues.
**Consecuencias:** una lista se tiene entera en memoria; para los tamaños de un repositorio de la
fábrica no importa. `TestRemoveLabelEverywhere` comprueba la secuencia exacta de peticiones.
También se quita la etiqueta de las pull requests que la tengan, porque `GET /issues` las incluye.

## ADR-08 · `EnsureLabel` no escribe si la etiqueta ya tiene el color

**Contexto:** `EnsureLabel` crea la etiqueta si no existe y le pone el color si existe con otro.
GitHub puede devolver el color en otras mayúsculas que las pedidas.
**Decisión:** primero lee la etiqueta. Si no existe (404), la crea. Si el color coincide sin
distinguir mayúsculas, no hace nada; si no, un PATCH solo con el color.
**Alternativas descartadas:** PATCH siempre: una escritura en cada llamada aunque no cambie nada.
Crear y, si da 422 porque ya existe, actualizar: también escribe siempre. Comparar el color
exacto: un `0E8A16` frente a un `0e8a16` haría un PATCH inútil cada vez.
**Consecuencias:** en el caso normal, `EnsureLabel` es un solo GET. El 404 de `GetLabel` se trata
antes de `classify`.

## ADR-09 · `Cards` pide también `field(name: "Status")`, y un id que no es `StatusFieldID` es `*BoardGoneError`

**Contexto:** en el tablero, un `NOT_FOUND` del campo `Status` es `*BoardGoneError`. Pero la
consulta de tarjetas lee la columna solo con
`fieldValueByName(name: "Status")`, y con un campo que no existe eso da `null` sin error (medido,
ver [github.md](github.md)): con el campo borrado o renombrado, todas las tarjetas saldrían sin
columna, en Backlog, y `factory` pondría el issue status Backlog a todos los issues.
**Decisión:** la consulta de `Cards` pide además, en el proyecto,
`field(name: "Status") { ... on ProjectV2SingleSelectField { id } }`. Si el campo no existe, GitHub
da `NOT_FOUND` y `classify` lo hace `*BoardGoneError`. Si existe pero su id no es
`b.StatusFieldID` (vuelto a crear, o que ya no es de selección única y llega sin id), también es
`*BoardGoneError{Msg: "campo Status"}`: las escrituras con `StatusFieldID` fallarían. Cuesta lo
mismo que la consulta sin el campo.
**Alternativas descartadas:** dejar la consulta tal cual, solo con `fieldValueByName`: no
ve un campo `Status` desaparecido y lo deja todo en Backlog.
**Consecuencias:** el `StatusFieldID` que devuelve `EnsureBoard` tiene que ser el id del campo que
lee `Cards`; si no, cada `Cards` da `*BoardGoneError` y `boardOp` rehace el tablero en cada vuelta.
`EnsureBoard` lo saca del campo de selección única que se llama `Status` (ADR-15).

## ADR-10 · Una columna o un issue status que no existen son `*PermanentError` 422 sin llamar a GitHub, no `*BoardGoneError`

**Contexto:** `SetColumn` recibe una columna que puede no estar en `b.Options`, y `SetIssueStatus`
un nombre que puede no estar en los `planningStatuses` del repositorio. Las columnas salen del
Brain y `EnsureBoard` las crea todas, así que una que falta es un error de programación, no un
tablero roto.
**Decisión:** los dos dan `*PermanentError` con `Status` 422, sin mandar la mutación.
**Alternativas descartadas:** `*BoardGoneError` para la columna: `boardOp` rehace el tablero, que
sigue sin esa columna, y el segundo fallo pasa a infraestructura, que se reintenta para siempre.
Un error sin clase: el contrato de `Client` deja todo error en una de sus tres clases.
**Consecuencias:** en «Mover», `SetColumn` y `SetIssueStatus` van dentro de `infra`, y
ahí un `*PermanentError` acaba en `*failure`. Un fallo de `SetIssueStatus` se apunta y se sigue,
no se devuelve: el tablero manda.

## ADR-11 · Las listas GraphQL paginan con un bucle en cada método, sin genérico, y `Editors` da cada cuenta una vez

**Contexto:** hay tres listas GraphQL paginadas con `pageInfo` y el cursor en `after`: los items
del tablero (`boardItems`, que usan `Cards` y `EnsureBoard`), los editores de un comentario
(`Editors`) y los proyectos de la cuenta (`EnsureBoard`, ADR-13). Las listas REST tienen un
genérico, `allPages` (ADR-07). `userContentEdits` da una entrada por edición, así que la misma
cuenta sale tantas veces como haya editado; bash lo arreglaba con `sort -u`.
**Decisión:** cada lista lleva su propio bucle de paginación; solo comparten `pageInfo`. Una lista
que necesitan dos métodos se lee con una sola función (`boardItems`), no con un bucle en cada uno.
`Editors` quita los repetidos mientras pagina y deja las cuentas en el orden en que aparecen.
**Alternativas descartadas:** un genérico de paginación GraphQL como `allPages`: las tres consultas
tienen la lista a distinta profundidad en su struct y solo comparten el cursor y `pageInfo`; el
genérico costaría unas 15 líneas y ahorraría unas 9. Devolver las cuentas repetidas y que las quite quien las usa, como hacía bash: es fácil
olvidarlo.
**Consecuencias:** una lista GraphQL nueva lleva su bucle. El genérico solo compensa si llegan
varias más de forma parecida.

## ADR-12 · `Cards` compara el repositorio de cada tarjeta sin distinguir mayúsculas

**Contexto:** un tablero puede tener issues de varios repositorios, y `Cards` se queda solo con los
de este comparando `Repository.NameWithOwner` con el `github.Repo` del cliente. GitHub da
`nameWithOwner` con sus mayúsculas, y el repositorio de la configuración lo escribe la persona,
que puede ponerlas de otra forma; GitHub no distingue mayúsculas en los nombres.
**Decisión:** la comparación es con `strings.EqualFold`.
**Alternativas descartadas:** comparar exacto: con `Duena/Repo` en la configuración y
`duena/repo` en GitHub, `Cards` descartaría todas las tarjetas y la fábrica vería el tablero
vacío.
**Consecuencias:** ninguna más: dos repositorios que solo se distinguen en mayúsculas no pueden
existir en GitHub.

## ADR-13 · `EnsureBoard` busca el tablero recorriendo todos los proyectos de la cuenta, lo crea sin enlazar y adopta los cerrados

**Contexto:** el tablero es, entre los proyectos de la cuenta dueña, el que se llama
como el título que pasa quien llama (`managers/issues` pone el nombre del repositorio); si hay varios, el enlazado; si no hay ninguno, se crea; todo idempotente.
GraphQL ofrece `projectsV2(query:)`, pero es una búsqueda: casa trozos del título (`bucl` encuentra
`prueba-bucle-ralph`), no distingue mayúsculas y acepta `is:open` e `is:closed`. GitHub tarda unos
segundos en enseñar lo que se acaba de escribir (ver [github.md](github.md)). `createProjectV2`
admite un `repositoryId` para crearlo ya enlazado. Faltaba decidir qué hacer con un
proyecto cerrado.
**Decisión:**
- Se recorren todos los proyectos de la cuenta, paginados, y se comparan por el título entero sin
  distinguir mayúsculas (como ADR-12).
- Si solo uno se llama así, es el tablero, esté enlazado o no (si no, se enlaza). Si hay varios, el
  único enlazado al repositorio; con ninguno o más de uno enlazado, `ErrAmbiguousBoard` sin
  escribir nada, y `factory` espera (`waitReady`).
- Se crea con `createProjectV2` **sin** `repositoryId` y se enlaza aparte con
  `linkProjectV2ToRepository`.
- Un proyecto cerrado se adopta igual que uno abierto (decisión de la persona).

**Alternativas descartadas:** `projectsV2(query:)`: devuelve proyectos con otro nombre, y si aún no
viera uno recién creado, `EnsureBoard` crearía otro. Crear con `repositoryId`: si se perdiera la
respuesta y se volviera a intentar, quedarían dos proyectos enlazados y el tablero sería ambiguo
para siempre; creándolo sin enlazar, el que se enlaza es el que se usa. Descartar los proyectos
cerrados: con el tablero cerrado por la persona, el Engine crearía otro con el mismo nombre.
**Consecuencias:** una consulta por cada 100 proyectos de la cuenta. Un tablero cerrado sigue
siendo el tablero de la fábrica. No está probado con organizaciones.

## ADR-14 · `EnsureBoard` manda las opciones de `Status` con su id y mira las que están en uso por `optionId` en todas las tarjetas

**Contexto:** `updateProjectV2Field` reemplaza la lista entera de opciones de `Status`: conserva
(con su id y sus tarjetas) las que van con su `id`, crea las que van sin él y borra las que no van;
una tarjeta con una opción borrada se queda sin columna. El esquema de GitHub admite el `id` en
cada opción, pero `ProjectV2SingleSelectFieldOptionInput` de githubv4 no lo tiene, y githubv4
tampoco trae `CreateProjectV2ViewInput`. Las columnas que sobran se borran
solo si ninguna tarjeta las usa; si alguna la usa, se quedan al final.
**Decisión:**
- El paquete declara `UpdateProjectV2FieldInput` (con opciones que llevan `id`) y
  `CreateProjectV2ViewInput`, exportadas y con el nombre del tipo GraphQL, como
  `SetIssueStatusInput`.
- Las opciones en uso se miran por el `optionId` de **todas** las tarjetas del proyecto: de este
  repositorio, de otros y las que no son issues. Las tarjetas solo se leen si sobra alguna opción,
  con el mismo recorrido de `Cards` (`boardItems`, ADR-11).
- `updateProjectV2Field` solo se llama si la lista cambia.

**Alternativas descartadas:** la entrada de githubv4: sin ids, GitHub crearía de nuevo todas las
opciones y todas las tarjetas perderían la columna. Filtrar las tarjetas por repositorio, como
`Cards`: una opción que solo usa una tarjeta de otro repositorio se borraría y esa tarjeta se
quedaría sin columna. Comparar por el nombre de la columna: GitHub decide por id qué opción se
conserva.
**Consecuencias:** comprobado contra GitHub que con el id se conservan la opción, su id y sus
tarjetas. Las tarjetas leídas solo deciden qué opción **que sobra** se borra, y el Engine solo
mueve tarjetas a columnas de `columns(brain)`, que nunca sobran: un `EnsureBoard` que lee las
tarjetas sin ver aún un `SetColumn` del Engine (retraso de las lecturas, ver
[github.md](github.md#retraso-de-las-lecturas-después-de-escribir)) no puede borrar la opción a la
que la ha movido. Como mucho conserva una opción vieja de la que la tarjeta acaba de salir, y la
borra un arranque posterior.

## ADR-15 · `EnsureBoard` lee los proyectos con `fields(first: 100)`, y un proyecto sin `Status` o que desaparece es `*BoardGoneError`

**Contexto:** `boardOp` llama a `EnsureBoard` cuando el tablero se ha roto, y
un tablero roto no es culpa del issue. Para desempatar, los proyectos que se llaman
como el repositorio se leen a la vez con `nodes(ids:)`. Pedido con `field(name: "Status")`, un
proyecto sin ese campo da `NOT_FOUND` en toda la consulta. Un proyecto borrado entre la búsqueda y
`nodes(ids:)` llega como `null`, sin error.
**Decisión:**
- Los proyectos se leen con `fields(first: 100)` y se toma el campo de selección única que se llama
  `Status`; su id es el `StatusFieldID`, el mismo que comprueba `Cards` (ADR-09).
- Buscar y crear el proyecto van sin `board`. Leer los elegidos y todo lo que se hace sobre el
  tablero (enlazar, columnas, tarjetas, vista) va con `board`.
- Un proyecto sin campo `Status`, o elegidos que llegan todos como `null`, dan `*BoardGoneError`.

**Alternativas descartadas:** `field(name: "Status")`: un proyecto sin el campo tumbaría la lectura
de los demás al desempatar. `*PermanentError` para un proyecto sin `Status`: con el issue elegido
acabaría como fallo del issue. Buscar con `board`: un `NOT_FOUND` ahí es del repositorio o de la
cuenta, y rehacer el tablero no lo arregla.
**Consecuencias:** `fields(first: 100)` basta sin paginar: un proyecto tiene como mucho 50 campos.
Si el proyecto sigue sin `Status` en el segundo intento de `boardOp`, es infraestructura y el log
dice «campo Status».

## ADR-16 · La prueba e2e escribe solo en issues propios y en un proyecto de usar y tirar, y espera a ver lo escrito

**Contexto:** el paquete se prueba contra GitHub de verdad en prueba-bucle-ralph, y hace falta
escribir. El tablero de ese repositorio es el de la fábrica de bash y ya está completo:
`EnsureBoard` no manda nada sobre él, y probar en él una opción borrada o un cambio de fases lo
estropearía. GitHub tarda segundos en enseñar lo escrito.
**Decisión:**
- La prueba crea sus propios issues, `[e2e:github] <RUN> …`, y al acabar los deja cerrados como
  not planned y con la tarjeta en Hecho. En el tablero real no pone
  tarjetas en Pendiente, en una fase ni en Respondido, y no borra opciones.
- Las escrituras de `EnsureBoard` (crear, enlazar, columnas, quitar fases con una tarjeta en una,
  vista) y los casos que rompen algo (opción borrada de verdad, item borrado) van en un proyecto de
  usar y tirar, `[e2e:github] <RUN>`, que se borra al acabar.
- Se comprueba por `Client`; la API directa solo prepara los datos.
- Toda lectura justo después de una escritura repite cada 2 s, hasta 30 s, y apunta cuánto tardó.
- El cupo de `Cards` se mide con `X-RateLimit-Remaining` de sus respuestas.
- Si un issue recién creado ya tiene tarjeta, para: hay un Engine o la fábrica de bash en marcha,
  o el workflow Auto-add del proyecto está activo.

**Alternativas descartadas:** usar issues que ya existen: el repositorio no tiene abiertos, y
podría estar usándolos la fábrica. Forzar las escrituras de `EnsureBoard` sobre el tablero real:
habría que estropearlo antes. Un programa de prueba sin commitear: no se podría repetir igual. Leer
una sola vez después de escribir: falla por el retraso de GitHub, aunque todo esté bien.
**Consecuencias:** cada ejecución deja en el tablero real dos tarjetas más en Hecho y dos issues
cerrados. Si se corta a mano, los issues `[e2e:` que queden abiertos y el proyecto
`[e2e:github]` hay que cerrarlos y borrarlo a mano. Cómo se lanza, en
[github.md](pruebas.md#prueba-contra-github-e2e).
