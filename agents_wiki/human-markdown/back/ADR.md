---
description: Decisiones del back - el front detecta los cambios de spec.json por polling de una versión, el back es el único que escribe la vista (lo que hace la persona) en spec.json, spec.json lo genera un comando que ejecuta Claude con el parser portado a TypeScript, y ese comando valida con el schema, no escribe si hay errores y es estricto con bloques y atributos desconocidos
---

# Decisiones del back

## ADR-01 · El front detecta los cambios por polling de una versión, no por websocket ni SSE

**Contexto:** quien cambia `spec.json` es el agente (al ejecutar `build`), sin avisar al back, y cada
petición de la persona puede cambiar cualquier parte de la especificación. El front carga el JSON
entero y tiene que enterarse de que ha cambiado para volver a leerlo.
**Decisión:** el back expone `GET /api/spec/version`, una versión derivada de la fecha de
modificación y el tamaño de `spec.json`; el front la consulta cada 2 s y, si cambia, vuelve a leer
todo el JSON. El back no necesita aviso del agente: detecta el cambio él mismo al mirar el fichero.
**Alternativas descartadas:**
- Websocket: es bidireccional, algo que no hace falta, y obliga a reconectar a mano cuando el agente
  reinicia el back.
- SSE (Server-Sent Events): vale, pero deja una conexión abierta y es más código para una app local
  de un solo usuario.
- Mandar al front solo lo que ha cambiado (parches): demasiado complejo por las referencias cruzadas
  entre las piezas de la especificación.
- Que el agente avise al back de cada cambio: un paso más que puede olvidarse.
**Consecuencias:** el front tarda hasta 2 s en ver un cambio. Si el back se para y el agente lo
vuelve a levantar, el polling se recupera solo. Solo habría que cambiarlo si hiciera falta un cambio
instantáneo, y entonces SSE antes que websocket. Cómo recarga el front sin tapar la pantalla, en
ADR-11 de [front/ADR.md](../front/ADR.md). Ver [API](../comun/api.md) y
[Arquitectura del back](arquitectura.md).

## ADR-02 · El back es el único que escribe `vista` en spec.json

**Contexto:** la persona revisa, marca pendientes como decididos y coloca los diagramas, y eso tiene
que guardarse en `spec.json`, la única fuente que leen el front y el agente. Mientras tanto el agente
puede ejecutar `build`, que también escribe `spec.json`. Guardarlo en el navegador (`localStorage`, como hacía el
prototipo) contradice la regla 4 de [Revisado](../dominio/revisado.md) (se guarda junto al
markdown, no en la app) y se pierde al cambiar de navegador.
**Decisión:** el front manda `PATCH /api/vista` y el back es el único que escribe `vista`: relee
`spec.json` del disco bajo el mismo lock que usa `build`, fusiona los cambios, escribe de forma
atómica y devuelve la `{ version }` del fichero escrito (`VistaService`).
**Alternativas descartadas:**
- Seguir con `localStorage`: contradice la regla 4 de revisado, el agente no ve lo que revisa la
  persona y se pierde al cambiar de navegador.
- Escribir sin lock: entre leer y escribir `spec.json` una marca de la persona se podría perder, o
  `build` perdería la `vista` que se guardó mientras convertía.
**Consecuencias:** `VistaService` y `build` comparten el lock y la escritura atómica (ver `common/` en
[Arquitectura del back](arquitectura.md)), y `build` conserva la `vista` al regenerar el fichero. La
fecha de una marca de revisado la pone el back al guardarla, no el front. Lo que la persona tuviera
guardado en `localStorage` no se migra. Cómo lo usa el front, en ADR-10 de
[front/ADR.md](../front/ADR.md). Ver [API](../comun/api.md).

## ADR-03 · spec.json lo genera un comando que Claude ejecuta, con el parser portado a TypeScript

**Contexto:** el agente escribe `spec.md` y el front necesita `spec.json`, que es muy grande y tiene
un schema estricto. Alguien tiene que convertir uno en otro cada vez que el agente edita `spec.md`.
El prototipo (`human-spec`) tiene el conversor en `hs-core.js`, JS de navegador sin tipos ni tests.
**Decisión:** un comando del back, `build`, que Claude ejecuta tras editar `spec.md`. Usa un parser
portado a TypeScript (un parser por tipo de bloque, modelo tipado, tests). El back solo sirve el
fichero que genera.
**Alternativas descartadas:**
- Reutilizar `hs-core.js` con `vm`: es JS de navegador sin tipos y difícil de probar.
- Que Claude escriba `spec.json` a mano: es frágil, el JSON es muy grande.
- Que el back vigile `spec.md` y regenere: son dos ficheros que vigilar y una responsabilidad más
  para el servidor.
**Consecuencias:** Claude tiene que ejecutar `build` para que el front vea un cambio de `spec.md`.
`spec.json` se deduce solo de `spec.md` y de la `vista` previa, por lo que se puede comprobar con un
caso de prueba (`banco-cuentas`). Ver [Conversión](conversion.md) y [Comandos](cli.md).

## ADR-04 · `build` valida con el schema, no escribe si hay errores y es estricto

**Contexto:** el front recibe `spec.json` tal cual y no sabe leer uno roto. El conversor del
prototipo ignoraba los bloques de tipo desconocido, fallaba con un `TypeError` ante un bloque
`regla` suelto, no validaba ids ni referencias, y quitaba claves vacías que el schema exige.
**Decisión:** `build` valida el JSON con el schema y con la semántica (ids, referencias, valores) y,
si hay algún error, no escribe nada, los imprime con su línea y sale con 1; el `spec.json` anterior
se queda como estaba y el front nunca recibe uno roto. Además es estricto:
- Un bloque de tipo desconocido, un bloque `regla` suelto y un atributo de regla desconocido son
  errores con su línea.
- El schema se queda estricto y el conversor **emite siempre** las claves que exige, aunque estén
  vacías: `estados`, `supuestos`, `preguntas`, `actores` y `requisitos` (`[]`), `resumen` y
  `problema` (`''`).
**Alternativas descartadas:**
- Relajar el schema para admitir claves ausentes: el front recibiría formas distintas del mismo
  fichero y tendría que tratar cada caso.
- Conservar o ignorar los atributos de regla desconocidos: dejaría pasar lo que el front no sabe
  enseñar.
**Consecuencias:** Claude tiene que corregir `spec.md` hasta que `build` pase. Un atributo o un bloque
nuevo del formato obliga a cambiar el parser y el schema a la vez. Una `vista` previa con una forma
que el schema no admite también impide escribir, para no perder el trabajo de la persona. Ver
[Comandos](cli.md).
