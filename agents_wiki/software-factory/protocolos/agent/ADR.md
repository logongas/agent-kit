---
description: Por qué los esquemas JSON de los agentes y sus structs son como son y qué se descartó.
---

# Decisiones del contrato con los agentes

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Un fichero de esquema por tipo, aunque `respuestas-dudas` y `respuestas-cerrar` sean iguales

**Contexto:** los esquemas de `respuestas-dudas` y `respuestas-cerrar` son el mismo salvo el
`title`.
**Decisión:** dos ficheros, `respuestas-dudas.v1.json` y `respuestas-cerrar.v1.json`
(`/software-factory/engine/internal/protocolos/agent/schemas/`), con el nombre `<tipo>.v1.json`.
`Schema` lee el fichero por el nombre del tipo sin casos especiales, la versión
va por fichero y cada uno se escribe suelto para pasarlo como esquema de la sesión.
**Alternativas descartadas:** un fichero compartido con un alias en `Schema`: ahorra unas 30 líneas
a cambio de un caso especial y de atar la versión de los dos tipos.
**Consecuencias:** un cambio en uno se hace también en el otro, salvo que los tipos se separen de
verdad.

## ADR-02 · El `enum` de fases de `decidir-fase` se rellena sustituyendo texto en la plantilla

**Contexto:** el esquema de `decidir-fase` es una plantilla: el `enum` de `fase` son las fases del
Brain más `Humano`, `Terminado` y `Error`. Ese esquema lo lee el agente en su VM,
que monta la carpeta donde está junto a `entrada.json`.
**Decisión:** la plantilla lleva `"enum": "__FASES__"` (entre comillas, el fichero sigue siendo
JSON válido) y `Schema` reemplaza ese texto con `bytes.Replace` por el `json.Marshal` de la lista
(`/software-factory/engine/internal/protocolos/agent/schema.go`). Conserva el orden y el formato del fichero
escrito a mano.
**Alternativas descartadas:** decodificar a `map` y volver a codificar: ordena las claves
alfabéticamente y necesita aserciones de tipo. `text/template`: el fichero deja de ser JSON válido
y no se puede compilar ni revisar como esquema.
**Consecuencias:** el hueco tiene que aparecer una sola vez en la plantilla. Lo que se escribe a
mano en el fichero (orden, `description`) es lo que ve el agente.

## ADR-03 · En los esquemas de los agentes todo es `required` salvo `opciones[].recomendada`

**Contexto:** había que decidir qué campos son obligatorios en cada resultado. Go no
distingue un campo que falta de uno vacío al decodificar, y para el modelo un campo opcional se lee
como «puedes no darlo».
**Decisión:** en todos los objetos de todos los esquemas todas las propiedades son `required`,
salvo `opciones[].recomendada`; los vacíos se escriben explícitos (`[]`, `""`), y el `informe` de
`fusionar` no admite `version`. Tomada por consenso en un debate.
**Alternativas descartadas:** exigir solo algunos campos: uno que
falta pasaría como vacío sin que nadie lo note.
**Consecuencias:** se apoya en que Claude Code valida con `--json-schema` y hace reintentar al
modelo hasta que cumple: un `required` que el modelo no tiene que dar lo rellena (con `"-"`, por
ejemplo) en vez de omitirlo ([agent](agent.md)). Los `testdata/*.valid.json` no pueden llevar
`"recomendada": false`: el `omitempty` lo quita al volver a codificar.

## ADR-04 · El error de validación de `jsonschema/v6` se envuelve sin reformatear

**Contexto:** el error de validación acaba en el log como «sin esquema» y tiene que decir qué campo
falla. El de `jsonschema/v6` es multilínea y ya nombra el campo (`at '/fase': …`).
**Decisión:** `Decode` lo envuelve con el tipo de agente (`fmt.Errorf("%s: %w", …)`) sin tocarlo.
**Alternativas descartadas:** aplanarlo a las causas hoja: código propio que recorre el árbol del
error para algo que el handler del log ya resuelve (escapa los saltos de línea, ADR-02 de `primitivas/logging/ADR.md`).
**Consecuencias:** el error ocupa varias líneas lógicas, que en el log salen escapadas en una.

## ADR-05 · El título de `Humano` se ancla a la línea y el `not` de `Pendiente` no

**Contexto:** en `respuestas-*`, con `Humano` el `comentario` empieza por `### Falta algo en tu
respuesta`, y con `Pendiente` no puede empezar por ningún título que el Engine lea como suyo: los
de `comment.KeepsRound` (`### Respuesta no recogida`, `### Falta algo en tu respuesta`, `### Falta
algo en tu conflicto`), que dejan la ronda abierta, ni los de
`comment.Closing` (`### Cerrado`, `### Cerrado sin fusionar`), que la cierran. `KeepsRound` y
`Closing` comparan la línea del título entera.
**Decisión:** con `Humano`, `pattern` `^### Falta algo en tu respuesta(\r?\n|$)`; con `Pendiente`,
`not` `pattern` `^### (Respuesta no recogida|Falta algo en tu (respuesta|conflicto)|Cerrado)`, sin
anclar el final: rechaza todo lo que empiece por uno de esos textos (también `### Cerrado sin
fusionar` y `### Falta algo en tu respuesta anterior`).
**Alternativas descartadas:** dejar sin anclar el `pattern` de `Humano`: pasaría un `### Falta algo
en tu respuestas` que `KeepsRound` no lee como suyo, y la ronda se daría por respondida al revés de
lo que dice `resultado`. Anclar el `not` de `Pendiente` a la línea: bastaría con lo que leen hoy
`KeepsRound` y `Closing`, pero dejaría de bastar si una de las dos pasara a mirar el prefijo, y un
`Pendiente` no necesita empezar por esos textos.
**Consecuencias:** el esquema no es la garantía: valida antes de `Sanitize`, y `### Cerr<!--ado`
lo pasa y se publica como `### Cerrado`. La que decide es la comprobación en Go de ADR-01 de `protocolos/comment/ADR.md`; el `not`
sirve para que el modelo se corrija dentro de la sesión. Un título nuevo que lea el Engine se añade
a `KeepsRound` o `Closing` y también a este `not`. El regex con alternancias anidadas no se ha
probado con `--json-schema` real (lo cubrirá el banco de pruebas de skills).

## ADR-06 · El `motivo` no vacío de `decidir-fase` lo comprueba el esquema, no Go

**Contexto:** la regla «`motivo` no vacío y de una sola línea» de `decidir-fase` podía
comprobarse entera en Go, dentro de `Decode`, o poner el «no vacío» en el esquema (`minLength: 1`).
**Decisión:** `minLength: 1` en `decidir-fase.v1.json`, y Go solo comprueba
que sea de una línea. Así el agente ve la regla en el esquema que lee.
**Alternativas descartadas:** las dos reglas en Go: el agente no vería
en el esquema que el motivo no puede ir vacío.
**Consecuencias:** un `motivo` solo de espacios pasa.

## ADR-07 · En la salida de `decidir-fase` las opciones de las dudas no llevan «Otra» ni «(recomendada)»: los pone el Engine

**Contexto:** en `dudas.md` las opciones de una duda llevan la recomendada la primera, terminada en
«(recomendada)», y la última es siempre «Otra: la escribo en un comentario `D-nn: ...`»
(`formatos.md` de `do-factory-comun`). Con `Humano`, `decidir-fase` devuelve esas dudas en `dudas`, y
el Engine compone con ellas la ronda: `options` de
[`rounds.go`](/software-factory/engine/internal/protocolos/comment/rounds.go) pone primero la recomendada y le
añade « (recomendada)», y [`dudas.md.tmpl`](/software-factory/engine/internal/protocolos/comment/templates/dudas.md.tmpl)
añade siempre la casilla «Otra». Si el agente copia las opciones tal cual, salen dos veces.
**Decisión:** en `dudas[].opciones` van solo las opciones reales; la recomendada se marca con
`"recomendada": true`. En `dudas.md` siguen yendo «Otra» y «(recomendada)». Se dice en cuatro sitios:
«El caso Humano» del skill, una viñeta de `formatos.md`, la `description` de `opciones` en
[`decidir-fase.v1.json`](/software-factory/engine/internal/protocolos/agent/schemas/decidir-fase.v1.json), que el
modelo ve con `--json-schema`, y el banco, donde `checkOptions` falla si una opción empieza por
«Otra:» o lleva «(recomendada)».
**Alternativas descartadas:** que el Engine quite o deduplique lo que traiga el agente: cómo se
compone la ronda es cosa del Engine, que es quien añade «Otra», y
el agente solo da las opciones.
**Consecuencias:** el Engine no se defiende: si el modelo no hace caso, la ronda las enseña dos
veces. Lo único que lo vigila es el banco, y solo en los casos que acaban en `Humano`.
