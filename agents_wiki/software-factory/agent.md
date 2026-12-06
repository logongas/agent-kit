---
description: Qué hay que respetar al tocar los esquemas JSON de los agentes y sus structs (todo required, sin $schema ni allOf en la raíz, if con required, la plantilla de decidir-fase, las description como instrucciones al modelo con opciones sin «Otra» ni «(recomendada)»), cómo se comportan jsonschema/v6, --json-schema y la salida de claude -p (cuota agotada incluida, y una sesión success con stop_reason tool_use) y cómo se sacan sus testdata.
---

# El contrato con los agentes (paquete `agent`)

Qué recibe cada tipo de agente está en
[`input.go`](/software-factory/engine/internal/agent/input.go), y qué devuelve, en los esquemas de
[`/software-factory/engine/internal/agent/schemas/`](/software-factory/engine/internal/agent/schemas/)
(ver `doc.go`). Aquí va lo que no se ve ahí.

## Reglas al tocar los esquemas y los structs

- **Un fichero por tipo y versión** (`<tipo>.v1.json`), aunque dos tipos tengan el mismo esquema:
  `respuestas-dudas` y `respuestas-cerrar` son iguales salvo el `title` y se cambian a la vez
  (ADR-14 de [ADR.md](ADR.md)).
- **Todas las propiedades de todos los objetos son `required`**, salvo `opciones[].recomendada`;
  los vacíos se escriben explícitos (`[]`, `""`) y el `informe` de `fusionar` no admite `version`
  (ADR-16). Un campo nuevo entra en `required` salvo que haya un motivo como el de `recomendada`.
- **Cada `if` lleva `required`** de la propiedad que mira (`"if": {"required": ["fase"], …}`): sin
  él, el `if` se cumple cuando falta la propiedad y salen errores contradictorios.
- **Los `testdata/<tipo>.valid.json` no pueden llevar `"recomendada": false`**: el `omitempty` del
  struct lo quita al volver a codificar y la prueba de ida y vuelta falla. Lo mismo para cualquier
  campo `omitempty` que se ponga a su valor cero.
- **La plantilla de `decidir-fase`** lleva `"enum": "__FASES__"` (entre comillas, para que el
  fichero siga siendo JSON válido) y `Schema` lo sustituye como texto por la lista de fases. El
  hueco tiene que aparecer una sola vez en el fichero, y el fichero se escribe pensando en que lo
  lee el agente en el sandbox tal cual (ADR-15).
- **El título de `Humano` va anclado y el `not` de `Pendiente` no**: con `Humano` la primera línea
  es exactamente `### Falta algo en tu respuesta`; con `Pendiente` se rechaza todo lo que empiece
  por un título que el Engine lea como suyo (`### Respuesta no recogida`, `### Falta algo en tu
  respuesta`, `### Falta algo en tu conflicto`, `### Cerrado`), aunque siga la línea. No se
  «arregla» anclando el `not` (ADR-18). Un título nuevo en `comment.KeepsRound` o `comment.Closing`
  se añade también a este `not` en los dos `respuestas-*`.
- **El `not` de `Pendiente` es solo una ayuda al modelo**: el esquema valida el texto antes de
  `Sanitize`, y `### Cerr<!--ado` lo pasa y se publica como `### Cerrado`. Lo que decide es la
  comprobación en Go sobre el comentario ya compuesto, en `respond` (ADR-42). No se quita esa
  comprobación porque el esquema «ya lo cubre», ni se meten en el esquema reglas sobre `<!--` o
  `\r`.
- **Las `description` de los esquemas son instrucciones para el modelo**, que las ve con
  `--json-schema` y en `~/factory/esquemas/`: dicen lo que el agente tiene que saber de un campo y no
  sale de su tipo. La de `opciones` en `decidir-fase` dice que van sin «Otra» y sin «(recomendada)»
  en el texto, porque los pone el Engine al componer la ronda (ADR-146). Si cambia lo que dice una,
  se cambia también lo que dicen el skill y `formatos.md`.
- **El `motivo` de `decidir-fase`** lo comprueba el esquema (`minLength: 1`) y Go solo mira que sea
  de una línea. Un motivo solo de espacios pasa (ADR-19).
- **El error de validación no se reformatea**: se envuelve tal cual (ADR-17).

## `entrada.json`

- `Comments`, `RoundInput.Replies` y `DevInput.Issues` a `nil` salen como `null`, no como `[]`. Si
  el agente tiene que ver una lista vacía, quien monta el `Input` (`factory`) la crea vacía.

## Cómo se comporta `jsonschema/v6`

- Un campo de más se informa en el objeto padre, no en el campo: `at '/informe': additional
  properties 'version' not allowed`, no `at '/informe/version'`.
- El error es multilínea y ya nombra el campo (`at '/fase': …`). En el log no rompe la línea porque
  el handler escapa los saltos (ADR-09).
- La URL con la que se añade el esquema es `esquemas:///<tipo>.v1.json`. Con una ruta relativa la
  biblioteca la convierte en `file://<cwd>/…` y esa ruta del host acaba en el mensaje de error.
- Trae los metaesquemas (draft 2020-12) dentro: compilar no necesita red.

## Cómo se comporta `--json-schema` de Claude Code

Comprobado con Claude Code 2.1.336 pasándole los esquemas reales (arquitectura «Contexto / Claude
Code»). Reglas para quien toque un esquema:

- **Nada de `"$schema"`**: con `"$schema": "https://json-schema.org/draft/2020-12/schema"` claude
  sale con 1 antes de empezar: `--json-schema is not a valid JSON Schema: no schema with key or ref
  "https://json-schema.org/draft/2020-12/schema"`. El draft 2020-12 lo fija el compilador de Go
  (`DefaultDraft` en `schema.go`). No se quita en `Schema()` al leer el fichero: el fichero tiene que
  ser exactamente lo que ve el agente (ADR-15).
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
  `"-"`, por ejemplo): por eso vale ADR-16.
- Sin comprobar aparte: que Claude Code aplica el `not` de `Pendiente` con alternancias anidadas
  (`^### (Respuesta no recogida|Falta algo en tu (respuesta|conflicto)|Cerrado)`). Las sesiones de
  `respuestas-*` del banco de pruebas de skills (tag `skills`, ver
  [compilar y probar](compilar-y-probar.md)) llevan ese esquema, pero ningún caso se ha hecho para
  ver que lo rechaza.
- El Claude Code de la plantilla del Brain lista `--json-schema` en `claude -p --help` (medido con
  la 2.1.337). La plantilla hace `claude update` en cada construcción, así que una versión nueva
  podría cambiarlo.

## La salida de `claude -p --output-format json`

- El resultado validado llega en `structured_output` del objeto `"type":"result"`, y `result` trae
  ese mismo JSON como texto. Sin `--json-schema`, o con `subtype` `error_max_turns`, no hay
  `structured_output` (con `error_max_turns`, tampoco `result`).
- Con `--verbose` la salida es un array de eventos (`system`, `assistant`, `user`,
  `rate_limit_event`, `result`), y el `result` es el último.
- Telemetría: el razonamiento está en `usage.output_tokens_details.thinking_tokens`, los subagentes
  en `subagent_stats.spawned` y las denegaciones son la longitud de `permission_denials`.
  `modelUsage` incluye lo que gastan los subagentes y no cuadra con `usage`.
- **Una sesión puede acabar con `subtype` `success` y `stop_reason` `tool_use`**, es decir, cortada
  tras una llamada a una herramienta sin haber terminado: se vio una vez, en una sesión de
  Planeando (13 turnos, 60 s), cuyo informe dijo que se cortó antes de terminar el patrón y que
  `tareas.md` no estaba escrito. Sin explicar; en las demás sesiones de Planeando de ese recorrido
  no pasó. El Engine no mira `stop_reason` (no está en el código): esa vuelta acabó `bien` y publicó su
  informe, que era el que decía que la sesión se había cortado (ver
  [brain](brain.md#lo-visto-en-las-sesiones-reales)).
- Un campo que llega con otro tipo (otra versión de claude) no tira la sesión: se queda a cero,
  y si es un puntero apunta a cero en vez de quedar `nil`, así que en la telemetría sale `0` y no
  `null` (ADR-22). Un campo que no viene sí queda `nil`.

### Cuota agotada

No se ha podido provocar: la forma sale del esquema del mensaje result y del código de Claude Code
2.1.336. El objeto `result` lleva `is_error` true, `subtype` `success`, `terminal_reason`
`api_error`, `api_error_status` 429, `api_error_type` `rate_limit_error`, `api_error`
`usage_limit_reached` y `result` `You've hit your <límite> · resets <hora>`. `api_error` está
marcado `@internal` en Claude Code, que dice que un valor desconocido se trate como ausente.

- Cómo lo reconoce `QuotaExhausted` y por qué, en ADR-20 de [ADR.md](ADR.md). Si `api_error` viene,
  manda él: un `429` cualquiera **no** es cuota (también lo dan la limitación temporal del servidor y
  la política de la organización).
- `model_requires_usage_credits` es fallo, no cuota (ADR-21).
- Si una versión nueva de claude cambia `api_error` o el texto de `result`, se cambia solo
  `QuotaExhausted`, que es la única que sabe esto.

## Cómo se prueba

```bash
go test ./engine/internal/agent/...
```

Cada tipo tiene un ejemplo válido en `testdata/<tipo>.valid.json` que
pasa el esquema, se decodifica al struct y, codificado otra vez, sale igual: es lo que comprueba que
esquema y struct no se separan. Al cambiar un esquema o un struct se cambia también su ejemplo.

Las `testdata/salida-*.json` son salidas reales de `claude -p` sacadas en un sandbox de usar y tirar,
salvo `salida-cuota-sintetica.json`, construida a mano con la forma de arriba sobre una salida real
de error de API. Para sacar otras:

- Se crea el sandbox con `sbx create … claude <carpeta vacía>`, se hace `claude update` dentro y se
  lanza claude con la entrada estándar sin terminal. Al acabar, `sbx rm` (ver
  [entorno](entorno.md)).
- Para provocar una denegación hay que lanzar claude con `--permission-mode default`: con el modo
  por defecto del sandbox, `Write` se permite y no sale ninguna.
- Antes de guardarlas se quitan los datos de uso de la cuenta: `credential_expires_at`, lo que trae
  el evento `system/init` (se deja solo su identificación) y el `rate_limit_info` de
  `rate_limit_event`.
