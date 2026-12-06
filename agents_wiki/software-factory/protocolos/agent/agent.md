---
description: Qué hay que respetar al tocar los esquemas JSON de los agentes y sus structs (todo required, sin $schema ni allOf en la raíz, if con required, la plantilla de decidir-fase, las description como instrucciones al modelo con opciones sin «Otra» ni «(recomendada)»), cómo se comportan jsonschema/v6 y --json-schema de Claude Code, y cómo se prueba que esquema y struct no se separan.
---

# El contrato con los agentes (paquete `agent`)

Qué recibe cada tipo de agente está en
[`input.go`](/software-factory/engine/internal/protocolos/agent/input.go), y qué devuelve, en los esquemas de
[`/software-factory/engine/internal/protocolos/agent/schemas/`](/software-factory/engine/internal/protocolos/agent/schemas/)
(ver `doc.go`). Aquí va lo que no se ve ahí. Lo que `claude -p` devuelve por fuera del esquema (el
objeto `result`, el uso, la cuota agotada) está en
[claude](/agents_wiki/software-factory/integraciones/claude/claude.md).

## Reglas al tocar los esquemas y los structs

- **Un fichero por tipo y versión** (`<tipo>.v1.json`), aunque dos tipos tengan el mismo esquema:
  `respuestas-dudas` y `respuestas-cerrar` son iguales salvo el `title` y se cambian a la vez
  (ADR-01 de [ADR.md](ADR.md)).
- **Todas las propiedades de todos los objetos son `required`**, salvo `opciones[].recomendada`;
  los vacíos se escriben explícitos (`[]`, `""`) y el `informe` de `fusionar` no admite `version`
  (ADR-03). Un campo nuevo entra en `required` salvo que haya un motivo como el de `recomendada`.
- **Cada `if` lleva `required`** de la propiedad que mira (`"if": {"required": ["fase"], …}`): sin
  él, el `if` se cumple cuando falta la propiedad y salen errores contradictorios.
- **Los `testdata/<tipo>.valid.json` no pueden llevar `"recomendada": false`**: el `omitempty` del
  struct lo quita al volver a codificar y la prueba de ida y vuelta falla. Lo mismo para cualquier
  campo `omitempty` que se ponga a su valor cero.
- **La plantilla de `decidir-fase`** lleva `"enum": "__FASES__"` (entre comillas, para que el
  fichero siga siendo JSON válido) y `Schema` lo sustituye como texto por la lista de fases. El
  hueco tiene que aparecer una sola vez en el fichero, y el fichero se escribe pensando en que lo
  lee el agente en el sandbox tal cual (ADR-02).
- **El título de `Humano` va anclado y el `not` de `Pendiente` no**: con `Humano` la primera línea
  es exactamente `### Falta algo en tu respuesta`; con `Pendiente` se rechaza todo lo que empiece
  por un título que el Engine lea como suyo (`### Respuesta no recogida`, `### Falta algo en tu
  respuesta`, `### Falta algo en tu conflicto`, `### Cerrado`), aunque siga la línea. No se
  «arregla» anclando el `not` (ADR-05). Un título nuevo en `comment.KeepsRound` o `comment.Closing`
  se añade también a este `not` en los dos `respuestas-*`.
- **El `not` de `Pendiente` es solo una ayuda al modelo**: el esquema valida el texto antes de
  `Sanitize`, y `### Cerr<!--ado` lo pasa y se publica como `### Cerrado`. Lo que decide es la
  comprobación en Go sobre el comentario ya compuesto, en `respond` (ADR-01 de `protocolos/comment/ADR.md`). No se quita esa
  comprobación porque el esquema «ya lo cubre», ni se meten en el esquema reglas sobre `<!--` o
  `\r`.
- **Las `description` de los esquemas son instrucciones para el modelo**, que las ve con
  `--json-schema` y en `~/factory/esquemas/`: dicen lo que el agente tiene que saber de un campo y no
  sale de su tipo. La de `opciones` en `decidir-fase` dice que van sin «Otra» y sin «(recomendada)»
  en el texto, porque los pone el Engine al componer la ronda (ADR-07). Si cambia lo que dice una,
  se cambia también lo que dicen el skill y `formatos.md`.
- **El `motivo` de `decidir-fase`** lo comprueba el esquema (`minLength: 1`) y Go solo mira que sea
  de una línea. Un motivo solo de espacios pasa (ADR-06).
- **El error de validación no se reformatea**: se envuelve tal cual (ADR-04).

## `entrada.json`

- `Comments`, `RoundInput.Replies` y `DevInput.Issues` a `nil` salen como `null`, no como `[]`. Si
  el agente tiene que ver una lista vacía, quien monta el `Input` (`factory`) la crea vacía.

## Cómo se comporta `jsonschema/v6`

- Un campo de más se informa en el objeto padre, no en el campo: `at '/informe': additional
  properties 'version' not allowed`, no `at '/informe/version'`.
- El error es multilínea y ya nombra el campo (`at '/fase': …`). En el log no rompe la línea porque
  el handler escapa los saltos (ADR-02 de `primitivas/logging/ADR.md`).
- La URL con la que se añade el esquema es `esquemas:///<tipo>.v1.json`. Con una ruta relativa la
  biblioteca la convierte en `file://<cwd>/…` y esa ruta del host acaba en el mensaje de error.
- Trae los metaesquemas (draft 2020-12) dentro: compilar no necesita red.

## Cómo se comporta `--json-schema` de Claude Code

Comprobado con Claude Code 2.1.336 pasándole los esquemas reales. Reglas para quien toque un esquema:

- **Nada de `"$schema"`**: con `"$schema": "https://json-schema.org/draft/2020-12/schema"` claude
  sale con 1 antes de empezar: `--json-schema is not a valid JSON Schema: no schema with key or ref
  "https://json-schema.org/draft/2020-12/schema"`. El draft 2020-12 lo fija el compilador de Go
  (`DefaultDraft` en `schema.go`). No se quita en `Schema()` al leer el fichero: el fichero tiene que
  ser exactamente lo que ve el agente (ADR-02).
- **Nada de `allOf`, `anyOf` ni `oneOf` en la raíz**: la API lo rechaza y la sesión acaba con
  `is_error` true pero `subtype` `success`, `api_error_status` 400 y `result` `API Error: 400
  tools.8.custom.input_schema: input_schema does not support oneOf, allOf, or anyOf at the top
  level`. Varias reglas entre campos van como `if/then/else` anidados (los de `respuestas-*`), cada
  `if` con su `required`. No se han probado `dependentSchemas` ni meter las condiciones dentro de
  las propiedades (miran un campo hermano, no el suyo).
- **`"type"` en cada rama**: un `then` o un `not` con `minItems` o `pattern` y sin su `"type"` hace
  que Claude Code (valida con Ajv) escriba en stderr `strict mode: missing type "array" for keyword
  "minItems" … (strictTypes)`. Con el `"type"` puesto no sale nada.
- `if/then`, `not`, `pattern`, `const` y `minItems` sí se aplican: Claude Code valida y el modelo
  reintenta hasta cumplir (un `Humano` con `dudas: []` se rechaza con `'/dudas: must NOT have fewer
  than 1 items'` y el modelo añade una duda). Un `required` que se le pide omitir lo rellena (con
  `"-"`, por ejemplo): por eso vale ADR-03.
- Sin comprobar aparte: que Claude Code aplica el `not` de `Pendiente` con alternancias anidadas
  (`^### (Respuesta no recogida|Falta algo en tu (respuesta|conflicto)|Cerrado)`). Las sesiones de
  `respuestas-*` del banco de pruebas de skills (tag `skills`, ver
  [compilar y probar](../../comun/compilar-y-probar.md)) llevan ese esquema, pero ningún caso se ha hecho para
  ver que lo rechaza.

Que `--json-schema` salga en `claude -p --help` de la versión que lleva la plantilla del Brain está en
[claude](/agents_wiki/software-factory/integraciones/claude/claude.md#la-opción---json-schema-en-la-versión-de-claude).

## Cómo se prueba

```bash
go test ./engine/internal/protocolos/agent/...
```

Cada tipo tiene un ejemplo válido en `testdata/<tipo>.valid.json` que
pasa el esquema, se decodifica al struct y, codificado otra vez, sale igual: es lo que comprueba que
esquema y struct no se separan. Al cambiar un esquema o un struct se cambia también su ejemplo.

Las `testdata/salida-*.json` son salidas de `claude -p`, no del contrato: cómo se sacan, en
[claude](/agents_wiki/software-factory/integraciones/claude/claude.md#cómo-se-prueba).
