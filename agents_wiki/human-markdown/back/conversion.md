---
description: Cómo se convierte spec.md en spec.json (back/src/conversion) - el parser con un fichero por tipo de bloque, el modelo intermedio con líneas, las validaciones de ids, referencias y valores, el armado del JSON con la vista migrada, el schema con ajv y cómo se prueba con banco-cuentas
---

# Conversión de spec.md a spec.json

`back/src/conversion/` convierte el `spec.md` que escribe el agente en el `spec.json` que sirve el
back y enseña el front. Es puro: recibe texto y devuelve un objeto o una lista de errores con su
línea; no lee ni escribe ficheros (eso lo hace el comando [`build`](cli.md)). Por qué se hace con un
comando y es estricto, en ADR-03 y ADR-04 de [ADR.md](ADR.md). El formato de `spec.md` y qué cuenta
cada pieza, en [Especificación](../dominio/especificacion.md).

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
  `ruleNode`, `parseStep`…) y `ErrorConversion`, el error con la línea de `spec.md`.
- Un `diagrama` va a las entidades o a las pantallas según la sección en la que está.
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
`EntidadIntermedia`…) conserva la línea de `spec.md` de cada pieza (`linea`, `lineaActor`…). El
conversor las usa para los errores de la semántica y las descarta al armar el JSON.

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

Los errores salen ordenados por línea. Qué no se comprueba está explicado en la cabecera del fichero
(por ejemplo, el `actor` de una acción es texto libre).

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
- Las pantallas fusionan el wireframe y el breadboard de cada `P-nn`; los escenarios van dentro de
  su caso de uso; las acciones, dentro de su entidad.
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
- Cada parser, `helpers.ts`, la semántica, el validador y `migrarVista` tienen su `*.spec.ts` al
  lado.
