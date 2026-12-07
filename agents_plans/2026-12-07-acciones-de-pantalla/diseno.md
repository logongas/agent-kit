---
description: Las pantallas de human-markdown declaran en su wireframe las operaciones de entidad que se hacen en ellas (con lanza= en un componente o con una línea accion:), el back calcula en qué pantalla ocurre cada paso (ocurreEn en spec.json), build comprueba que los pasos solo usan las operaciones de su pantalla, y la ficha de pantalla las enseña a la derecha con su «cuándo».
---

# Acciones de pantalla en human-markdown

Cambiar el modelo de la especificación de human-markdown para que **cada pantalla diga qué operaciones de
entidad se pueden hacer en ella y cuándo se lanzan**, y que la ficha de pantalla enseñe exactamente eso.

## Intención

Al revisar una pantalla (por ejemplo `P-02 Registrarse` de proyecto-daw) en la app, la parte derecha («Qué
puedes hacer aquí») enseñaba **pasos sueltos de casos de uso** («Elige particular o empresa y escribe…»,
«Pulsa «Registrarse»»), sin el contexto de su caso de uso. Eso desconcierta: lo que la persona espera ver son
**las acciones que se hacen en la pantalla**, con sus validaciones y reglas de negocio.

El problema de fondo es del modelo: **la pantalla no sabe qué operaciones se hacen en ella**. La única unión
entre una pantalla y una operación pasa por los pasos de los casos de uso (un paso ocurre en una pantalla y
dispara `[Entidad.Operación]`). En directo se hizo un apaño en el front (deducir las operaciones de esos
pasos), pero:

- faltan las operaciones que ningún caso de uso lanza desde la pantalla, aunque el boceto tenga el botón;
- depende de que los `-> P-nn` de los pasos estén bien;
- no dice **cuándo** se lanza cada operación (al cargar, al pulsar un botón, al pulsar una fila…).

Además, en qué pantalla ocurre un paso hoy solo lo sabe el front (`pantallaDelPaso`). Para comprobarlo en
`build` lo tiene que saber el back, y para no tener la misma regla en dos sitios, el back la calcula y la
escribe en `spec.json`, y el front solo la lee.

El modelo que se quiere:

```
Entidad ── Operación (Cliente · Crear) ── VAL antes, RN después     ← no cambia
                ▲
                │ la pantalla la referencia, con su «cuándo»
Pantalla P-nn ──┘
                ▲
                │ el paso ocurre en la pantalla (ocurreEn, lo calcula el back)
                │ y solo usa una de SUS operaciones
Caso de uso ── paso
```

Al acabar: el wireframe declara las operaciones de la pantalla, `build` comprueba que los casos de uso las
respetan, cada paso lleva en `spec.json` la pantalla en la que ocurre, y la derecha de la ficha de pantalla
enseña las operaciones declaradas, cada una con su «cuándo».

## Contexto

Rutas relativas a `human-markdown/` salvo que se diga otra cosa. `B` = `back/src/conversion`,
`F` = `front/src/app`.

**Estado de partida**

- Los cambios hechos en directo el 2026-12-07 ya están commiteados (`bfa2f63`, `feat(#93)`): la ficha de
  pantalla (`F/features/pantalla/componentes/ficha-pantalla/ficha-pantalla.{html,ts}`) tiene a la izquierda
  «Casos de uso» (chips `mlt-ref` de `casosDePantalla`) y a la derecha `mlt-operacion` (`OperacionFicha`,
  `F/features/entidad/componentes/operacion/`, inputs `operacion`, `conEntidad`, `sinId`) sobre
  `operacionesEnPantalla(pid)` (`F/core/spec/modelo.ts` l.455-461), que deduce de `accionesEnPantalla`
  (l.441-453). `pantalla-pagina.html` ya habla de «las operaciones que se lanzan desde ella».
- `ficha-pantalla.spec.ts` (l.190-210) **ya falla**: espera `mlt-accion-pantalla` y la nota «Ningún caso de
  uso pasa por esta pantalla.», que ya no están en el html (la nota actual es «Ningún caso de uso lanza una
  operación desde esta pantalla.»). Ese commit no lo actualizó.
- `F/features/pantalla/componentes/accion-pantalla/` (`mlt-accion-pantalla`) no lo usa ninguna plantilla;
  `alternativa/` (`mlt-alternativa`, con `alternativa-partes.ts`) solo lo usa `accion-pantalla`. Los dos
  están huérfanos.

**Back: parser del wireframe** (`B/parser/bloques/wireframe.ts`)

- `parseWireframe` (l.127-197): cadena `if/else if` por prefijo de línea (`pestana:`, `dialogo:`, `sistema:`,
  `datos:`, `ui:`, `fila:`); el `else` da «Línea «…» no reconocida en el wireframe: debe empezar por …»
  (l.185-189). `WireframeIntermedio` l.46-67, literal `scr` l.143-153. Importa de `../helpers.js` solo
  `ErrorConversion, list, ruleNode, ReglaIntermedia`.
- Componentes: `RE_COMPONENTE = /\[([^\]]+)\]/g` (l.71) busca cada `[...]` de una columna (`fila`, l.94-107,
  columnas partidas por `/\s\|\s/`). `componente(inner, linea, fila)` (l.74-92) saca solo `tipo`
  (`/^\s*(\w+)/`), `textos` (todos los `"…"`, en orden), `alto` (`alto=(\d+)`) y `destino`
  (`->\s*(P-\d{2})`). **Cualquier otro token se ignora sin error**, y un `]` interior corta el componente:
  por eso no se usan corchetes anidados (ver Descartado).
- `textos` es una lista: en `tabla` son las columnas, en `pestanas` las pestañas, en `cola` las peticiones,
  en `tarjeta` y `dato` varias líneas (`[dato "Saldo" "1.200,00 €"]`).
- `dialogo: Título` es un campo de la pantalla (es un diálogo, no una pantalla) y `sistema: Actor` la hace
  cola de peticiones de un actor externo; los dos van siempre a la pantalla, no a la pestaña. Existen
  además los **tipos de componente** `dialogo` y `pestanas`, independientes de esas líneas.
- Los tipos de componente válidos (19) se comprueban en la semántica (`TIPOS_COMPONENTE`,
  `B/spec-semantica.service.ts` l.52-72, uso l.629-634), y están también en `B/spec.model.ts`
  (`TipoComponente`) y en el enum de `$defs.componente` del schema (l.417).

**Back: pasos, operaciones y semántica**

- `parseStep` (`B/parser/helpers.ts` l.344-374): el número (l.345), el `-> P-nn` (l.350/355), las reglas
  (l.358-363) y la operación con la regex `/\s*\[([A-ZÁÉÍÓÚÑ]\w*)\.([A-ZÁÉÍÓÚÑ][\wáéíóúñ ]*)\]/` (l.366).
  `PasoLeido` (l.319-331: `n`, `text`, `screen`, `rules`, `accion`), `PasoIntermedio` añade `linea`.
- Casos de uso (`B/parser/bloques/caso-uso.ts`): `pantallas` sale de su línea `pantallas:` (l.92);
  alternativas son `PasoIntermedio` completos, y sale del paso con su mismo número (`2b` del `2`).
  `letraPrincipal` (`helpers.ts` l.296-309) pone `a` al paso que tiene alternativas (`2` → `2a`); el armado
  la quita (`B/markdown-to-spec.service.ts` l.175-176, función `paso`, usada para pasos, alternativas
  l.290-291 y pasos de escenario l.298).
- Escenarios (`B/parser/bloques/escenario.ts`): `caso` obligatorio, `pasos` con `parseStep` (sin
  `letraPrincipal`) y `espera` (sin operación). En el JSON van dentro de su caso de uso.
- Operaciones: solo existen las que tienen bloque `accion`. Una básica no escrita **no** está en el modelo
  (la da como inexistente la comprobación de que exista). `no:` se guarda en `AccionIntermedia.no`
  (`B/parser/bloques/accion.ts` l.197) y sale como `noSePermite` en el JSON. El conjunto `acciones` de la
  semántica (l.161) incluye las de `no:`.
- `validarPaso` (`B/spec-semantica.service.ts` l.219-236) comprueba que existan la entidad y el bloque
  `accion`, pero **no** que la operación se permita: hoy un paso con `[Cuenta.Borrar]` pasa aunque
  `Cuenta · Borrar` tenga `no:`. Se llama para pasos y alternativas (l.541-548) y pasos de escenario
  (l.565-566). Wireframes l.614-643.
- Armado: pantallas en `B/markdown-to-spec.service.ts` l.302-330 (wireframe + breadboard; `datos` l.318);
  `limpiar` quita las listas vacías.
- `spec.json` se escribe a mano en **tres sitios**, que cambian juntos: `back/schema/spec.schema.json`
  (`$defs.pantalla` l.368-395, `$defs.paso` ~l.300-315, con `additionalProperties: false`, ADR-04 del back),
  `B/spec.model.ts` (`SpecPantalla` l.232-244, `SpecPaso`) y `F/api/spec/spec.model.ts` (`SpecPantalla`
  l.152, `SpecPaso` l.101).
- `build` no tiene avisos: o hay errores (stderr `spec.md:<línea>: <mensaje>`, sale con 1, no escribe) o no.
  Este plan **no** añade avisos.

**En qué pantalla ocurre un paso** (regla que hoy está solo en el front y que pasa al back)

`pantallaDelPaso(c, i)` (`F/core/spec/modelo.ts` l.426-432):

```ts
const ACCION_PANTALLA = /\b(pulsa|toca|selecciona)\b/i;   // l.216
pantallaDelPaso(c: CasoUso, i: number): string {
  let s = c.pantallas[0];
  i = Math.max(0, i);
  for (let k = 0; k < Math.min(i, c.pasos.length); k++) if (c.pasos[k].screen) s = c.pasos[k].screen!;
  const p = c.pasos[i];
  return p?.screen && !ACCION_PANTALLA.test(p.text) ? p.screen : s;
}
pantallaDeAlternativa = (c, a) => this.pantallaDelPaso(c, Math.max(0, parseInt(a.n, 10) - 1 || 0));  // l.434
```

Consumidores en el front: `F/features/caso-uso/componentes/caso-arbol/arbol.ts` (l.53, 58, 71) y
`accionesEnPantalla`. `pantallaDeAlternativa` solo la usa su test.

**Tests y fixture**

- `skills/global/human-markdown/references/ejemplo-spec.md` es un **enlace simbólico** a
  `back/test/fixtures/banco-cuentas/spec.md`: son el mismo fichero. Junto a él están el `spec.json` de
  referencia (prueba de oro) y `prototipo-bloques.json` (modelo intermedio del prototipo;
  `B/parser/bloques/wireframe.spec.ts` l.54 compara las pantallas con él usando `sinLineas`).
- Usan el fixture: los `*.spec.ts` de `B/parser/bloques/` (incluido `fixture-completo.spec.ts`),
  `B/parser/{helpers,parse-spec}.spec.ts`, `B/markdown-to-spec.service.spec.ts`,
  `B/spec-semantica.service.spec.ts`, `B/spec-validator.service.spec.ts`, `back/src/cli.spec.ts`,
  `back/test/*.e2e-spec.ts`. El front **no** usa el fixture: sus tests montan un `SpecJson` en línea.
- Front: `F/core/spec/modelo.spec.ts` (`pantallaDelPaso`/`pantallaDeAlternativa` l.229-292,
  `accionesEnPantalla` l.294-305, `datosDePantalla` l.307-310), `ficha-pantalla.spec.ts`, el spec de
  `caso-arbol`, `accion-pantalla.spec.ts`, `alternativa.spec.ts`, `alternativa-partes.spec.ts`.
- Comandos: `cd human-markdown/back && npm run build && npm test && npm run test:e2e`;
  `cd human-markdown/front && npx ng build && npx ng test --watch=false`.

**Arquitectura que se respeta** (`agents_wiki/human-markdown/`)

- `back/conversion.md`: `conversion/` es puro; un parser por bloque que solo depende de `helpers.ts`; la
  semántica trabaja sobre el modelo intermedio para dar la línea; cada pieza tiene su `*.spec.ts` al lado.
- `front/arquitectura.md` y `front/sistema-diseno/`: la lógica en `core/spec/modelo.ts`, los componentes solo
  pintan; estilos con tokens, BEM `c-*`, flex y grid solo en `l-*`.
- **Desajuste visto en la wiki** (no se corrige en este plan): la tabla «Quién usa a quién» de
  `front/arquitectura.md` no deja a `features/` importar de `core/`, pero todas las fichas lo hacen (por
  ejemplo `ficha-pantalla.ts` importa `core/spec/modelo` y `core/spec/spec.service`).

## Diseño

### Sintaxis en el wireframe

````markdown
```wireframe
P-06 Detalle de la cuenta
datos: Cuenta, Movimiento
fila: [titulo "Detalle de la cuenta"]
fila: [campo "Desde"] | [campo "Hasta"] | [boton "Buscar" lanza=Movimiento.Leer]
fila: [tabla "Fecha" "Concepto" "Importe" lanza=Retencion.Leer -> P-07]
fila: [boton "Cerrar la cuenta" -> P-10]
accion: Cuenta.Leer · al cargar
ui: RUI-03 · …
```
````

- **En un componente**: el atributo `lanza=Entidad.Operación`, en cualquier posición después del tipo (como
  `alto=N` y `-> P-nn`). **Uno como mucho** por componente. Vale en **cualquier** tipo de componente.
- **Con una línea** `accion: Entidad.Operación · cuándo`, para lo que no es un componente (al cargar…). El
  «cuándo» es texto libre y **obligatorio**. Puede haber varias líneas `accion:`.
- La acción es **de la pantalla entera**, aunque esté escrita después de un `pestana:`.
- Vale igual en los wireframes con `dialogo:` (un diálogo) y con `sistema:` (la cola de un actor externo).
- El patrón `Entidad.Operación` (los dos nombres de la regex de `parseStep`) se saca a `helpers.ts` y lo usan
  `parseStep`, `lanza=` y `accion:`, para que las tres formas acepten los mismos nombres.

### El «cuándo» de un componente

Lo calcula el back a partir del tipo del componente. `X` es el **primer texto** del componente, solo en los
tipos que lo nombran; si no tiene texto, se dice sin «X» («al pulsar», «al cambiar»…). Los tipos cuyos
textos son columnas, pestañas, líneas o peticiones **nunca** nombran un texto.

| Tipo de componente | «cuándo» |
|---|---|
| `boton`, `enlace`, `menu`, `titulo`, `texto`, `nota`, `dato`, `imagen` | al pulsar «X» |
| `tabla`, `lista`, `tarjeta` | al pulsar un elemento |
| `campo`, `area`, `editor`, `selector`, `check` | al cambiar «X» |
| `pestanas` | al cambiar de pestaña |
| `dialogo` | al abrir «X» |
| `cola` | al llegar una petición |

### `spec.json`

- Cada pantalla lleva `acciones: [{ entidad, nombre, cuando }]`, en el orden en que aparecen en el wireframe
  (de arriba abajo y de izquierda a derecha, componentes y líneas `accion:` mezclados). Si no hay, la clave
  se quita como las demás listas vacías. Se declara en `$defs.pantalla` del schema.
- Cada paso de un caso de uso, de una alternativa y de un escenario lleva `ocurreEn: "P-nn"`, la pantalla
  en la que ocurre, calculada por el back. Si no se puede calcular (el caso de uso no tiene pantallas), la
  clave no sale. Se declara en `$defs.paso` del schema. No confundir con `pantalla`, que es a la que lleva
  el paso (`-> P-nn`).

### En qué pantalla ocurre un paso (back)

Un fichero puro nuevo, `B/pantalla-del-paso.ts`, con su `pantalla-del-paso.spec.ts`, con la regla de
`pantallaDelPaso` del front **tal cual** (incluida la regex `pulsa|toca|selecciona`), sobre el modelo
intermedio:

- Pasos de un caso de uso: la regla, empezando por `pantallas[0]` del caso de uso.
- Alternativas: la pantalla del paso del que salen (`2b` → la del paso `2`, buscado por su número, sin
  contar el sufijo `a` que pone `letraPrincipal`).
- Pasos de un escenario: la misma regla sobre sus pasos, empezando por `pantallas[0]` de su caso de uso
  (`caso:`).
- Sin pantallas en el caso de uso: no hay pantalla (`null`).

Lo usan la semántica (comprobación 6) y el armado del JSON (`ocurreEn`). El front deja de calcularlo.

### Comprobaciones de `build` (errores, con su línea)

En el parser (`wireframe.ts`):

1. Un componente con más de un `lanza=`: error.
2. `lanza=` o `accion:` que no sea `Entidad.Operación`: error.
3. Una línea `accion:` sin ` · cuándo` (o con el cuándo vacío): error.

En la semántica (`spec-semantica.service.ts`):

4. `lanza=E.Op` o `accion: E.Op …`: la entidad y la operación existen (mismos mensajes que `validarPaso`).
   Una básica no escrita no existe, así que da este error.
5. La operación declarada en una pantalla tiene `no:`: «la pantalla P-nn declara E.Op, pero esa operación no
   se permite».
6. **Paso que dispara una operación con `no:`** (en `validarPaso`, para pasos, alternativas y escenarios):
   «el paso n de CU-xx dispara [E.Op], pero esa operación no se permite». Si da este error, no se hace la 7
   para ese paso.
7. **Paso que usa una operación que su pantalla no declara**: un paso de caso de uso, de una alternativa o
   de un escenario que dispara `[E.Op]` y ocurre (según `pantalla-del-paso.ts`) en una pantalla que no
   declara `E.Op` da error en la línea del paso: «el paso n de CU-xx dispara [E.Op] en P-nn, pero P-nn no
   la declara (añade lanza=E.Op a un componente o una línea «accion: E.Op · cuándo» en su wireframe)».
   Si la pantalla del paso no tiene wireframe (solo breadboard) o no se puede calcular, no se comprueba.

No hay avisos: si una pantalla declara una operación que ningún paso usa, no pasa nada.

### Front

- `SpecPantalla` y `SpecPaso` (`F/api/spec/spec.model.ts`) ganan `acciones` y `ocurreEn`.
- `Pantalla` (`F/core/spec/modelo.ts`) gana `acciones: { entidad, nombre, cuando }[]`; `Paso`, `ocurreEn:
  string | null`.
- `caso-arbol` (`arbol.ts`) usa `paso.ocurreEn` en vez de `pantallaDelPaso`. Se borran de `modelo.ts`
  `ACCION_PANTALLA`, `pantallaDelPaso`, `pantallaDeAlternativa`, `accionesEnPantalla` y
  `operacionesEnPantalla`, con sus tests.
- Nueva `operacionesDePantalla(pid)`: las operaciones declaradas, en orden, **una por operación** con la lista
  de sus «cuándo»: `{ operacion: Operacion, cuando: string[] }[]`.
- La derecha de la ficha de pantalla enseña cada una con sus «cuándo» encima (unidos con ` · `) y debajo
  `mlt-operacion` (`[conEntidad]="true" [sinId]="true"`). Sin acciones, una nota: «Esta pantalla no declara
  ninguna acción.».
- `datosDePantalla`: si no hay `datos:`, las entidades de las operaciones declaradas y las de sus reglas.
- El boceto no cambia.
- Se borran `accion-pantalla/` y `alternativa/` (con `alternativa-partes.ts` y sus tests).

## Tareas

- [✅] **Back: parser.** En `B/parser/helpers.ts`, sacar el patrón `Entidad.Operación` de `parseStep` a una
  constante o función exportada y usarla en `parseStep` (sin cambiar su comportamiento). En
  `B/parser/bloques/wireframe.ts`: en `componente` (l.74-92), leer `lanza=Entidad.Operación` (error si hay
  más de uno o si no casa con el patrón); reconocer la línea `accion: Entidad.Operación · cuándo` (error si
  está mal formada o sin cuándo). Guardar en `WireframeIntermedio` una lista `acciones` ordenada con
  `{ entidad, nombre, cuando, linea }`, calculando el «cuándo» de los componentes con la tabla del Diseño.
  Ampliar el mensaje del `else` con `accion:` y el comentario de cabecera. Tests nuevos en
  `wireframe.spec.ts` (las dos formas, la tabla del cuándo con y sin texto y los tipos que nunca nombran
  texto, `lanza=` en cualquier posición, en una pestaña, los errores) y que los existentes sigan pasando (si
  `prototipo-bloques.json` deja de cuadrar por la clave nueva, ajustar la comparación, no el prototipo).
  Hecho: `npm test` del back pasa.
- [✅] **Back: pantalla del paso.** Crear `B/pantalla-del-paso.ts` (puro) con la regla del Diseño para pasos,
  alternativas y pasos de escenario, sobre el modelo intermedio, y su `pantalla-del-paso.spec.ts` con los
  casos de `modelo.spec.ts` l.229-292 del front portados, el sufijo `a`, las alternativas, los escenarios y
  el caso sin pantallas. Hecho: los tests nuevos pasan.
- [✅] **Back: spec.json y schema.** `acciones` en `SpecPantalla` y `ocurreEn` en `SpecPaso`
  (`B/spec.model.ts`); en el armado (`B/markdown-to-spec.service.ts`: pantallas l.302-330 sin `linea`, y la
  función `paso` l.175-176 con `ocurreEn` calculado con `pantalla-del-paso.ts` para pasos, alternativas y
  escenarios); en `back/schema/spec.schema.json`, `acciones` en `$defs.pantalla` (`{ entidad, nombre,
  cuando }`, todos `string`, requeridos, `additionalProperties: false`) y `ocurreEn` (`P-nn`) en `$defs.paso`.
  Tests en `markdown-to-spec.service.spec.ts`. Hecho: los tests nuevos pasan (la prueba de oro puede fallar
  hasta la tarea del fixture).
- [✅] **Back: comprobaciones.** En `B/spec-semantica.service.ts`: las comprobaciones 4, 5, 6 y 7 del Diseño
  (las 1, 2 y 3 las da el parser), la 6 dentro de `validarPaso` y la 7 con `pantalla-del-paso.ts`. Tests en
  `spec-semantica.service.spec.ts` para cada error y para los casos que no se comprueban (pantalla sin
  wireframe, caso de uso sin pantallas). Los tests que usan el fixture pueden fallar hasta la tarea
  siguiente. Hecho: los tests nuevos pasan.
- [✅] **Fixture y ejemplo.** En `back/test/fixtures/banco-cuentas/spec.md` (es también
  `skills/global/human-markdown/references/ejemplo-spec.md`): declarar en los wireframes todas las
  operaciones que disparan los pasos de sus casos de uso, alternativas y escenarios, usando las dos formas
  (`lanza=` y línea `accion:` con al menos un «al cargar»), y quitar o corregir los pasos que disparen una
  operación con `no:`, hasta que `build` pase. Regenerar el `spec.json` de referencia del fixture con el
  build del back y revisar el diff (solo deben cambiar `acciones` y `ocurreEn`). Hecho:
  `npm run build && npm test && npm run test:e2e` del back pasan.
- [✅] **Formato y skill.** En `skills/global/human-markdown/references/formato.md`: en `wireframe`, las dos
  formas (`lanza=` en la lista de atributos del componente, junto a `alto` y `->`, y la línea `accion:` en
  la lista de claves), la tabla del «cuándo», que la acción es de toda la pantalla (también en diálogos y
  colas) y que la operación tiene que existir y no llevar `no:`; en `caso-uso` (l.~282-287), que el paso
  solo puede disparar operaciones permitidas que declara la pantalla en la que ocurre, y **cómo se sabe en
  qué pantalla ocurre** (la regla, con `pulsa|toca|selecciona`, y las alternativas); lo mismo en
  `escenario`. En `skills/global/human-markdown/SKILL.md`, si dice algo del wireframe o de los errores que
  cambie, ajustarlo. Hecho: lo escrito casa con el fixture y con los mensajes de error reales.
- [✅] **Front: modelo, árbol y ficha.** `acciones` y `ocurreEn` en `F/api/spec/spec.model.ts` y en `Pantalla`
  y `Paso` de `F/core/spec/modelo.ts`; `caso-arbol` con `ocurreEn`; `operacionesDePantalla(pid)`;
  `datosDePantalla` sobre las acciones declaradas; la derecha de `ficha-pantalla` como dice el Diseño (con
  sus estilos siguiendo las reglas del front: tokens, BEM `c-*`, flex y grid solo en `l-*`). Borrar
  `ACCION_PANTALLA`, `pantallaDelPaso`, `pantallaDeAlternativa`, `accionesEnPantalla`,
  `operacionesEnPantalla`, `accion-pantalla/` y `alternativa/`, con sus tests. Actualizar `modelo.spec.ts`,
  el spec de `caso-arbol` y `ficha-pantalla.spec.ts` (que ya falla). Hecho: `npx ng build` y
  `npx ng test --watch=false` pasan, y con `playwright-cli` sobre el fixture servido
  (`HUMAN_MARKDOWN_APP=<kit>/human-markdown human-markdown start …` o el back del kit) la ficha de una
  pantalla enseña sus acciones con su «cuándo» y el árbol de un caso de uso sigue igual que antes.
- [✅] **Wiki.** Lo que dice la sección Documentación.

## Decisiones

- **La pantalla declara sus operaciones; la operación sigue siendo de la entidad.** La pantalla solo la
  referencia, con su «cuándo». Candidata a ADR → `agents_wiki/human-markdown/back/ADR.md` (ADR-05).
- **Dos formas**: `lanza=Entidad.Operación` en el componente (dice qué componente la lanza) y la línea
  `accion: E.Op · cuándo` para lo que no es un componente.
- **En el componente es un atributo `lanza=`**, como `alto=N`, no `[E.Op]` anidado: el parser corta el
  componente en el primer `]`. El patrón `Entidad.Operación` es el mismo que el de los pasos, compartido en
  `helpers.ts`.
- **El «cuándo» es obligatorio**: en la línea se escribe; en el componente se deduce del tipo con la tabla
  del Diseño, y lo calcula **el back** (el front solo lo pinta).
- **`tabla`, `lista`, `tarjeta`, `cola` y `pestanas` no nombran ningún texto** en su «cuándo»: sus textos son
  columnas, líneas, peticiones o pestañas.
- **Cualquier componente** puede lanzar una operación, pero **solo una** por componente.
- **La acción es de la pantalla entera**, aunque esté en una pestaña, y vale igual en diálogos y colas.
- **El back calcula en qué pantalla ocurre cada paso** (`B/pantalla-del-paso.ts`, puro, con la regla actual
  del front copiada tal cual) y la escribe en `spec.json` como `ocurreEn` en los pasos de casos de uso,
  alternativas y escenarios. El front solo la lee y borra su copia: la regla está en un solo sitio.
  Candidata a ADR (dentro del ADR-05).
- **Un paso solo puede usar las operaciones de la pantalla en la que ocurre** (error de `build`). Vale también
  para alternativas y escenarios.
- **Una operación con `no:` no se puede declarar** en una pantalla ni disparar en un paso, y cada caso tiene
  su propio error. Las básicas no escritas ya dan el error de que no existen.
- **Operaciones declaradas que ningún paso usa: nada** (ni aviso ni error).
- **Repetidas**: una sola caja por operación con todos sus «cuándo».
- **El boceto no se marca.**
- **«Datos» sin `datos:`** sale de las acciones declaradas.
- **Se borran** `accion-pantalla`, `alternativa` y lo que se quede sin uso.

## Documentación

Páginas de `agents_wiki/human-markdown/`:

- `back/conversion.md`: en «Semántica», la comprobación de las operaciones de pantalla y de las
  operaciones con `no:` en los pasos; `pantalla-del-paso.ts` y cómo se deduce la pantalla de un paso; en el
  armado, `acciones` de la pantalla y `ocurreEn` de los pasos.
- `back/glosario.md`: si define el modelo intermedio del wireframe, la lista `acciones`.
- `back/cli.md`: nada (no hay avisos), salvo que cite los mensajes de error del wireframe.
- `comun/api.md`: si describe la forma de `spec.json`, `acciones` y `ocurreEn`.
- `dominio/especificacion.md`: l.~19 y l.34-38 (la pantalla declara sus acciones; el paso usa una de su
  pantalla) y l.70, vista Pantallas: «Al abrir una pantalla se ve su boceto, los datos, los casos de uso en
  los que está y, sobre todo, qué se puede hacer en ella: las operaciones que declara, cada una con cuándo se
  lanza, sus validaciones y sus reglas de negocio».
- `dominio/glosario.md`: «Pantalla» y «Wireframe» (l.24, l.39); término nuevo «Acción de pantalla».
- `back/ADR.md`: ADR nuevo, y la `description` de la página:

  > ## ADR-05 · La pantalla declara sus operaciones y los pasos solo usan las de su pantalla
  >
  > **Contexto:** la ficha de pantalla enseñaba los pasos de los casos de uso que ocurren en ella, sueltos y
  > sin contexto, porque la pantalla no sabía qué operaciones se hacen en ella: la única unión era el paso
  > que dispara `[Entidad.Operación]`. Y en qué pantalla ocurre un paso solo lo sabía el front.
  > **Decisión:** el wireframe declara las operaciones de la pantalla, con `lanza=Entidad.Operación` en un
  > componente (el «cuándo» sale del tipo del componente) o con `accion: Entidad.Operación · cuándo`. La
  > operación sigue siendo de la entidad, con sus VAL y RN. El back calcula en qué pantalla ocurre cada paso
  > y lo escribe en `spec.json` (`ocurreEn`); el front solo lo lee. `build` da error si un paso de un caso
  > de uso, una alternativa o un escenario dispara una operación que no declara la pantalla en la que ocurre
  > o que no se permite, o si una pantalla declara una operación que no existe o no se permite.
  > **Alternativas descartadas:**
  > - Deducir las operaciones de los pasos: faltan las que ningún caso de uso lanza y no dice cuándo se
  >   lanzan.
  > - Que cada paso diga su pantalla: cambia todos los casos de uso para algo que ya se deduce.
  > - Calcular la pantalla del paso en el back y en el front: la misma regla en dos sitios que tienen que
  >   cambiar juntos.
  > - `[Entidad.Operación]` dentro del componente: el parser corta el componente en el primer `]`.
  > - Avisar de las operaciones declaradas que ningún paso usa: una pantalla puede ofrecer acciones que
  >   ningún caso de uso recorre.
  > **Consecuencias:** las especificaciones que ya existen dejan de pasar `build` hasta que sus pantallas
  > declaren las operaciones de sus pasos. La regla de en qué pantalla ocurre un paso está solo en
  > `conversion/pantalla-del-paso.ts`.

## Dudas pendientes

Ninguna.

## Descartado

- **Deducir las operaciones de los pasos de los casos de uso** (el apaño hecho en directo): faltan las que
  ningún caso de uso lanza desde la pantalla y no dice cuándo se lanzan.
- **Solo la línea `accion:`**: la persona prefirió poder ponerla en el componente, que dice qué lo lanza.
- **`[Entidad.Operación]` anidado en el componente**: `RE_COMPONENTE` corta en el primer `]` y obligaría a
  reescribir cómo se separan los componentes.
- **`Entidad.Operación` suelto, sin corchetes ni atributo, en el componente**: notación distinta sin ganar nada
  frente a un atributo.
- **Llamar al atributo `op=` o `accion=`**: se prefirió `lanza=`, que se lee como una frase.
- **Escribir el «cuándo» dentro del componente**: más largo; se deduce del tipo.
- **Usar el primer texto en tablas, listas, tarjetas, colas y pestañas**: sus textos son columnas, líneas,
  peticiones o pestañas («al pulsar un elemento de «Fecha»»).
- **Que el paso diga explícitamente su pantalla**: cambia todos los casos de uso; se deduce.
- **Copiar la regla de en qué pantalla ocurre un paso al back y dejarla también en el front**: dos copias que
  tienen que cambiar juntas.
- **Poner `pantalla-del-paso` en `helpers.ts` o dentro de `spec-semantica.service.ts`**: no es una pieza del
  parseo, y la usan también el armado.
- **Simplificar la regla de en qué pantalla ocurre un paso**: cambiaría lo que ya enseña el front.
- **Dejar que un paso con una operación `no:` dé el error «no la declara»**: confunde, porque la pantalla no
  puede declararla.
- **Avisos en `build`** (para operaciones declaradas sin usar): no hacen falta; además, `build` no tiene
  mecanismo de avisos.
- **Varias operaciones por componente**: una como mucho.
- **Acciones por pestaña**: la acción es de la pantalla.
- **Una caja por declaración repetida**: repetiría las mismas VAL y RN.
- **Marcar en el boceto los componentes que lanzan una operación**: se ve en la ficha; quizá otro día.
- **Dejar los componentes `accion-pantalla` y `alternativa`**: ya no se usan.

## Fuera de alcance

- Adaptar el `spec.md` de proyecto-daw
  (`proyecto-daw/agents_plans/2026-12-07-especificacion-banco/spec.md`), que dejará de pasar `build` hasta que
  sus pantallas declaren sus acciones: se hará aparte.
- Publicar una release `hm-v*` con el cambio.
- Corregir la tabla «Quién usa a quién» de `agents_wiki/human-markdown/front/arquitectura.md`, que no deja
  a `features/` importar de `core/` aunque el código lo hace.
