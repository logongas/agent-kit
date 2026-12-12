---
description: Decisiones del back - el front detecta los cambios de spec.json por polling de una versión, el back es el único que escribe la vista (lo que hace la persona) en spec.json, spec.json lo genera un comando que ejecuta Claude con el parser portado a TypeScript, ese comando valida con el schema, no escribe si hay errores y es estricto con bloques y atributos desconocidos, la pantalla declara sus operaciones en el wireframe y los pasos solo usan las de la pantalla en la que ocurren, que calcula el back, igual que si un paso es una acción de la persona, y toda operación que se permite tiene un actor que existe, que también resuelve el back, el token lo genera siempre el servidor y solo se fija con --token en los tests, la configuración de arranque va por argumentos y no por entorno, con el panel opcional, y una restricción es de campo si solo necesita el valor del campo y no hay catálogo cerrado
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

## ADR-07 · El token lo genera siempre el servidor y solo se fija con `--token` en los tests

**Contexto:** `start` generaba el token, se lo pasaba al servidor, lo guardaba en
`.human-markdown.json` y lo usaba para saber que el servidor ya respondía. El token solo tiene
sentido dentro del servidor: es él quien lo reparte al front en el `<meta name="hm-token">` de su
`index.html`, y una web ajena no puede leerlo (necesitaría un `Origin` válido, y con DNS rebinding el
`Host` ajeno da 403). Nadie fuera de `start` y de los tests leía el del fichero de estado, así que
solo obligaba a que el token viajara por el entorno y por un fichero.
**Decisión:** el servidor genera su token al arrancar (32 bytes aleatorios en hexadecimal). Solo se
fija con `--token`, que existe para los tests: `start` lo reenvía tal cual si se le da, y si no, no
lo conoce. `start` no lo genera, no lo guarda (el estado es `{ pid, port, url }`) ni lo usa para
comprobar el arranque, que hace con `GET /`, público y sin cabeceras. Un token dado como argumento
queda visible en `ps` y en el historial del shell, por eso es solo para los tests. Un
`.human-markdown.json` con un campo `token`, de una versión anterior, se trata como ilegible.
**Alternativas descartadas:**
- Pasar el token por stdin o por un fichero temporal `0600`: más trabajo, y solo gana frente a quien
  pueda leer `/proc`, que ya sería el mismo usuario.
- Comprobar el arranque con `GET /` para sacar el token del `<meta>` y después con
  `GET /api/spec/version`: dos peticiones y una expresión regular sobre el HTML, solo para saber que
  `spec.json` se lee.
- Aceptar un estado viejo con `token` ignorando el campo: se prefiere tratarlo como ilegible.
**Consecuencias:** `GET /` prueba que el servidor escucha y sirve el front, no que lea `spec.json`.
Los tests de procesos reales sacan el token del `<meta>` de `GET /` con `leerTokenDe(url)`
(`test/helpers/token.ts`) o lo fijan con `start --token`. Un servidor arrancado con la versión
anterior no lo para `stop` (su estado es ilegible): hay que cerrarlo a mano una vez, y el siguiente
`start` borra ese estado y arranca otro. El token sigue exigiéndose en la API, frente a otros usuarios
de la misma máquina, y `Host` y `Origin` frente al DNS rebinding. Ver [API](../comun/api.md),
[Configuración de arranque](arquitectura.md) y [Comandos](cli.md).

## ADR-08 · La configuración de arranque va por argumentos, no por entorno, y el panel es opcional

**Contexto:** el servidor leía su configuración de variables de entorno `HM_*`, y el panel era
obligatorio (`start` comprobaba que tenía un agente). Eso obligaba a que `start` pasara por el
entorno lo que ya recibía como opciones, y a tener el panel aunque la persona solo quisiera revisar
una especificación sin un agente al que mandar peticiones.
**Decisión:** el servidor se lanza con
`node dist/main.js --spec <ruta> [--panel <id>] [--port N] [--front <carpeta>] [--token <t>]` y no lee
ninguna variable `HM_*`. Son los mismos nombres que tiene `start`, que los reenvía con las rutas
absolutas. Los argumentos se leen con `parseArgs` de `node:util` y se validan con los esquemas de
Zod de siempre; cada argumento erróneo da su mensaje (`--port: debe estar entre 1 y 65535`) y uno
desconocido es un error. El panel es opcional:
- Con `--panel`, el servidor comprueba al arrancar que hay un agente en herdr (cualquiera, no solo
  `claude`) y, si no, escribe el motivo en `stderr` y sale con 1 sin escuchar. `start` ya no
  comprueba el agente: lanza y espera, y si el servidor muere al arrancar cuenta las últimas líneas
  del log.
- Sin `--panel` el servidor no consulta herdr y arranca; `POST /api/Peticion` y `GET /api/Agente`
  responden 409 con «El servidor se arrancó sin --panel: no hay agente al que mandar peticiones». El
  front no cambia.

La configuración se carga una sola vez por proceso (`arranqueConfigDelProceso()`), así que el token
generado es el mismo para `main.ts` y para el módulo `ArranqueConfigModule`.
**Alternativas descartadas:**
- Mantener las `HM_*` como respaldo de los argumentos: dos formas de hacer lo mismo.
- Que `main.ts` pase la configuración ya cargada al módulo con un módulo dinámico: obliga a cambiar
  cómo importan `ArranqueConfigModule` todos los módulos; se carga una vez por proceso y los módulos
  no cambian.
- Que el front deshabilite el envío cuando no hay panel, o que `GET /api/Agente` dé 200 con el panel
  nulo: se prefiere el 409 en los dos endpoints y el front sin tocar, que enseña el mensaje del back.
**Consecuencias:** un servidor lanzado a mano necesita `--spec`; quien lo lanza normalmente es
`start`. Quien arranque el servidor sin panel no tendrá peticiones al agente, y se entera por el 409.
Los tests de procesos reales lanzan `node dist/main.js` con argumentos (`lanzarMain`). Ver
[Configuración de arranque](arquitectura.md), [Comandos](cli.md) y [API](../comun/api.md).

## ADR-09 · Una restricción es de campo si solo necesita el valor del campo; no hay catálogo cerrado

**Contexto:** hacía falta decidir dónde vive cada restricción y cómo la ve la persona. En la línea de
un campo se escribían modificadores libres (`obligatorio`, `único`, `> 0`) y una `RES` podía llevar un
`campo:` que `build` no comprobaba, así que una restricción de entidad (que algo no se repita) se
podía esconder bajo un campo y perderse. Se probó un catálogo cerrado de restricciones de campo (14
ids, duplicado a mano en back, front y schema) y se rechazó.
**Decisión:** una restricción es de campo si se comprueba con solo el valor del campo y el reloj
(`hoy`, `ahora`) y es corta, una pequeña expresión que da verdadero o falso; si necesita otros campos,
otros registros, el estado anterior, otra entidad o un algoritmo (la letra del DNI), es de entidad
aunque nombre un solo campo. En la duda, de entidad. Lo decide el agente al escribir la spec y la
persona lo revisa. Se marca con la propia `RES`: con `campo:` es de campo, sin él es de entidad. La
corta va en la línea del campo como texto libre (`requerido`, `> 0`) y llega a `spec.json` en
`condiciones`, una lista de textos que el back no interpreta. `obligatorio`, `único` y `autogenerado`
no son modificadores y `build` da error con la línea del campo y qué escribir en su lugar: `requerido`;
una `RES` de entidad (la unicidad); y un `calculado` con una `CC` de `calculo: número consecutivo`.
`calculado` es el único modificador con significado propio (booleano) y un campo así no admite
restricciones. `build` solo comprueba que el `campo:` de una `RES` es un atributo de su entidad que
existe, no es una relación y no es calculado; el de una `VAL` no se comprueba (dice en qué campo del
formulario sale el mensaje).
**Alternativas descartadas:**
- El catálogo cerrado: limita lo que se puede escribir y se duplica en tres sitios.
- Un algoritmo como restricción de campo: no se puede escribir como una expresión.
- Los atributos `afecta:` y `ambito:` en la `RES`: basta con `campo:` o no.
- `único` como excepción en la línea del campo, como lo era `obligatorio`: necesita otros registros.
- Mantener `obligatorio` y `autogenerado` como booleanos: `requerido` es una restricción más, y un
  autogenerado es un calculado cuyo cálculo es un número consecutivo.
- Avisos de `build` por palabras clave («otro», «solo uno», «no se cambia») y un canal de avisos: son
  frágiles, y `build` solo tiene errores.
**Consecuencias:** una restricción de entidad escondida bajo un campo se perdería, por eso en la duda
es de entidad. Las especificaciones con `obligatorio`, `único` o `autogenerado` en un campo, o con un
`campo:` en una `RES` que no es un atributo no calculado, dejan de pasar `build` hasta que se
corrijan. El schema rechaza `obligatorio`, `unico` y `autogenerado` en un campo. Las reglas de
escritura para el agente están en `formato.md` del skill `k-human-markdown`
(`/skills/global/k-human-markdown/references/formato.md`). Ver [Conversión](conversion.md) y
[Reglas](../dominio/reglas.md).
