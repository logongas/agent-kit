---
description: Cómo se convierte spec.md en spec.json (back/src/conversion) - el parser con un fichero por tipo de bloque, las acciones de pantalla del wireframe (lanza= y accion:, con su «cuándo»), el modelo intermedio con líneas, en qué pantalla ocurre un paso y si es una acción de la persona (pantalla-del-paso.ts), de qué actores es una operación o un caso de uso (actores.ts), las validaciones de ids, referencias, valores, modificadores de un campo, `campo:` de una restricción, operaciones de pantalla y actores, el armado del JSON con acciones, ocurreEn, esAccion, actores y la vista migrada, el schema con ajv y cómo se prueba con banco-cuentas
---

# Conversión de spec.md a spec.json

`back/src/conversion/` convierte el `spec.md` que escribe el agente en el `spec.json` que sirve el
back y enseña el front. Es puro: recibe texto y devuelve un objeto o una lista de errores con su
línea; no lee ni escribe ficheros (eso lo hace el comando [`build`](cli.md)). Por qué se hace con un
comando y es estricto, en ADR-03 y ADR-04 de [ADR.md](ADR.md). El formato de `spec.md` y qué cuenta
cada artefacto, en [Especificación](../dominio/especificacion.md).

## Pasos

`MarkdownToSpecService.convertir(textoMd, vistaAnterior?)` (`markdown-to-spec.service.ts`) devuelve
`{ json, errores }` y tiene tres pasos; si uno da errores, no hace los siguientes y `json` es
`undefined`:

1. **Parsear** (`parser/parse-spec.ts`): del texto al [modelo intermedio](glosario.md).
2. **Validar la semántica** (`spec-semantica.service.ts`): lo que el schema no puede ver.
3. **Armar el JSON** con el modelo.

La validación contra el schema (`SpecValidatorService`) es aparte: la llama quien escribe el
fichero, `build`, sobre el JSON ya armado.

## Parser

`parseSpec(md)` recorre el documento y se ocupa de su estructura: front-matter (sus valores son
texto, tal cual, salvo `sources`, la lista de las líneas `- resource: <ruta>` de la cabecera de los
planes de `/do-plan`, para que una especificación pueda ser uno de ellos), `# Título`, secciones `##` (su clave se normaliza con `claveSeccion`), texto libre en
párrafos, la tabla de requisitos y las listas `- S-nn · …` y `- Q-nn · …` de supuestos y preguntas.
Cada bloque ```` ```tipo ```` lo despacha al parser de su tipo.

- **Un parser por tipo de bloque**, en `parser/bloques/<tipo>.ts`: `actor`, `entidad`, `accion`,
  `caso-uso`, `escenario`, `estados`, `diagrama`, `breadboard` y `wireframe`. Todos tienen el mismo
  contrato, `(lineas, lineaInicial)`: las líneas del bloque sin las vallas y la línea de `spec.md`
  de la primera, para poder dar la de cada error. Se registran en `REGISTRO_PARSERS`
  (`parse-spec.ts`); un tipo nuevo es un fichero nuevo y una entrada en el registro. Ningún parser
  depende de otro.
- **`parser/helpers.ts`**: las piezas que comparten (`splitTop`, `list`, `kvBlock`, `tree`,
  `ruleNode`, `parseStep`…) y `ErrorConversion`, el error con la línea de `spec.md`. El patrón
  `Entidad.Operación` (`PATRON_ENTIDAD_OPERACION` y `leerEntidadOperacion`) es uno solo para el
  `[Entidad.Operación]` de los pasos y el `lanza=` y el `accion:` del wireframe, para que las tres
  formas acepten los mismos nombres.
- Un `diagrama` va a las entidades o a las pantallas según la sección en la que está.
- **Acciones de pantalla** (`parser/bloques/wireframe.ts`): las operaciones que declara el
  wireframe (ADR-05 de [ADR.md](ADR.md)) van en `WireframeIntermedio.acciones`
  (`{ entidad, nombre, cuando, linea }`), siempre presente, de la pantalla entera aunque estén
  después de un `pestana:`, y en el orden en que aparecen (de arriba abajo y de izquierda a
  derecha, componentes y líneas mezclados). Salen de dos sitios:
  - El atributo `lanza=Entidad.Operación` de un componente, en cualquier posición después del
    tipo. La operación llega hasta el primer espacio, así que no puede llevar espacios, y
    `lanza=X.Y->P-02` pegado es un error. Su «cuándo» lo da `cuandoDelComponente(tipo, textos)`
    según el tipo: «al pulsar «X»» (y un tipo desconocido, que rechaza la semántica), «al pulsar un
    elemento» en `tabla`, `lista` y `tarjeta`, «al cambiar «X»» en `campo`, `area`, `editor`, `selector` y `check`, «al
    cambiar de pestaña», «al abrir «X»» en `dialogo` y «al llegar una petición» en `cola`; «X» es el
    primer texto, y sin texto se dice sin él.
  - Una línea `accion: Entidad.Operación · cuándo`, partida en el primer `·`. Aquí la operación sí
    puede llevar espacios.

  Son error del parser, con su línea: un componente con más de un `lanza=`, un `lanza=` o un
  `accion:` que no es `Entidad.Operación` y un `accion:` sin cuándo. Que la operación exista y se
  permita lo comprueba la [semántica](#semántica).
- **Los errores se juntan, no se para en el primero.** Con un error en un bloque se salta su
  contenido y se sigue. Son error, con la línea de la valla de apertura: un bloque de tipo
  desconocido o sin tipo, un bloque `regla` suelto (las reglas van dentro de una entidad, una acción
  o un wireframe), un bloque sin cerrar y un front-matter sin cerrar.
- **Atributos de una regla**: cada tipo de regla (`RES`, `CC`, `VAL`, `RN`, `RUI`) admite solo los
  atributos que el schema le permite (`ATRIBUTOS_REGLA` en `helpers.ts`); otro es un error con su
  línea.
- Las líneas cuentan sobre el `spec.md` original: incluyen el front-matter y no se ven afectadas
  por los `\r`.

## Modelo intermedio

Lo que devuelve `parseSpec` (`ModeloIntermedio`) y los parsers de cada bloque (`ActorIntermedio`,
`EntidadIntermedia`…) conserva la línea de `spec.md` de cada artefacto (`linea`, `lineaActor`…). El
conversor las usa para los errores de la semántica y las descarta al armar el JSON.

## En qué pantalla ocurre un paso

`pantalla-del-paso.ts` (puro, sobre el modelo intermedio) es el único sitio con dos reglas (ADR-05
de [ADR.md](ADR.md)): si un paso es una acción de la persona y en qué pantalla ocurre. Las usan la
semántica y el armado, y el front solo lee el resultado (`esAccion` y `ocurreEn`).

**Acción de la persona**: `esAccionDePersona(texto)` dice si el paso es algo que hace la persona
(y no lo que ve o lo que pasa). Lo es si el texto tiene, como palabra entera y sin distinguir
mayúsculas, una de `pulsa`, `toca`, `selecciona`, `elige`, `escribe`, `rellena`, `marca`,
`introduce` o `pestaña` (la regex privada `ACCION_DE_PERSONA`). Solo esas formas: «pulsando» o
«Pulsar» no casan.

**Pantalla en la que ocurre.** No es la pantalla a la que lleva el paso (`-> P-nn`, `llevaA` en el
front):

- Un paso de un caso de uso ocurre en la última pantalla a la que han llevado los anteriores (al
  principio, la primera de `pantallas:`), salvo que lleve `-> P-nn` y no sea una acción de la
  persona: entonces ocurre en esa.
- Una alternativa ocurre en la pantalla del paso del que sale (`2b`, en la del `2`, que en el modelo
  intermedio es `2a`), buscado por su número. Si no hay paso con ese número, se toma el de la
  posición `número - 1`.
- Un paso de un escenario: la misma regla sobre los pasos del escenario, empezando por la primera
  pantalla de su caso de uso (`caso:`).
- Si el caso de uso no tiene pantallas, es `null`.

Se usa por listas: `pantallasDePasos`, `pantallasDeAlternativas` y `pantallasDeEscenario` dan una
pantalla por paso, en el mismo orden.

## De qué actores es una operación o un caso de uso

`actores.ts` (puro) es el único sitio con esta regla (ADR-06 de [ADR.md](ADR.md)).
`resolverActores(texto, actores)` parte por comas el `actor` escrito, y cada trozo vale por el actor
declarado con ese nombre o por todos los que empiezan por él seguido de un espacio («Cliente» →
«Cliente particular» y «Cliente empresa»), sin contar mayúsculas ni tildes. Devuelve los nombres
como están declarados, sin repetir y en el orden de la declaración, y en `noExisten` los trozos que
no encajan con ninguno. La usan la semántica y el armado, y el front solo lee el resultado
(`actores`).

## Semántica

`SpecSemanticaService.validar(modelo)` trabaja sobre el modelo intermedio, no sobre el JSON, para
dar la línea. Solo se llama si el parseo no ha dado errores: sobre un modelo a medias daría falsos
errores. Comprueba:

- **Duplicados**: ids (`R-nn`, `CU-nn`, `ESC-nn`, `P-nn`, `S-nn`, `Q-nn`, reglas), nombres de
  entidad, actor, operación y campo, y bloques `estados` de una misma entidad. Señala la segunda
  aparición y dice la línea de la primera.
- **Referencias rotas**: a requisitos, casos de uso, pantallas, actores, entidades, reglas y
  operaciones desde actores, casos de uso, escenarios, pasos, relaciones, diagramas, breadboard y
  wireframes.
- **Valores**: icono de actor, prioridad, tipo de escenario, tipo de campo (`texto(10`, `enum` sin
  valores…), cardinalidad, tipo de componente, formato de los ids, que el tipo de una regla case
  con su sitio (`VAL` bajo `valida:`, `RUI` bajo `ui:`…), que una `VAL` tenga mensaje y que los
  estados de un bloque `estados` coincidan con los valores del `enum` de su entidad.
- **Modificadores de un campo** (`validarCampo`, `spec-semantica.service.ts`; ADR-09 de
  [ADR.md](ADR.md)): `obligatorio`, `único` (o `unico`) y `autogenerado` ya no son modificadores y
  dan error con la línea del campo y un mensaje que dice qué escribir (`MODIFICADORES_QUE_YA_NO_EXISTEN`):
  `requerido`; una `RES` sin `campo:`; y `calculado` con una `CC` de `calculo: número consecutivo`.
  Se comparan sin tildes, como `calculado` y `opcional`. El error no sale al armar el JSON
  (`campo()` en `markdown-to-spec.service.ts` solo convierte `calculado` en booleano) sino aquí, que
  es donde ya se recogen los errores con su línea.
- **`campo:` de una `RES`** (solo las del bloque `restricciones:`): tiene que ser un atributo
  declarado de su entidad, y es error si no existe, si es una relación (el mensaje dice que una regla
  sobre una relación es de entidad y que se le quite el `campo:`). Un campo `calculado` sí vale: sus
  restricciones son el contrato de su `CC`. El `campo:` de una `VAL` no se comprueba: dice en
  qué campo del formulario sale el mensaje.
- **Operaciones** (`refOperacion`, la misma para pasos y pantallas): que exista la entidad, que
  exista su operación (su bloque `accion`; una básica que no se escribe no existe) y que no lleve
  `no:`. La comprueba cada paso, alternativa y paso de escenario que dispara `[E.Op]` («… dispara
  [E.Op], pero esa operación no se permite») y cada acción de un wireframe («La pantalla P-nn
  declara E.Op, pero esa operación no se permite»).
- **Operaciones de la pantalla del paso**: un paso, una alternativa o un paso de escenario que
  dispara `[E.Op]` y ocurre en una pantalla que no declara `E.Op` da «… dispara [E.Op] en P-nn,
  pero P-nn no la declara (añade lanza=E.Op …)». No se comprueba si la operación ya ha dado error
  (un solo error por línea), si no se sabe en qué pantalla ocurre (caso de uso sin pantallas) o si
  esa pantalla no tiene wireframe (solo breadboard). Una operación declarada que ningún paso usa no
  es error.
- **Actores** ([la regla](#de-qué-actores-es-una-operación-o-un-caso-de-uso)): el `actor` de un
  caso de uso tiene que existir, y toda operación que se permite tiene que tener `actor` y que
  exista. El mensaje de un caso de uso cita el texto entero de `actor`; el de una operación, solo
  los actores que faltan. En el de una operación una coma de más se ignora; en el de un caso de uso
  es un error. Aquí una operación se permite si no tiene `no:` con su motivo: un `no:` vacío cuenta
  como permitida, como al armar el JSON, mientras que para los pasos y las pantallas
  (`refOperacion`) basta con que la línea `no:` esté. Ningún nombre de actor es especial.

Quién da cada mensaje lo dice su principio: «El paso 2 del caso de uso CU-01» (sin la `a` de la
rama principal), «La alternativa 3b del caso de uso CU-01», «El paso 1 del escenario ESC-01».

Los errores salen ordenados por línea. Qué no se comprueba está explicado en la cabecera del fichero
(por ejemplo, el `campo:` de una `VAL`).

## Armado del JSON

El resto de `convertir` (porte de `mdToJson` del prototipo) pasa el modelo a `SpecJson`
(`spec.model.ts`, sacado del schema):

- Orden de claves fijo: `formato` (`human-spec/spec@1`), `meta`, `titulo`, `resumen`, `problema`,
  `actores`, `requisitos`, `datos`, `estados`, `casosUso`, `pantallas`, `supuestos`, `preguntas` y
  `vista`, siempre la última. No hay `$schema`.
- **Claves obligatorias siempre**: aunque estén vacías salen `actores`, `requisitos`, `estados`,
  `supuestos`, `preguntas` (`[]`), `resumen` y `problema` (`''`). Con `casosUso`, `datos.entidades`
  y `pantallas.lista`, que el schema también exige, son las únicas rutas que `limpiar` conserva
  vacías; el resto de claves vacías (`''`, `false`, listas vacías salvo `campos`, `filas`, `pasos`
  y `transiciones`) se quitan. Ver ADR-04.
- **Campos de una entidad** (`campo()`): `tipo`, `tamano` o `valores` salen del tipo, y de los
  modificadores solo `calculado` (booleano) tiene propiedad propia; `opcional` se ignora y todo lo
  demás, tal como está escrito (`requerido`, `> 0`, `solo dígitos`…), va a `condiciones`, una lista de
  textos. No hay propiedades `obligatorio`, `unico` ni `autogenerado`, y el schema las rechaza
  (ADR-09 de [ADR.md](ADR.md)).
- Las pantallas fusionan el wireframe y el breadboard de cada `P-nn`; los escenarios van dentro de
  su caso de uso; las acciones (bloques `accion`), dentro de su entidad.
- Cada pantalla lleva `acciones` (`{ entidad, nombre, cuando }`, sin la línea), las operaciones que
  declara su wireframe, en su orden; sin ninguna, `limpiar` quita la clave.
- Cada paso de un caso de uso, alternativa o escenario lleva `ocurreEn`, la pantalla en la que
  ocurre ([arriba](#en-qué-pantalla-ocurre-un-paso)); si es `null`, la clave no sale. Y lleva
  `esAccion: true` si es una acción de la persona (`esAccionDePersona`); si no, la clave no sale.
  Las líneas de `espera` no llevan ninguna de las dos.
- Cada operación que se permite y cada caso de uso llevan `actor`, tal como está escrito, y
  `actores`, los declarados a los que corresponde
  ([arriba](#de-qué-actores-es-una-operación-o-un-caso-de-uso)). El schema exige los dos; una
  operación que no se permite solo lleva `nombre` y `noSePermite`.
- **`vista`**: la `vistaAnterior` pasa por `migrarVista` (`migrar-vista.ts`) y, si no hay, es `{}`.
  `spec.md` nunca la lleva: es lo que ha hecho la persona, y regenerar el fichero no la pierde.
  `migrarVista` renombra las claves antiguas: en `posiciones`, `datos` pasa a `diagramas-entidades`
  y `pantallas`/`pantallas-wf` a `diagramas-pantallas`; en `revisado`, `diagrama:datos` pasa a
  `diagrama:entidades`. Solo cambia claves, no lo marcado ni lo colocado, y no toca `pendiente`.

## Schema

`SpecValidatorService.validar(json)` (`spec-validator.service.ts`) valida contra
`back/schema/spec.schema.json` (JSON Schema 2020-12, estricto: no admite claves que no conozca) con
ajv (`Ajv2020` y `ajv-formats`). Lee el schema desde `back/schema/` con una ruta relativa a su propio
fichero, así que vale tanto desde `src/` como desde `dist/`. Devuelve un error por cadena con el
formato `ruta/en/el/json: mensaje` (`(raíz)` si es del objeto entero), en español; los repetidos y el
ruido de las ramas `if` se quitan. Se desactiva `strictTypes` porque el schema usa `properties` sin
`type` dentro de sus `if` y `allOf`; el resto de `strict` sigue activo.

## Pruebas

- **Prueba de oro**: `spec.md` de `test/fixtures/banco-cuentas/` con la `vista` de su `spec.json`
  da un JSON idéntico a ese `spec.json` (`markdown-to-spec.service.spec.ts`). La carpeta tiene
  además `prototipo-bloques.json`, el modelo intermedio que daba el parser del prototipo para ese
  `spec.md`, con el que comparan los tests de los parsers de bloque; `test/helpers/sin-lineas.ts` quita del
  modelo las claves de línea para poder compararlo.
- Cada parser, `helpers.ts`, `pantalla-del-paso.ts`, `actores.ts`, la semántica, el validador y
  `migrarVista` tienen su `*.spec.ts` al lado.
