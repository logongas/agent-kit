---
description: Las pantallas de human-markdown declaran en su wireframe las operaciones de entidad que se hacen en ellas (en un componente o con una línea accion:), build comprueba que los pasos de los casos de uso solo usan las de su pantalla, y la ficha de pantalla las enseña a la derecha con su «cuándo».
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

El modelo que se quiere:

```
Entidad ── Operación (Cliente · Crear) ── VAL antes, RN después     ← no cambia
                ▲
                │ la pantalla la referencia, con su «cuándo»
Pantalla P-nn ──┘
                ▲
                │ el paso ocurre en la pantalla y solo usa una de SUS operaciones
Caso de uso ── paso
```

Al acabar: el wireframe declara las operaciones de la pantalla, `build` comprueba que los casos de uso las
respetan, y la derecha de la ficha de pantalla enseña las operaciones declaradas, cada una con su «cuándo».

## Contexto

Rutas relativas a `human-markdown/` salvo que se diga otra cosa. `B` = `back/src/conversion`,
`F` = `front/src/app`.

**Estado de partida** (cambios hechos en directo el 2026-12-07, que se commitean antes de aplicar este plan):

- La ficha de pantalla (`F/features/pantalla/componentes/ficha-pantalla/ficha-pantalla.{html,ts}`) tiene a la
  izquierda una sección «Casos de uso» (chips `mlt-ref` de `casosDePantalla`) y a la derecha usa
  `mlt-operacion` (`OperacionFicha`, `F/features/entidad/componentes/operacion/`) sobre
  `operacionesEnPantalla(pid)` (`F/core/spec/modelo.ts`, nueva, deduce de `accionesEnPantalla`).
- `F/features/pantalla/paginas/pantalla-pagina/pantalla-pagina.html`: el texto de cabecera ya habla de «las
  operaciones que se lanzan desde ella».
- Los componentes `F/features/pantalla/componentes/accion-pantalla/` y `.../alternativa/` ya no los usa
  ningún template. `ficha-pantalla.spec.ts` (~l.190-210) sigue esperando `mlt-accion-pantalla` y la nota
  vieja: está desfasado.

**Back (parser y validación)**

- Parser del wireframe: `B/parser/bloques/wireframe.ts`, `parseWireframe` (l.127-197). Cadena `if/else if` por
  prefijo de línea (`pestana:`, `dialogo:`, `sistema:`, `datos:`, `ui:`, `fila:`); el `else` da el error
  «Línea «…» no reconocida en el wireframe: debe empezar por …» (l.185-189). Modelo intermedio
  `WireframeIntermedio` (l.46-67), literal `scr` (l.143-153). Los componentes de `fila:` se parsean en el
  mismo fichero (`[tipo "texto" alto=N -> P-nn]`).
- `[Entidad.Operación]` en los pasos: `parseStep` en `B/parser/helpers.ts` (l.344-378), regex
  `/\s*\[([A-ZÁÉÍÓÚÑ]\w*)\.([A-ZÁÉÍÓÚÑ][\wáéíóúñ ]*)\]/`. La clave de una operación es `Entidad.Nombre`
  (`AccionIntermedia.key`). El separador ` · ` se trata con `split(' · ')` en cada sitio (patrón más cercano:
  `B/parser/bloques/accion.ts` l.60-61).
- Validación semántica: `B/spec-semantica.service.ts`, `validar(m)` (l.129-649): helper `error(linea, msg)`,
  conjuntos `pantallas`, `entidades`, `acciones` (claves `Entidad.Nombre`), `validarPaso` (l.219-236) para pasos
  de casos de uso (l.541-548) y de escenarios (l.565-568), bloque de wireframes l.614-643.
- Armado del JSON: `B/markdown-to-spec.service.ts` l.302-330 (pantallas = wireframe + breadboard; `datos` en
  l.318); `limpiar` quita listas vacías. Modelo `SpecPantalla` en `B/spec.model.ts` l.232-243.
- Schema: `back/schema/spec.schema.json`, `$defs.pantalla` (l.368-396), con `additionalProperties: false`: la
  clave nueva tiene que declararse ahí (ADR-04 del back).
- `build` no tiene avisos: o hay errores (stderr `spec.md:<línea>: <mensaje>`, sale con 1, no escribe) o no.
  Este plan **no** añade avisos.
- **En qué pantalla ocurre un paso**: hoy solo lo sabe el front, `pantallaDelPaso(c, i)` en
  `F/core/spec/modelo.ts` l.426-432: empieza en `c.pantallas[0]`, avanza con el `screen` (`-> P-nn`) de los
  pasos anteriores, y si el paso `i` tiene `screen` y su texto **no** casa con
  `ACCION_PANTALLA = /\b(pulsa|toca|selecciona)\b/i` (l.216), ocurre en su propio `screen`; si casa, en la
  pantalla vigente. `pantallaDeAlternativa(c, a)` (l.434) = `pantallaDelPaso(c, parseInt(a.n) - 1)`. El back
  tiene en el modelo intermedio `PasoIntermedio.screen`, `.accion` y `.linea`; ojo, en el intermedio los pasos
  con alternativas llevan `n` con sufijo `a`.

**Tests y fixture**

- `skills/global/human-markdown/references/ejemplo-spec.md` es un **enlace simbólico** a
  `back/test/fixtures/banco-cuentas/spec.md`: son el mismo fichero. Junto a él están el `spec.json` de
  referencia y `prototipo-bloques.json` (modelo intermedio del prototipo; `B/parser/bloques/wireframe.spec.ts`
  l.54 compara las ocho pantallas con él usando `sinLineas`).
- Usan el fixture: los `*.spec.ts` de `B/parser/bloques/`, `B/parser/{helpers,parse-spec}.spec.ts`,
  `B/markdown-to-spec.service.spec.ts`, `B/spec-semantica.service.spec.ts`, `B/spec-validator.service.spec.ts`,
  `back/src/cli.spec.ts` (compara el build con el `spec.json` de referencia), `back/src/vista/*.spec.ts`,
  `back/test/*.e2e-spec.ts`.
- Front: `F/core/spec/modelo.spec.ts` (spec mínimo inline; tests de `pantallaDelPaso`/`pantallaDeAlternativa`
  l.229-292, `accionesEnPantalla` l.294-305, `datosDePantalla` l.307-310), `ficha-pantalla.spec.ts`,
  `accion-pantalla.spec.ts`, `alternativa.spec.ts`, `alternativa-partes.spec.ts`.
- Comandos: `cd human-markdown/back && npm run build && npm test && npm run test:e2e`;
  `cd human-markdown/front && npx ng build && npx ng test --watch=false`.

**Otros consumidores de `pantallaDelPaso`** (se quedan): `F/features/caso-uso/componentes/caso-arbol/arbol.ts`.

## Diseño

### Sintaxis en el wireframe

````markdown
```wireframe
P-06 Detalle de la cuenta
datos: Cuenta, Movimiento
fila: [titulo "Detalle de la cuenta"]
fila: [campo "Desde"] | [campo "Hasta"] | [boton "Buscar" [Movimiento.Leer]]
fila: [tabla "Retenciones pendientes" [Retencion.Leer] -> P-07]
fila: [boton "Cerrar la cuenta" -> P-10]
accion: Cuenta.Leer · al cargar
ui: RUI-03 · …
```
````

- **En un componente**: `[Entidad.Operación]` dentro de los corchetes del componente, en cualquier posición
  después del tipo (como `alto=N` y `-> P-nn`). **Una como mucho** por componente. Vale en **cualquier** tipo
  de componente.
- **Con una línea** `accion: Entidad.Operación · cuándo`, para lo que no es un componente (al cargar…). El
  «cuándo» es texto libre y **obligatorio**. Puede haber varias líneas `accion:`.
- La acción es **de la pantalla entera**, aunque esté escrita después de un `pestana:`.

### El «cuándo» de un componente

Lo calcula el back a partir del tipo del componente. `X` es el primer texto del componente; si no tiene
texto, se dice sin «X» («al pulsar», «al pulsar un elemento»…).

| Tipo de componente | «cuándo» |
|---|---|
| `boton`, `enlace`, `menu`, `titulo`, `texto`, `nota`, `dato`, `imagen` | al pulsar «X» |
| `tabla`, `lista`, `tarjeta` | al pulsar un elemento de «X» |
| `campo`, `area`, `editor`, `selector`, `check` | al cambiar «X» |
| `pestanas` | al cambiar de pestaña |
| `dialogo` | al abrir «X» |
| `cola` | al llegar una petición a «X» |

### `spec.json`

Cada pantalla lleva `acciones: [{ entidad, nombre, cuando }]`, en el orden en que aparecen en el wireframe
(de arriba abajo, componentes y líneas `accion:` mezclados). Si no hay, la clave se quita como las demás
listas vacías. Se declara en `$defs.pantalla` del schema.

### Comprobaciones de `build` (errores, con su línea)

1. `[E.Op]` en un componente o `accion: E.Op …`: la entidad y la operación existen (mismos mensajes que
   `validarPaso`).
2. La operación no está marcada como no permitida (`no:` o implícita no escrita): «la pantalla P-nn declara
   E.Op, pero esa operación no se permite».
3. Un componente con más de un `[E.Op]`: error.
4. Una línea `accion:` sin ` · cuándo` (o con el cuándo vacío): error.
5. Una línea `accion:` mal formada (no `Entidad.Operación`): error.
6. **Paso que usa una operación que su pantalla no declara**: un paso de caso de uso, de una alternativa o
   de un escenario que dispara `[E.Op]` y ocurre en una pantalla que no declara `E.Op` da error en la línea
   del paso: «el paso n de CU-xx dispara [E.Op] en P-nn, pero P-nn no la declara (añade [E.Op] a un
   componente o una línea «accion: E.Op · cuándo» en su wireframe)».
   - La pantalla del paso se calcula **con la misma regla que el front** (`pantallaDelPaso`, incluida la regex
     `pulsa|toca|selecciona`), portada al back. Alternativas: la del paso del que salen. Escenarios: la misma
     regla sobre sus pasos, empezando por la primera pantalla de su caso de uso (`caso:`).
   - Si la pantalla del paso no tiene wireframe (solo breadboard) o el caso de uso no tiene pantallas, no se
     comprueba.

No hay avisos: si una pantalla declara una operación que ningún paso usa, no pasa nada.

### Front

- `Pantalla` (`F/core/spec/modelo.ts`) gana `acciones: { entidad, nombre, cuando }[]` (de `p.acciones`).
- Nueva `operacionesDePantalla(pid)`: las operaciones declaradas, en orden, **una por operación** con la lista
  de sus «cuándo»: `{ operacion: Operacion, cuando: string[] }[]`.
- La derecha de la ficha de pantalla enseña cada una con sus «cuándo» encima (unidos con ` · `) y debajo
  `mlt-operacion` (`[conEntidad]="true" [sinId]="true"`). Sin acciones, una nota: «Esta pantalla no declara
  ninguna acción.».
- `datosDePantalla`: si no hay `datos:`, las entidades de las operaciones declaradas y las de sus reglas.
- El boceto no cambia.
- Se borran `accion-pantalla/`, `alternativa/` (con sus tests), y de `modelo.ts` `accionesEnPantalla`,
  `operacionesEnPantalla` y `pantallaDeAlternativa` si se quedan sin uso. `pantallaDelPaso` se queda (la usa
  `caso-arbol`).

## Tareas

Antes de empezar: los cambios pendientes del kit tienen que estar commiteados (`do-git-commit`), para que
este cambio vaya limpio.

- [ ] **Back: parser.** En `B/parser/bloques/wireframe.ts`: reconocer `[Entidad.Operación]` dentro de un
  componente de `fila:` (en cualquier posición tras el tipo; error si hay más de uno) y la línea
  `accion: Entidad.Operación · cuándo` (error si está mal formada o sin cuándo). Guardar en
  `WireframeIntermedio` una lista `acciones` ordenada con `{ entidad, nombre, cuando, linea }`, calculando el
  «cuándo» de los componentes con la tabla del Diseño. Ampliar el mensaje del `else` con `accion:` y el
  comentario de cabecera. Tests nuevos en `wireframe.spec.ts` (los dos sitios, la tabla del cuándo con y sin
  texto, los errores) y que los existentes sigan pasando (si `prototipo-bloques.json` deja de cuadrar por la
  clave nueva, ajustar la comparación, no el prototipo). Hecho: `npm test` del back pasa.
- [ ] **Back: spec.json y schema.** `acciones` en `SpecPantalla` (`B/spec.model.ts`), en el armado
  (`B/markdown-to-spec.service.ts` l.302-330, sin `linea`) y en `$defs.pantalla` de
  `back/schema/spec.schema.json` (`{ entidad, nombre, cuando }`, todos `string`, requeridos,
  `additionalProperties: false`). Test en `markdown-to-spec.service.spec.ts`. Hecho: `npm test` pasa.
- [ ] **Back: comprobaciones.** En `B/spec-semantica.service.ts`: las comprobaciones 1, 2 y 6 del Diseño
  (las 3, 4 y 5 ya las da el parser). Portar `pantallaDelPaso` del front (`F/core/spec/modelo.ts`
  l.216 y l.426-434) a una función del back, con sus tests, teniendo en cuenta el sufijo `a` de los pasos en
  el modelo intermedio. Tests en `spec-semantica.service.spec.ts` para cada error y para los casos que no se
  comprueban. Los tests que usan el fixture pueden fallar hasta la tarea siguiente. Hecho: los tests nuevos
  pasan.
- [ ] **Fixture y ejemplo.** En `back/test/fixtures/banco-cuentas/spec.md` (es también
  `skills/global/human-markdown/references/ejemplo-spec.md`): declarar en los wireframes todas las
  operaciones que disparan los pasos de sus casos de uso, alternativas y escenarios, usando las dos formas
  (componente y línea `accion:` con al menos un «al cargar»), hasta que `build` pase. Regenerar el
  `spec.json` de referencia del fixture con el build del back y revisar el diff (solo deben cambiar las
  `acciones`). Hecho: `npm run build && npm test && npm run test:e2e` del back pasan.
- [ ] **Formato y skill.** En `skills/global/human-markdown/references/formato.md`: en `wireframe`, las dos
  formas, la tabla del «cuándo», que la acción es de toda la pantalla y que la operación tiene que existir y
  estar permitida; en `caso-uso` (l.~284), que el paso solo puede disparar operaciones que declara la pantalla
  en la que ocurre, y **cómo se sabe en qué pantalla ocurre** (la regla de `pantallaDelPaso`, con
  `pulsa|toca|selecciona`); lo mismo en `escenario`. En `skills/global/human-markdown/SKILL.md`, si dice algo
  del wireframe o de los errores que cambie, ajustarlo. Hecho: lo escrito casa con el fixture y con los
  mensajes de error reales.
- [ ] **Front: modelo y ficha.** `acciones` en `SpecPantalla` (`F/api/spec/spec.model.ts`) y en `Pantalla`;
  `operacionesDePantalla(pid)`; `datosDePantalla` sobre las acciones declaradas; la derecha de
  `ficha-pantalla` como dice el Diseño (con sus estilos siguiendo las reglas del front: tokens, BEM `c-*`,
  flex y grid solo en `l-*`). Borrar `accion-pantalla/`, `alternativa/`, `accionesEnPantalla`,
  `operacionesEnPantalla` y `pantallaDeAlternativa` si se quedan sin uso, con sus tests. Actualizar
  `modelo.spec.ts` y `ficha-pantalla.spec.ts`. Hecho: `npx ng build` y `npx ng test --watch=false` pasan, y
  con `playwright-cli` sobre el fixture servido (`HUMAN_MARKDOWN_APP=<kit>/human-markdown human-markdown
  start …` o el back del kit) la ficha de una pantalla enseña sus acciones con su «cuándo».
- [ ] **Wiki.** Lo que dice la sección Documentación.

## Decisiones

- **La pantalla declara sus operaciones; la operación sigue siendo de la entidad.** La pantalla solo la
  referencia, con su «cuándo». Candidata a ADR → `agents_wiki/human-markdown/back/ADR.md` (ADR-05).
- **Dos formas**: `[E.Op]` en el componente (lo pidió la persona, porque dice qué componente la lanza) y la
  línea `accion: E.Op · cuándo` para lo que no es un componente.
- **El «cuándo» es obligatorio**: en la línea se escribe; en el componente se deduce del tipo con la tabla
  del Diseño, y lo calcula **el back** (el front solo lo pinta).
- **Cualquier componente** puede lanzar una operación, pero **solo una** por componente.
- **La acción es de la pantalla entera**, aunque esté en una pestaña.
- **Un paso solo puede usar las operaciones de la pantalla en la que ocurre** (error de `build`), y la
  pantalla se deduce **con la regla actual del front, copiada tal cual al back**. Vale también para
  alternativas y escenarios.
- **Una operación con `no:` no se puede declarar** en una pantalla (error).
- **Operaciones declaradas que ningún paso usa: nada** (ni aviso ni error).
- **Repetidas**: una sola caja por operación con todos sus «cuándo».
- **El boceto no se marca.**
- **«Datos» sin `datos:`** sale de las acciones declaradas.
- **Se borran** `accion-pantalla` y `alternativa` y lo que se quede sin uso.
- **Se commitean los cambios pendientes** antes de aplicar el plan.

## Documentación

Páginas de `agents_wiki/human-markdown/`:

- `back/conversion.md`: en «Semántica», la comprobación de las operaciones de pantalla y cómo se deduce la
  pantalla de un paso; en el armado, `acciones` de la pantalla.
- `back/cli.md`: nada (no hay avisos), salvo que cite los mensajes de error del wireframe.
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
  > que dispara `[Entidad.Operación]`.
  > **Decisión:** el wireframe declara las operaciones de la pantalla, con `[Entidad.Operación]` en un
  > componente (el «cuándo» sale del tipo del componente) o con `accion: Entidad.Operación · cuándo`. La
  > operación sigue siendo de la entidad, con sus VAL y RN. `build` da error si un paso de un caso de uso,
  > una alternativa o un escenario dispara una operación que no declara la pantalla en la que ocurre (la
  > deduce con la misma regla que el front), o si una pantalla declara una operación que no existe o no se
  > permite.
  > **Alternativas descartadas:**
  > - Deducir las operaciones de los pasos: faltan las que ningún caso de uso lanza y no dice cuándo se
  >   lanzan.
  > - Que cada paso diga su pantalla: cambia todos los casos de uso para algo que ya se deduce.
  > - Avisar de las operaciones declaradas que ningún paso usa: una pantalla puede ofrecer acciones que
  >   ningún caso de uso recorre.
  > **Consecuencias:** las especificaciones que ya existen dejan de pasar `build` hasta que sus pantallas
  > declaren las operaciones de sus pasos. La regla de en qué pantalla ocurre un paso está en el back y en
  > el front, y tienen que cambiar juntas.

## Dudas pendientes

Ninguna.

## Descartado

- **Deducir las operaciones de los pasos de los casos de uso** (el apaño hecho en directo): faltan las que
  ningún caso de uso lanza desde la pantalla y no dice cuándo se lanzan.
- **Solo la línea `accion:`**: la persona prefirió poder ponerla en el componente, que dice qué lo lanza.
- **Escribir el «cuándo» dentro del componente**: más largo; se deduce del tipo.
- **Que el paso diga explícitamente su pantalla**: cambia todos los casos de uso; se deduce.
- **Simplificar la regla de en qué pantalla ocurre un paso**: cambiaría lo que ya enseña el front.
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
