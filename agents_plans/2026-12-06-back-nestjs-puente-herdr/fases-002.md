---
description: Fase 2 del back - portar a TypeScript el conversor spec.md → spec.json del prototipo (helpers, parseSpec, bloques, mdToJson), validarlo con el schema y con reglas propias, y el comando build.
sources:
  - resource: fases.md
---

# Fase 2 · Conversión

Que Claude pueda ejecutar `build --spec <ruta/spec.json>` y obtener un `spec.json` válido a partir del `spec.md` de al
lado, o una lista de errores con su línea sin que se escriba nada.

Fase de [fases.md](fases.md) (sus reglas mandan). Se aplica con `/do-plan-aplicar` sobre este fichero; cada tarea se
programa con `/do-programar` sobre su fichero y su check lo marca quien la lanza. **Preguntas**: no se le pregunta al
usuario; se toma la respuesta recomendada y se apunta en el resumen.

## Intención

El conversor del prototipo es JS de navegador sin tipos ni tests, con defectos (un `regla` suelto lanza `TypeError`, un
bloque desconocido se ignora, no valida nada, quita claves que el schema exige). Se porta por piezas pequeñas, cada una
con sus tests, para acabar con la prueba de oro: `banco-cuentas/spec.md` da exactamente `banco-cuentas/spec.json`.

## Contexto

Prototipo en `/home/logongas/Documentos/desarrollo/human-spec/prototipos/`:

- `src/hs-core.js`: helpers 13-135 (`splitTop` 42, `list` 52, `kvBlock` 59-74, `tree` 77-89, `kv` 92, `unquote` 93,
  `ruleNode` 96-109, `letraPrincipal` 113-116, `parseStep` 118-135; `esc`, `el`, `linkify` y `serial` son de DOM o de
  huellas y no se portan).
- `parsers` 137-267: actor 138, entidad 142, accion 162, regla 180, caso-uso 184, escenario 189, estados 194,
  diagrama 208, breadboard 214, wireframe 232. Ningún parser depende de otro: la unión (pantallas = breadboard +
  wireframe, escenarios dentro de su caso de uso) la hace `md2json`.
- `parseSpec` 269-311 (front-matter 272, despacho por fence 279-293 con el destino del diagrama según la sección en 287,
  título 294, secciones 295 con clave normalizada en 278, requisitos 297-301, supuestos/preguntas 302-304, texto 305/308).
- `indexModel` 314-406: solo hacen falta `accionesDe` (325) y `escenariosDe` (335), que son filtros.
- `migrarVista` 485-489: renombra claves antiguas de `vista`.
- `md2json.mjs`: `clean` 21-32, `textoDeSeccion` 34-47, `parrafos` 48, `regla` 51-56, `campo` 59-74, `operacion`
  76-87, `paso` 89, `fila` 90, vista 95, fusión de pantallas 99 y 130-145, escenarios 128, escritura 150. Orden de
  claves: `formato`, `meta`, `titulo`, `resumen`, `problema`, `actores`, `requisitos`, `datos`, `estados`, `casosUso`,
  `pantallas`, `supuestos`, `preguntas`, `vista` (sin `$schema`, decisión 8 de [fases.md](fases.md)).
- `spec.schema.json` (478 líneas, JSON Schema 2020-12, `additionalProperties: false`; `vista` con `posiciones`,
  `revisado`, `pendiente`; `$defs/marca` con `huella` y `fecha` obligatorias).
- Caso de oro: `/home/logongas/Documentos/desarrollo/human-spec/examples/banco-cuentas/spec/spec.md` (31 KB, 14 accion,
  3 actor, 1 breadboard, 8 caso-uso, 5 diagrama, 6 entidad, 24 escenario, 2 estados, 8 wireframe) y `spec.json` (72 KB).
- `FORMATOS.md` documenta el formato de `spec.md` y de `spec.json`.

## Tareas

- [✅] [2.1 · Schema, tipos, fixtures y validador](fases-002-001.md)
- [✅] [2.2 · Helpers del parser](fases-002-002.md)
- [✅] [2.3 · `parseSpec`: estructura del documento y despacho de bloques](fases-002-003.md)
- [✅] [2.4 · Bloques actor, entidad y acción](fases-002-004.md)
- [✅] [2.5 · Bloques caso de uso, escenario y estados](fases-002-005.md)
- [✅] [2.6 · Bloques diagrama, breadboard y wireframe](fases-002-006.md)
- [✅] [2.7 · `mdToJson` y prueba de oro](fases-002-007.md)
- [✅] [2.8 · Validaciones de ids, referencias y valores](fases-002-008.md)
- [✅] [2.9 · Comando `build`](fases-002-009.md)

## Comprobación de la fase

Tests en verde, y `node back/dist/cli.js build --spec <copia de banco-cuentas>/spec.json` regenera el fichero idéntico
(conservando `vista`); con un error en el `spec.md` no lo toca y dice la línea.

## Decisiones

Las de [fases.md](fases.md) (7, 8, 10 y la de `regla` suelto) y [back.md](back.md) (6, 7).

## Documentación

- `back/arquitectura.md`: carpeta `conversion/` (parser por bloque, `MarkdownToSpecService`, `SpecValidatorService`),
  `back/schema/`, comando `build` (entrada, salida, errores, códigos de salida, lock).
- `back/ADR.md` (nuevo): ADR-03 y ADR-04 con el texto de [back.md](back.md) › Documentación, y en ADR-04 lo estricto de
  las decisiones 7 y 10 de [fases.md](fases.md).
- `back/glosario.md`: bloque, `vista`, migración de `vista`.
- `index.md` si cambian páginas.

## Dudas pendientes

Ninguna.

## Descartado

Lo de [back.md](back.md) (reutilizar `hs-core.js` con `vm`, que Claude escriba el JSON a mano).

## Fuera de alcance

Cambiar el formato de `spec.md` o de `spec.json`; huellas de revisado en el back (`indexRevision`).
