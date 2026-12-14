---
description: Por qué los comentarios de la fábrica se leen, se sanean y se recortan como se hace y qué se descartó.
---

# Decisiones de los comentarios de la fábrica

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Go comprueba que un `Pendiente` no publica un título del Engine, sobre lo que se publica

**Contexto:** con `Pendiente`, el `comentario` del agente es la primera línea de
`AnswerApplied`, así que su título es el que leen `KeepsRound` y `Closing`. Si un agente escribe
`### Cerrado` (por ejemplo, por una inyección desde el issue), `issues.LastRound` vería un cierre cortado y
una vuelta posterior cerraría el issue sin fusionar; con un título de `KeepsRound`, la ronda
seguiría abierta y se aplicaría otra vez. El esquema no basta (ADR-05 de `protocolos/agent/ADR.md`): valida antes de `Sanitize`,
que borra `<!--` y `\r` sin poner nada en su lugar, así que `### Cerr<!--ado` o `### Falta algo en
tu<!-- respuesta` pasan cualquier `not` y se publican como `### Cerrado` o `### Falta algo en tu
respuesta`.
**Decisión:** decide Go, sobre los mismos bytes que se publican. En `respond`, tras
`Decode[Answer]` y antes de `land`, si el resultado es `Pendiente` se compone
`texts.AnswerApplied(comentario, nil)`; si da `KeepsRound` o `Closing` (`closed` o `unmerged`), es
un fallo `sin esquema`: `respond` lo marca en el mismo dato del que `land` saca el fallo de esquema
y sigue por `land`, que descarta los commits y escribe la línea de sesión. Se compone con `nil`
porque los commits van detrás del texto: `AnswerApplied` tiene que dar el
mismo título con y sin commits (lo fija una prueba de `comment`). Precedente: solo
`land` decide el resultado de la sesión. Decidido por consenso en un debate.
**Alternativas descartadas:** solo el esquema, con reglas sobre `<!--` y `\r`: metería en `agent`
cómo funcionan `Sanitize` y el recorte de `comment`. Un título propio del Engine delante del texto
del agente: cambia la regla de que el comentario de `Pendiente` es solo el texto del agente y el de
`Humano` empieza siempre por `### Falta algo en tu respuesta`. Otra marca para `Closing` y
`KeepsRound`: cambia cómo `comment` reconoce los comentarios de la fábrica. Hacerlo en
`discardCommits`: es una función pura sobre booleanos, que no ve el texto. Que `AnswerApplied` neutralice los títulos: no conoce el `resultado` y no
distinguiría el `### Falta algo en tu respuesta` legítimo de `Humano`.
**Consecuencias:** es correcto por construcción: lo que se comprueba es lo que se publicaría. Con
`Humano` no hace falta, porque su `pattern` ancla la línea entera. El esquema se amplía solo como
ayuda al modelo (ADR-05 de `protocolos/agent/ADR.md`).

## ADR-02 · `Strip` quita el bloque de telemetría entero, de su marca al final

**Contexto:** `Strip` tiene que quitar la marca de telemetría. Detrás de esa marca
el comentario de «Cerrado» lleva hasta 60 KB de tablas y JSON, que no le sirven
a ningún agente.
**Decisión:** `Strip` corta desde la línea que es exactamente `<!-- factory:telemetria -->` hasta el
final, además de quitar los `\r`, `Mark`, la marca de ronda y los espacios del final
(`/software-factory/engine/internal/protocolos/comment/marker.go`). La constante `telemetryMark` repite la de
`telemetry` a propósito: `comment` no importa `telemetry`.
**Alternativas descartadas:** quitar solo la línea de la marca: dejaría todo el bloque en
`entrada.json`.
**Consecuencias:** es seguro cortar hasta el final porque un texto saneado no puede llevar esa
línea (no tiene `<!--`). Si `telemetry` cambia su marca, hay que cambiar también `telemetryMark`.

## ADR-03 · El recorte a `MaxLen` acorta primero los bloques de código más largos y deja sus primeras líneas

**Contexto:** GitHub rechaza con un 422 un comentario demasiado largo, y la SF se pone como tope
65 536 caracteres (runas, no bytes), que se admiten. Se recortan los bloques largos con «… N líneas más», y había que decidir cuáles
y qué se hace si no basta.
**Decisión:** `fit` acorta los bloques de código cerrados (los que ve `codeBlocks`, vallas de
`` ` `` o de `~` con la regla de ADR-08) de mayor a menor, uno a uno y solo lo necesario: conserva
sus primeras líneas y pone «… N líneas más» antes de la valla de cierre. Un bloque sin cerrar no
cuenta. Si aun así no cabe, corta el texto a `MaxLen` como último recurso.
**Alternativas descartadas:** conservar las últimas líneas del bloque: las salidas largas ya llegan
recortadas a sus últimas 40 o 20 líneas por las plantillas. Dejar el texto largo: GitHub lo rechaza.
**Consecuencias:** el corte final puede partir una línea o dejar una valla abierta, pero el
comentario se publica. Como las marcas van al principio, el corte nunca las quita. Para que el
corte final no se lleve las casillas, los campos ajenos fuera de valla tienen sus propios límites
(ADR-10).

## ADR-04 · `Sanitize` quita también los `\r`, y en una sola pasada

**Contexto:** todo lo que lee marcas en `comment` quita los `\r` antes (los comentarios editados en
la web de GitHub llegan con `\r\n`), así que `<\r!--` en un texto saneado se leería como `<!--`.
Además, quitar `<!--` con `strings.ReplaceAll` repetido hasta que no quede ninguno (porque quitar
uno puede formar otro: `<!<!----`) es cuadrático.
**Decisión:** `Sanitize` quita los `\r` y los `<!--` en una sola pasada, borrando cada `<!--` en
cuanto aparece en lo ya escrito, también el que se forma al quitar otro
(`/software-factory/engine/internal/protocolos/comment/publish.go`).
**Alternativas descartadas:** dejar los `\r`: abre una marca falsa. `ReplaceAll` en bucle: coste
cuadrático con un texto de agente hecho a propósito.
**Consecuencias:** el texto saneado pierde sus `\r` (en Markdown no cambia nada). Quien lea marcas
de otra forma tiene que normalizar `\r` igual que `splitLines`.

## ADR-05 · `ParseMarker` es estricta con el formato que escribe `Marker.String`

**Contexto:** una marca válida tiene tipo conocido, N positivo, SHA de 40 hexadecimales y `DevSHA`
solo en `conflictos`; faltaba decidir si se aceptan variantes que `String` nunca escribe.
**Decisión:** solo vale lo que escribiría `String`: N sin signo ni ceros a la izquierda, SHA en
hexadecimal minúscula, y la línea tiene que empezar por la marca (con espacios delante no es
marca). Una marca inválida devuelve el `Marker` vacío. Los cuerpos con `\r\n` se leen igual que con
`\n`.
**Alternativas descartadas:** aceptar las variantes (`+3`, `007`, SHA en mayúsculas): ninguna sale
del Engine, así que solo podrían venir de alguien que edita a mano el comentario.
**Consecuencias:** una marca retocada a mano queda `found` y no `valid`: la «marca de la última ronda
mal formada» de `respond`.

## ADR-06 · `Sanitize` va campo a campo, y entre dos campos ajenos va texto del Engine

**Contexto:** las plantillas de `comment` sanean cada campo que no escribe el Engine por
separado. Dos campos saneados pegados (uno acaba en `<!` y el siguiente empieza por `--`) vuelven a
formar `<!--`.
**Decisión:** regla de las plantillas: entre dos campos que no escribe el Engine va siempre texto
del Engine que no pueda completar un `<!--` (no guiones ni `!` sueltos en la frontera). La prueba
de inyección de cada plantilla mira el cuerpo completo, con variantes que empiezan por `-`, `--` o
`!--` y acaban en `<`, `<!` o `<!-`.
**Alternativas descartadas:** sanear el comentario entero ya compuesto: habría que saltarse a mano
las marcas y el bloque de telemetría, que sí escribe el Engine, y escondería errores de las
plantillas.
**Consecuencias:** al escribir o cambiar una plantilla hay que mirar las fronteras entre campos; el
linter no lo vigila.

## ADR-07 · Las vallas alrededor de texto ajeno llevan una comilla más que el texto, y se cierran las que el texto deja abiertas

**Contexto:** el texto que no escribe el Engine puede traer líneas de valla que cierren una valla de
la plantilla antes de tiempo, o dejar una valla abierta que se empareje con una del Engine
posterior. En los dos casos, líneas del Engine (las casillas, «Cómo responder») caen dentro de un
bloque de código: en GitHub no se pueden marcar y `fit` podría recortarlas.
**Decisión:** reglas de las plantillas: la valla que rodea texto ajeno (salida de `proyecto.sh`,
lo último de la salida de una sesión, `diff --stat`) lleva una comilla invertida más que la
secuencia de comillas más larga del texto, y como mínimo 3 (`fenceFor`). El texto ajeno de varias
líneas que va fuera de una valla y deja una abierta se cierra al final de ese texto (`closeFences`),
mirado sobre el texto ya saneado y recortado (el recorte puede dejar abierta una valla que estaba
cerrada) y con el escáner de ADR-08: la valla que se añade copia la sangría, el carácter y la
longitud de la de apertura, y cabe en el límite del campo. Si el texto va detrás de un prefijo del
Engine en la misma línea (`- **Hecho**: `), su primera línea no cuenta como valla, porque en el
comentario no empieza la línea: cerrarla como si lo fuera abriría un bloque que se traga el resto.
**Alternativas descartadas:** escapar o quitar las comillas en `Sanitize`: cambia el texto más allá
de lo que hace falta (quitar `<!--` y recortar).
**Consecuencias:** los bloques que ve `codeBlocks` en un comentario compuesto son exactamente las
vallas que pone la plantilla, y ninguna línea del Engine queda dentro de un bloque (salvo lo que no
cubre ADR-08). Lo comprueba `foreign_test.go` sobre el cuerpo completo.

## ADR-08 · Un solo escáner de vallas, con la regla de CommonMark sin contenedores, también para `~~~`

**Contexto:** `codeBlocks` (y con él `fit`) solo veía vallas de comillas invertidas, pero GitHub
también abre bloques con `~~~`, y las plantillas tienen que cerrar las vallas que deja abiertas un
texto ajeno con la misma regla con la que `codeBlocks` ve los bloques (ADR-07).
**Decisión:** `fence.go` es el único sitio que decide qué es una valla, y lo usan `codeBlocks`,
`fit`, `closeFences` y `fenceFor`. Regla de CommonMark sin contenedores: 3 o más `` ` `` o `~` con
como mucho 3 espacios de sangría (un tabulador ya no es valla, es código sangrado); la cierra solo
el mismo carácter, igual o más largo y sin info; una de comillas con comillas en la info es código
en línea y no abre. Decidido por consenso en un debate.
**Alternativas descartadas:** un escáner solo de comillas: con el texto ajeno `~~~` /
```` ``` ```` / `~~~` ningún cierre deja bien a la vez GitHub y `codeBlocks`. Aceptar cualquier
sangría (como hacía `codeBlocks` con `TrimSpace`): una línea de 4 espacios y ```` ``` ```` es código
sangrado para GitHub, y cerrarla añadiría una valla que se traga las casillas.
**Consecuencias:** no se modelan las listas: quedan sin cubrir una valla dentro de una lista cuyo
cierre tiene otra sangría y una valla de lista abierta seguida de texto en la columna 0 dentro del
mismo campo.

## ADR-09 · El texto ajeno que va en un sitio de una línea se aplana tras `Sanitize`

**Contexto:** un salto de línea en un texto ajeno que va en un título de duda, una casilla, una
lista de ficheros o de commits, un campo de una línea del informe o una celda de la tabla de
`fallos` puede añadir casillas, campos o filas: por ejemplo, un nombre de fichero con
`\n- [x] Cerrarlo sin fusionar` en la ronda `conflictos`.
**Decisión:** en esos sitios, tras `Sanitize` los saltos de línea pasan a espacios (`line`), y en
las celdas además `|` pasa a `\|` (`cell`). El texto de varias líneas (`hecho`, `queda`, contexto,
recomendada, descartado, abierto, texto de `AnswerApplied`) sigue en varias líneas, con las vallas
cerradas (ADR-07). Decidido por consenso en un debate.
**Alternativas descartadas:** solo cerrar vallas: deja tablas rotas y casillas inyectadas. Aplanar
dentro de `Sanitize`: cambiaría su contrato para todos los que la usan.
**Consecuencias:** un campo ajeno nuevo de una línea se prepara con `line` o `cell`, no con
`Sanitize` suelto; el linter no lo vigila.

## ADR-10 · Los límites de `Sanitize` dependen de dónde va el campo

**Contexto:** `fit` acorta los bloques de código y, si no basta, corta el final del comentario. Un
campo ajeno enorme fuera de una valla no se puede acortar así y empujaría las casillas, que van al
final, más allá del corte.
**Decisión:** 1000 runas (`lineMax`) en los campos de una línea; 10 000 (`textMax`) en los de varias
líneas fuera de valla, que en la ronda `dudas` se reparten entre las dudas (no es exacto: la
pregunta y las opciones no se reparten); `MaxLen` en lo que va dentro de una valla, porque eso lo
acorta `fit`. El texto de `AnswerApplied` se recorta al espacio que dejan la marca y los commits,
para que el corte final no se lleve los commits, pero siempre se le reserva el doble de su primera
línea más un salto, por si es una valla y se le añade la de cierre, para que el título salga igual
con y sin commits (ADR-01). En las salidas (`Verification`, `fallos`) se toman primero las últimas
40 o 20 líneas y después se sanea, para que el recorte de `Sanitize` no se coma lo último.
**Alternativas descartadas:** `MaxLen` en todos los campos: un campo enorme haría que el corte
final se llevara las casillas.
**Consecuencias:** muchas dudas con muchas opciones de 1000 caracteres aún pueden pasar de `MaxLen`
y perder las últimas casillas (límite conocido, poco realista).

## ADR-11 · `- **Commits**:` lleva el primer commit en la línea y los demás debajo, en el mismo elemento

**Contexto:** el formato del informe (`formatos.md` del Brain) enseña `- **Commits**:` con un solo
commit en la línea, pero una vuelta puede subir varios o ninguno.
**Decisión:** en el informe de vuelta y en `AnswerApplied`, el primer commit va en la misma línea y
los demás debajo, sangrados 2 espacios, en el mismo elemento de la lista (GitHub enseña cada salto
de línea de un comentario). Sin commits, el informe pone `ninguno` y `AnswerApplied` no pone la
línea.
**Alternativas descartadas:** una lista anidada solo cuando hay varios: el campo cambiaría de forma
según cuántos commits haya. Una lista anidada siempre: deja de ser el formato de `formatos.md`
con un solo commit.
**Consecuencias:** con un commit sale exactamente el formato de `formatos.md`.

## ADR-12 · Si una plantilla falla al ejecutar, se publica lo que haya salido con una nota del error

**Contexto:** ningún método de `Texts` devuelve error, pero `text/template` puede fallar al
ejecutar, no solo al compilar (`New`), por ejemplo con un campo que no existe en el dato.
**Decisión:** `render` devuelve lo que haya salido hasta el error y detrás la nota «(No se ha
podido componer el resto de este comentario: <error>)», y el comentario se publica así.
**Alternativas descartadas:** un `panic`: tumbaría el Engine por un texto. Devolver un error:
cambia la interfaz y nadie lo trataría mejor. No publicar nada: se perdería el comentario.
**Consecuencias:** solo pasa con una plantilla mal escrita, y los goldens las ejecutan todas.
