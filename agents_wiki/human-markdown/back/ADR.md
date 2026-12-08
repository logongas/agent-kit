---
description: Decisiones del back - el front detecta los cambios de spec.json por polling de una versión, el back es el único que escribe la vista (lo que hace la persona) en spec.json, spec.json lo genera un comando que ejecuta Claude con el parser portado a TypeScript, ese comando valida con el schema, no escribe si hay errores y es estricto con bloques y atributos desconocidos, la pantalla declara sus operaciones en el wireframe y los pasos solo usan las de la pantalla en la que ocurren, que calcula el back, igual que si un paso es una acción de la persona, y toda operación que se permite tiene un actor que existe, que también resuelve el back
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
  entre los artefactos de la especificación.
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

## ADR-05 · La pantalla declara sus operaciones y los pasos solo usan las de su pantalla

**Contexto:** la ficha de pantalla enseñaba los pasos de los casos de uso que ocurren en ella, sueltos
y sin contexto, porque la pantalla no sabía qué operaciones se hacen en ella: la única unión era el
paso que dispara `[Entidad.Operación]`. Así faltaban las operaciones que ningún caso de uso lanza
desde la pantalla, no se sabía cuándo se lanza cada una, y en qué pantalla ocurre un paso solo lo
sabía el front. Además, si un paso es algo que hace la persona lo decidían el back y el árbol del
caso de uso del front, cada uno con su lista de verbos, y en un mismo paso podían contradecirse.
**Decisión:** el wireframe declara las operaciones de la pantalla, con `lanza=Entidad.Operación` en
un componente (el «cuándo» sale del tipo del componente) o con una línea
`accion: Entidad.Operación · cuándo`. La operación sigue siendo de la entidad, con sus VAL y RN: la
pantalla solo la referencia. La acción es de la pantalla entera, aunque esté en una pestaña, y un
componente lanza una operación como mucho. El back calcula en qué pantalla ocurre cada paso
(`conversion/pantalla-del-paso.ts`) y lo escribe en `spec.json` (`ocurreEn`); el front solo lo lee.
Lo mismo con si un paso es algo que hace la persona: lo decide solo el back, con
`esAccionDePersona` y la lista `pulsa, toca, selecciona, elige, escribe, rellena, marca, introduce,
pestaña` (solo esas palabras tal cual), y lo escribe en cada paso como `esAccion`. Con ella se
calcula también `ocurreEn`.
`build` da error si un paso de un caso de uso, una alternativa o un escenario dispara una operación
que no se permite (`no:`) o que no declara la pantalla en la que ocurre, o si una pantalla declara
una operación que no existe o no se permite.
**Alternativas descartadas:**
- Deducir las operaciones de la pantalla de los pasos de los casos de uso: faltan las que ningún
  caso de uso lanza y no dice cuándo se lanzan.
- Solo la línea `accion:`: el atributo en el componente dice qué lo lanza.
- `[Entidad.Operación]` dentro del componente: el parser corta el componente en el primer `]`.
  Tampoco `Entidad.Operación` suelto, que es otra notación sin ganar nada frente a un atributo.
- Escribir el «cuándo» dentro del componente: es más largo y se deduce del tipo. En `tabla`,
  `lista`, `tarjeta`, `pestanas` y `cola` el «cuándo» no nombra ningún texto, porque sus textos son
  columnas, líneas, pestañas o peticiones.
- Varias operaciones por componente, o acciones por pestaña: la acción es de la pantalla.
- Que cada paso diga su pantalla: cambia todos los casos de uso para algo que ya se deduce.
- Calcular la pantalla del paso en el back y en el front: la misma regla en dos sitios que tienen
  que cambiar juntos. Tampoco simplificarla al pasarla al back: cambiaría lo que ya enseñaba el
  front.
- Quedarse con la lista corta (`pulsa, toca, selecciona`), la que tenía el back: el árbol del caso
  de uso, que usaba la larga, dejaría de dibujar como acciones los pasos de escribir, elegir o
  cambiar de pestaña. Tampoco añadir gerundios u otras formas («pulsando»): cambia el dibujo y
  obliga a decidir cada forma.
- Que el front deduzca del texto si un paso es una acción cuando `spec.json` no trae `esAccion`: es
  la regla en dos sitios; un `spec.json` antiguo se regenera.
- `esAccion` siempre presente (`true` o `false`) o un `tipo: accion | sistema`: rompe la costumbre
  de quitar las claves vacías y hace crecer el JSON, y solo habría dos valores.
- Que un paso con una operación con `no:` dé el error de que su pantalla no la declara: confunde,
  porque la pantalla no puede declararla. Por eso da su propio error y no el otro.
- Avisar de las operaciones declaradas que ningún paso usa: una pantalla puede ofrecer acciones que
  ningún caso de uso recorre, y `build` no tiene avisos.
**Consecuencias:** las especificaciones que ya existían dejan de pasar `build` hasta que sus
pantallas declaren las operaciones de sus pasos. La regla de en qué pantalla ocurre un paso y la de
si es una acción de la persona están solo en `conversion/pantalla-del-paso.ts`. Con la lista larga,
los pasos de las especificaciones que ya existían que tienen `-> P-nn` y uno de los verbos que no
estaban en la corta (sin `pulsa`, `toca` ni `selecciona`) cambian de pantalla y pueden dejar de
pasar `build`. Un `spec.json` generado antes de `esAccion` dibuja en el árbol del caso de uso todos
los pasos como lo que se ve hasta que se regenera. Como `ocurreEn` y `esAccion` los calcula el back,
la huella de revisión de un caso de uso o un escenario no los cuenta: regenerar `spec.json` no da
por cambiado lo ya revisado. La operación de `lanza=` no puede llevar espacios (llega
hasta el primer espacio, porque detrás van otros atributos); si los lleva, se declara con `accion:`.
La ficha de pantalla enlaza cada operación una vez, y sus «cuándo» solo van en el contexto de las
peticiones (ADR-17 de [front/ADR.md](../front/ADR.md)). Ver [Conversión](conversion.md).

## ADR-06 · Toda operación que se permite tiene un actor que existe, y build resuelve los actores

**Contexto:** el actor de una operación era texto libre («el sistema, nunca el cliente»), así que el
front no podía llevar de una operación a su actor. El de un caso de uso sí se comprobaba, pero con
una regla (vale la primera palabra: «Cliente» por «Cliente particular» y «Cliente empresa») que el
front no aplicaba: comparaba el nombre exacto, y la ficha de un actor no veía sus operaciones.
**Decisión:** `build` da error si una operación que se permite (sin `no:` con su motivo) no tiene
`actor` o si alguno de sus actores no existe, con la misma regla que los casos de uso (el nombre,
sus primeras palabras o varios separados por comas; en el de una operación, además, una coma de más
no cuenta). Lo que hace la propia aplicación lo hace un actor declarado como cualquier otro (por
ejemplo, `System`); no tiene ningún trato especial. `build` escribe en cada operación que se permite
y en cada caso de uso `actores`, la lista de actores declarados a los que corresponde su `actor`,
con `conversion/actores.ts`, que es también lo que usa la comprobación. El front solo lee `actores`.
**Alternativas descartadas:**
- Actor de una operación como texto libre, o un chip sin enlace cuando no existe: el actor siempre
  existe.
- Que el front repita la regla: habría dos copias que pueden separarse.
- Que la primera palabra solo valga si encaja con un único actor: obligaría a reescribir las
  especificaciones que ya existen.
- Un trato especial para el actor de lo automático (un nombre fijo, un icono propio o una excepción
  en `build`): es un actor más, y su nombre lo elige quien escribe la especificación.
**Consecuencias:** las especificaciones con una operación permitida sin actor o con un actor que no
existe dejan de pasar `build` hasta que se declare ese actor. `actores` lo calcula el back, así que
la huella de revisado del front no lo cuenta. Ver [Conversión](conversion.md).
