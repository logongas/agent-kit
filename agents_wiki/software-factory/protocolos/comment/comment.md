---
description: Qué hay que respetar al leer marcas, títulos o casillas de los comentarios de la fábrica (línea entera, \r normalizados, marca estricta, casillas fuera de los bloques de código y de una valla sin cerrar), al meter texto ajeno en una plantilla (Sanitize campo a campo, una línea o varias, vallas, límites, el punto final que quita la ronda del tope al motivo) y al recortar a MaxLen, en qué orden llegan los commits, qué no está cubierto, y cómo se prueban las plantillas con sus goldens.
---

# Los comentarios de la fábrica (paquete `comment`)

Qué marcas hay, dónde van y qué estado sale de ellas está en `doc.go` del paquete. Los textos de
cada comentario, los que ha aceptado la persona, están en `templates/*.md.tmpl`. Aquí va lo que no
se ve en el código. Las ADR citadas son las de [ADR.md](ADR.md).

## Reglas al leer marcas, títulos y casillas

- **Todo lo que lee marcas o títulos quita antes los `\r`** (`splitLines`): los comentarios editados
  en la web de GitHub llegan con `\r\n`. Una función nueva que lea un comentario usa `splitLines`,
  no `strings.Split(body, "\n")`; si no, `<\r!--` o un título con `\r` al final se leerían distinto.
- **`KeepsRound` y `Closing` comparan la línea del título entera**, la primera tras las marcas. El
  `not` de `Pendiente` de los esquemas `respuestas-*` rechaza esos títulos como prefijo (ADR-05 de `protocolos/agent/ADR.md`): un
  título nuevo que lea el Engine se añade en los dos sitios.
- **El título de un `Pendiente` lo decide Go, no el esquema**: `respond` compone
  `AnswerApplied(comentario, nil)` y, si `KeepsRound` o `Closing` lo leen como suyo, es `sin
  esquema` (ADR-01). Por eso `AnswerApplied` tiene que dar el mismo título con y sin commits:
  - el recorte de su texto nunca entra en la primera línea (se reserva el doble de ella, por si es
    una valla y se le añade la de cierre; ADR-10);
  - los blancos del final se quitan con `trimEnd`, no con `strings.TrimRight`: sobre un texto
    recortado, `TrimRight` podía dejar la primera línea con o sin blancos al final (`### Cerrado `)
    según cuántos commits hubiera, y así esquivar la comprobación de ADR-01.
- **`ParseMarker` solo acepta lo que escribe `Marker.String`**: N sin signo ni ceros a la
  izquierda, SHA en minúscula, la marca al principio de la línea (ADR-05). Si se cambia el formato
  de la marca, se cambian las dos a la vez.
- **`Strip` corta desde la línea exacta `<!-- factory:telemetria -->` hasta el final** (ADR-02).
  `telemetryMark` repite a propósito la constante `closedMarker` de `telemetry`: si cambia una, se
  cambia la otra.
- **`Checked` no cuenta las casillas de los bloques de código ni las de detrás de una valla que no
  se cierra**: en GitHub no se pueden marcar, y la ronda `fallos` mete ahí lo último de la salida
  del agente, que puede llevar `- [x] Reintentar`. Por eso `codeBlocks` da también dónde empieza el
  bloque que queda abierto (`fence.from`): sin cierre, en GitHub llega hasta el final del
  comentario. Una casilla nueva que lea el Engine va siempre fuera de toda valla de la plantilla.

## Reglas al meter texto ajeno en una plantilla

Texto ajeno es todo lo que no escribe el Engine: lo que viene de un agente (campos del informe y de
`fusionar`, dudas, comentario de respuesta), la salida de `proyecto.sh` en `Verification`, lo último
de la salida de una sesión en `FailuresRound`, los asuntos de commit, los nombres de fichero y los
mensajes de error de GitHub en un motivo de fallo. Se prepara en el método que compone el
comentario, nunca en la plantilla ni en quien llama, y siempre con uno de los helpers de `texts.go` según dónde vaya, no con `Sanitize` suelto:

| Dónde va | Helper | Qué hace además de `Sanitize` |
| --- | --- | --- |
| Un sitio de una línea: título `#### D-nn · …`, casilla, elemento de lista, campo de una línea del informe | `line` | Saltos de línea → espacio, límite `lineMax` (ADR-09) |
| Una celda de tabla (`fallos`) | `cell` | Lo de `line` y `\|` → `\|` escapado (ADR-09) |
| Varias líneas fuera de una valla (`hecho`, `queda`, contexto, recomendada, descartado, abierto, texto de `AnswerApplied`) | `paragraph` | Cierra la valla que deje abierta, sin pasar del límite (ADR-07) |
| Dentro de una valla de la plantilla (salidas, `diff --stat`) | `lastLines`, `diffStat` + `fence` | Elige las líneas **antes** de sanear, límite `MaxLen` (ADR-10) |

- **`Sanitize` va campo a campo** y quita `<!--` y `\r` en una sola pasada (ADR-04). **Entre dos
  campos ajenos va texto del Engine que no pueda completar un `<!--`**: nada de guiones ni `!`
  sueltos en la frontera, porque `<!` + `--` de dos campos saneados vuelve a formar la marca
  (ADR-06). La prueba de inyección mira el cuerpo completo, no cada campo.
- **Un campo de una línea no puede llevar saltos de línea**: con uno, un nombre de fichero o un
  asunto de commit añadiría una casilla (`- [x] Cerrarlo sin fusionar`), un campo del informe o una
  fila de la tabla. Cerrar vallas no lo evita (ADR-09).
- **Qué es una valla lo decide un solo escáner, `fence.go`**, para `codeBlocks`, `fit`,
  `closeFences` y `fenceFor`, con la regla de CommonMark sin contenedores: 3 o más `` ` `` o `~`
  con como mucho 3 espacios de sangría (un tabulador ya no es valla); la cierra solo el mismo
  carácter, igual o más largo y sin info (ADR-08). Con dos criterios, una línea del Engine podría
  quedar dentro de un bloque para uno de ellos: en GitHub una casilla dentro de un bloque no se
  puede marcar, y `fit` podría recortarla.
- **La valla que rodea texto ajeno la da `fence`** (`fenceFor`): una comilla invertida más que la
  secuencia más larga del texto, y como mínimo 3 (ADR-07).
- **El texto de varias líneas que va detrás de un prefijo del Engine en la misma línea**
  (`- **Hecho**: `, `- **Respuesta recomendada**: `…) se pasa con `afterPrefix`: su primera línea no
  es una valla en el comentario (no empieza la línea), así que cerrarla como si lo fuera abriría un
  bloque que se traga el resto. En su propia línea, `ownLine`.
- **Los límites dependen de dónde va el campo** (ADR-10): `lineMax` (1000 runas) en los de una
  línea, `textMax` (10 000) en los de varias líneas fuera de valla (en la ronda `dudas` se reparten
  entre las dudas) y `MaxLen` dentro de una valla, porque esos los acorta `fit`. Un campo nuevo
  fuera de valla con `MaxLen` empujaría las casillas más allá del corte final.
- **Si la plantilla cierra con su «.» la frase de un campo ajeno, el método le quita el suyo**: la
  ronda del tope (`tope.md.tmpl`) pone «.» detrás del motivo del último `### Fase`, así que
  `TopeRound` ([`rounds.go`](/software-factory/engine/internal/protocolos/comment/rounds.go)) quita, después de
  `line`, los blancos del final (`unicode.IsSpace`) y un solo punto final; un motivo que acaba en
  «...» sigue saliendo con «...», y los que acaban en «?», «!» o «…» se dejan como están. Lo prueba
  `TestTopeReasonSinglePeriod`. Ninguna otra plantilla pone «.» detrás de texto ajeno: sus demás
  «.» van detrás de SHA, URL, rutas o ramas, y el motivo de `no-recogida` lo escribe siempre el Engine
  (`roundProblem` de [`respond.go`](/software-factory/engine/internal/factory/respond.go)), sin punto
  final. Una plantilla nueva que cierre así un campo ajeno hace lo mismo que `TopeRound`.

### Lo que no está cubierto

- No se modelan las listas de Markdown: una valla dentro de una lista cuyo cierre tiene otra
  sangría, o una valla de lista abierta seguida de texto en la columna 0 dentro del mismo campo, no
  se cierran como lo haría GitHub (ADR-08).
- En la ronda `dudas`, muchas dudas con muchas opciones de 1000 caracteres pueden pasar de `MaxLen`
  y perder las últimas casillas: la pregunta y las opciones no se reparten el límite.
- En la ronda `dudas`, los campos de varias líneas (contexto, recomendada, descartado, abierto)
  pueden meter líneas `- [ ] …`. Las lee el agente `respuestas-dudas`, no el Engine, y se dejó así.
- Una línea de texto ajeno que empiece por `<pre`, `<script`, `<style`, `<textarea`, `<?`, `<!X` o
  `<![CDATA[` abre un bloque HTML que, sin cierre, llega al final del comentario y deja las casillas
  de detrás sin poder marcarse en GitHub. Deducido de la especificación de CommonMark, no probado.

## Cosas de las plantillas

- **Una plantilla puede fallar al ejecutar**, no solo al compilar (`New`): `text/template` falla,
  por ejemplo, al llamar a un campo que no existe en el dato. `render` publica entonces lo que haya
  salido y una nota con el error (ADR-12); los goldens las ejecutan todas, así que no debería pasar.
- **`- **Commits**:`** del informe y de `AnswerApplied` es el mismo `define` (`commits.md.tmpl`,
  ADR-11). Los SHA van sin comillas invertidas para que GitHub los enlace.
  Los commits llegan ya en el orden en que se enseñan, del más antiguo al más nuevo, como `git log
  --reverse` en bash: el paquete no los ordena, y `land` los da al revés (ver el [tema del bucle](../../factory/bucle/TEMA.md), página «bucle y vuelta»).
- **`diff --stat` se recorta por líneas, no por ancho**: en bash el 200 era el ancho de las líneas
  (`--stat=200`); en Go son líneas de ficheros. Si pasa de 200, salen las 200 primeras, «… N líneas
  más» y la última, la del resumen, y se sanea después de elegirlas para que el recorte de `Sanitize`
  no parta la del resumen. El ancho lo fija `git.DiffStat` al sacarlo, con `--stat=200` (sin él git
  abrevia con `...` las rutas largas) y `-c core.quotePath=false` (para que las rutas con acentos
  salgan tal cual y no entre comillas con escapes octales). Leer el 200 como ancho no serviría: un
  `diff --stat` de miles de ficheros seguiría llenando el comentario.

## El recorte a `MaxLen`

`MaxLen` son caracteres (runas), no bytes: es el tope que se pone la SF a cada comentario (GitHub
rechaza con un 422 los muy largos). `fit`
acorta primero los bloques de código cerrados más largos (de `` ` `` o de `~`), dejando sus primeras
líneas y «… N líneas más» antes de la valla de cierre, y solo si no basta corta el final (ADR-03).
Como las marcas van al principio, el corte nunca las quita.

## Cómo se prueba

```bash
go test ./engine/internal/protocolos/comment/...
go test ./engine/internal/protocolos/comment/ -update   # reescribe los goldens; solo al cambiar textos a propósito
```

- Los goldens están en `testdata/<comentario>[-caso].golden`, un caso de `goldenCases`
  (`texts_test.go`) cada uno. La prueba falla si sobra un `.golden` sin caso: al quitar o renombrar
  un caso hay que borrar su fichero a mano, porque `-update` no lo hace.
- Los textos de los goldens son los que ha aceptado la persona: un cambio de texto lo tiene que
  aceptar ella antes de regenerarlos.
- `foreign_test.go` compone cada comentario con el mismo texto hostil en todos los campos ajenos y
  mira el cuerpo completo: que los únicos `<!--` sean los del Engine, y que los bloques que ve
  `codeBlocks` sean exactamente las vallas de la plantilla (con ```` ``` ````, ```` ```` ````,
  `~~~` y vallas sin cerrar). Un campo ajeno nuevo se añade ahí.
