---
description: Plan de la Fase 2 del front Angular del explorador - componentes de cada feature (regla, entidad, pantalla, caso de uso, estados, progreso, requisito, actor, pendiente, contexto, referencia), servicios de core (modelo, enlaces, progreso, posiciones, exportar, petición), POST /api/Peticion y cambios sobre la Fase 1; 27 tareas en 4 grupos.
---

# Fase 2 · Componentes de cada feature

## Objetivo

Crear todos los **componentes de negocio** que luego colocan las páginas de la Fase 3 (el apartado 3 de `tareas.md`), y los
servicios de `core/` y `api/` que esos componentes necesitan: ampliar el modelo `Especificacion`, el helper que traduce un id a su
ruta, el recuento de progreso, las posiciones de los diagramas y la exportación de `spec.json`, y la petición de cambio
(`POST /api/Peticion`). También el popover de las referencias (`mlt-ref-popover` y su apertura desde `mlt-ref`).

Sin páginas, sin rutas y sin navegador: los componentes se prueban con `.spec.ts`; la comparación con el prototipo es de la Fase 3.

## Decisiones tomadas

Tomadas con el usuario en esta sesión:

- **Marcas de `vista.revisado`**: se parte **sin marcas**. La tarea 04 vacía `vista.revisado` de `front/public/api/spec.json` (queda
  `{}`); las posiciones y los pendientes del ejemplo se conservan.
- **Enviar = `POST /api/Peticion` desde ya.** Se crea `PeticionApi` en `api/peticion/`. No hay back todavía, así que en el
  navegador fallará hasta que exista: quien envía (`mlt-pendiente-item` ahora, el robot en la Fase 4) debe **mostrar el error con
  `mlt-mensajes` y no marcar nada como hecho** si falla. Forma de la petición (decidida al planificar): `{ panel?: string; mensaje:
  string }`, donde `mensaje` es el texto completo que el front construye (el mismo que ve la persona en «Ver el texto que se
  enviará»), y respuesta `{ aviso?: string }`. El back solo hace de puente con herdr; si herdr rechaza (agente esperando un permiso),
  responde un error con `mensajes[]`, que el front enseña tal cual (`mensajesError()`).
- **El popover de referencias se abre con `@defer`** dentro de `mlt-ref` (sobre `mlt-popover`), **no** con un servicio ni `import()`
  manual: carga perezosa nativa, sin servicio y sin ciclo de imports `referencia → pantalla → referencia`. Esto sustituye a lo
  decidido en la Fase 1 (servicio con `import()`).
- **Los booleanos de `shared/ui` pasan a `booleanAttribute`** (tarea 01): se podrá escribir `<mlt-chip mono pulsable>`; `[x]="true"`
  sigue valiendo y es lo que usan las demás tareas, así no dependen de la 01.

Tomadas al planificar (se derivan de la intención y de las reglas de arquitectura):

- **Nombres de feature** (todos en singular, carpeta = nombre): `contexto`, `actor`, `requisito`, `entidad`, `regla`, `pantalla`,
  `caso-uso`, `estado`, `progreso`, `pendiente`, `diagrama-entidad`, `diagrama-pantalla` y la ya existente `referencia`. Cada una solo
  lleva `componentes/` en esta fase (las `paginas/` son de la Fase 3).
- **El helper de rutas se hace aquí** (tarea 03, `core/spec/enlaces.ts`), no en la Fase 3: lo necesitan el popover («Ir a…»), los
  chips de operación y las fichas. La Fase 3 lo reutiliza y añade el destacado temporal (`flash`).
- **`mlt-operacion-enlace`** (chip `Entidad › Operación` que lleva a la entidad) es un componente de la feature `entidad`: es el
  `accLink` del prototipo, que sale en reglas, requisitos, casos de uso, escenarios y operaciones.
- **El boceto de baja fidelidad (`mlt-wireframe`)** es un solo componente de la feature `pantalla` con un subcomponente por el
  `@switch` de tipos (no un componente por tipo). Sus elementos llevan `data-wf="<fila>.<columna>.<índice>"` (y `data-wf-item="<i>"`
  en cada hijo de `pestanas` y `menu`): es el contrato con las flechas rojas del árbol del caso de uso.
- **Los diagramas guardan sus posiciones con `PosicionesService`** (tarea 05, `core/vista`): cada componente de diagrama (entidades,
  pantallas, estados) recibe lo que necesita para calcular su clave `vista[/diagrama]` y enlaza `posicionesGuardadas` y
  `posicionesCambiadas` de `mlt-diagrama` con el servicio. El botón «↺ Colocación automática» es un componente de `shared/common`
  (`mlt-colocacion-automatica [clave]`, tarea 11) que las páginas ponen en la cabecera del panel.
- **El árbol del caso de uso (`mlt-caso-arbol`) es propio**, no usa `mlt-diagrama`. Su parte pura (construir el árbol, elegir a qué
  señala cada nota y calcular la flecha) va en `arbol.ts` con tests (tarea 08); el DOM y la medición, en el componente (tarea 25).
- **Progreso**: la barra total y la rueda usan el degradado rojo→verde de la Fase 1 (decisión anterior del usuario); no hay barra de
  tres tramos ni leyenda de colores. Las piezas «cambiadas» se enseñan con un `mlt-chip` de tono `aviso` («⚠ N cambiadas»).
- **La fila «actor → casos de uso y operaciones»**, la cobertura de un requisito y las listas de reglas por tipo salen del modelo con
  métodos nuevos de `Especificacion` (tarea 02), no de lógica en las plantillas.
- **Pestaña recordada entre casos de uso**: `mlt-caso-pane` expone `pestana = model<'flujo' | 'escenarios'>`; quien lo usa (la
  página, Fase 3) la enlaza con la URL (`/casos/CU-04/escenarios`).
- **Sin `.scss`** salvo el estructural de `mlt-caso-arbol` (la rejilla de tres columnas y el `<svg>` de flechas superpuesto; sin
  colores ni fuentes). Todo lo estético es de la Fase 5.
- **No se migran las claves antiguas** del prototipo (`migrarVista`, `migrarNavegador`): el `spec.json` del front ya usa
  `diagramas-entidades`, `diagramas-pantallas` y `diagrama:entidades|pantallas`.
- **Se aplaza**: páginas, rutas, `flash`, diálogos de entidad y pantalla, robot y su diálogo (Fase 4); lo estético (Fase 5); el
  script de regenerar huellas (innecesario, se parte sin marcas).

## Reglas generales de la fase

Valen para todas las tareas.

- **Convenciones del código vigente**: componentes standalone con `templateUrl`; clase en PascalCase sin sufijo `Component`; carpeta,
  `.ts`, `.html` y `.spec.ts` con el mismo nombre en kebab-case; prefijo `mlt-`; `input()`/`input.required()`, `output()`, `model()`,
  `computed`, `inject()` en campos; `readonly`; `protected readonly` para lo que usa la plantilla; control de flujo
  `@if/@for/@switch` (con `track`); `[class.x]` en vez de `ngClass`; JSDoc de una línea en español sobre la clase; comentarios y
  textos de interfaz en español; comillas simples y 2 espacios; imports **siempre relativos** (no hay alias). Referencia:
  `shared/ui/componentes/chip/` y `shared/common/revision-check/`.
- **Imports permitidos** (`agents_wiki/front/arquitectura.md`): `features/<f>` importa de `shared/`, `core/`, `api/` y de los
  `componentes/` de otra feature (nunca de sus `paginas/`); `shared/common` de `shared/ui`, `core/` y `api/`; `core/` de `api/` y
  de otro tema de `core/` si no hay ciclos; `shared/ui` solo de `shared/ui`. **Ningún fichero de `shared/ui/` importa de `core/`,
  `api/`, `features/` ni `shared/common/`.**
- **BEM `c-*`** en las plantillas (`c-<componente>`, `c-<componente>__elemento`, `c-<componente>--modificador`).
- **Sin `.scss` propio** (salvo `caso-arbol.scss`, ver arriba). No tocar `src/styles/`.
- **Nada de `innerHTML`**, ni `ViewEncapsulation.None`, ni `MatDialog`. Los textos de la spec se pintan con `mlt-texto-enlazado`
  (y las referencias sueltas con `mlt-ref`); **nunca** con `[innerHTML]`.
- **Patrón repetido = componente genérico con variante.** Antes de escribir HTML propio para un chip, una etiqueta de sección, una fila
  etiqueta-valor, una llamada con borde, un contador, un punto, un check, una tarjeta o una rejilla, usar el componente de `shared/ui`
  (`mlt-chip`, `mlt-etiqueta-seccion`, `mlt-fila-dato`, `mlt-llamada`, `mlt-contador`, `mlt-punto`, `mlt-check`, `mlt-tarjeta`,
  `mlt-nota`, `mlt-aviso`, `mlt-texto`, `mlt-titulo`, `mlt-tabla`/`mlt-columna`, `mlt-pestanas`, `mlt-dos-paneles`, `mlt-rejilla`…).
  Un componente nunca escribe `display: flex/grid` para colocar: usa `l-flex`, `l-columns`, `l-extremo` en la plantilla. Los
  tonos son `Tono` (`shared/ui/tono.ts`); ningún `.html` lleva colores ni `px` literales.
- **Booleanos**: escribir `[x]="true"` (vale antes y después de la tarea 01).
- **`data-ask`**: la persona pide cambios al agente desde cualquier pieza (robot, Fase 4); el contexto se calcula subiendo por el DOM
  con `closest('[data-ask]')`. Cada componente de esta fase **pone en su elemento raíz (o donde diga la tarea) el `data-ask` que
  usa el prototipo**, con `[attr.data-ask]`; los componentes genéricos de `shared/ui` lo ofrecen con su input `ask`. Los textos de
  cada `data-ask` los dice cada tarea.
- **`SpecService`**: los componentes que necesitan el modelo lo reciben como input (`[regla]`, `[entidad]`…) o inyectan `SpecService`
  y usan `spec.m` (las páginas ya están dentro de `mlt-recurso`, así que el modelo está cargado). Un componente que solo pinta lo
  que recibe **no** inyecta `SpecService`.
- **Tests**: los `.spec.ts` (y los tests de lógica) los escribe el paso de tests de `do-implementar-fase`, **no el implementador**;
  cada tarea dice cuáles. Los de lo anterior que una tarea cambia se **actualizan sin debilitarlos**. Vitest con globales (`describe`,
  `it`, `expect`, `vi`, sin importarlos). Esquema de «se crea» (la app es zoneless):

  ```ts
  await TestBed.configureTestingModule({ imports: [X] }).compileComponents();
  const fixture = TestBed.createComponent(X);
  fixture.componentRef.setInput('entrada', valor);
  await fixture.whenStable();
  expect(fixture.componentInstance).toBeTruthy();
  ```

  `mlt-chip` y todo lo que lo use (`mlt-ref`, `mlt-texto-enlazado`, `mlt-operacion-enlace`…) necesita `provideRouter([])` en los tests;
  `mlt-vista-partida-item` también. Un componente que inyecta `SpecService`, `RevisionService` o `PendienteService` se prueba con un
  objeto falso (`{ provide: X, useValue: falso }`, como `revision-check.spec.ts`) o con un `Especificacion` construido de un `SpecJson`
  mínimo escrito en el test; nunca con `HttpClient` real. Un `Especificacion` mínimo de pruebas se puede construir con
  `new Especificacion(json)` (ver `core/spec/modelo.ts`).
- **No hacer commits.** No tocar la wiki ni los planes. No tocar nada fuera de los ficheros de la tarea.
- **Formato del id de un componente de boceto** (contrato entre las tareas 07, 08 y 25): `"<fila>.<columna>.<índice>"` con índices
  que empiezan en 0 dentro de `pantalla.filas` (la vista de una pestaña ya incluye lo común), por ejemplo `"0.1.2"`.

## Tareas

- [x] 01 · booleanos con `booleanAttribute` en `shared/ui` → 01-booleanos.md · depende de: — · grupo: A
- [x] 02 · modelo `Especificacion` ampliado → 02-modelo.md · depende de: — · grupo: A
- [x] 03 · enlaces: de un id a su ruta → 03-enlaces.md · depende de: — · grupo: A
- [x] 04 · progreso: recuento, grupos y spec de ejemplo → 04-progreso-core.md · depende de: — · grupo: A
- [x] 05 · core/vista: posiciones y exportar `spec.json` → 05-vista.md · depende de: — · grupo: A
- [x] 06 · petición: `PeticionApi`, texto y `PeticionService` → 06-peticion.md · depende de: — · grupo: A
- [x] 07 · wireframe (`mlt-wireframe`) → 07-wireframe.md · depende de: — · grupo: A
- [x] 08 · geometría y árbol del caso de uso (parte pura) → 08-caso-geometria.md · depende de: — · grupo: A
- [x] 09 · contexto-seccion → 09-contexto-seccion.md · depende de: — · grupo: A
- [x] 10 · regla-fila, grupo-reglas, operacion y operacion-enlace → 10-regla-operacion.md · depende de: 02, 03 · grupo: B
- [x] 11 · colocacion-automatica → 11-colocacion-automatica.md · depende de: 05 · grupo: B
- [x] 12 · diagrama-entidades → 12-diagrama-entidades.md · depende de: 02, 05 · grupo: B
- [x] 13 · tarjeta-pantalla → 13-tarjeta-pantalla.md · depende de: 07 · grupo: B
- [x] 14 · diagrama-estados → 14-diagrama-estados.md · depende de: 05 · grupo: B
- [x] 15 · pendiente-item → 15-pendiente-item.md · depende de: 06 · grupo: B
- [x] 16 · progreso-grupo → 16-progreso-grupo.md · depende de: 04 · grupo: B
- [x] 17 · progreso-total → 17-progreso-total.md · depende de: 04, 05 · grupo: B
- [x] 18 · ref-popover (la ficha de una referencia) → 18-ref-popover.md · depende de: 03, 07 · grupo: B
- [x] 19 · ficha-entidad → 19-ficha-entidad.md · depende de: 10 · grupo: C
- [x] 20 · ficha-pantalla (con accion-pantalla y alternativa) → 20-ficha-pantalla.md · depende de: 07, 10 · grupo: C
- [x] 21 · escenario → 21-escenario.md · depende de: 10 · grupo: C
- [x] 22 · requisito-fila → 22-requisito-fila.md · depende de: 02, 10 · grupo: C
- [x] 23 · actor-ficha → 23-actor-ficha.md · depende de: 02, 10 · grupo: C
- [x] 24 · diagrama-pantallas → 24-diagrama-pantallas.md · depende de: 02, 05, 13 · grupo: C
- [x] 25 · caso-arbol → 25-caso-arbol.md · depende de: 07, 08, 10, 13 · grupo: C
- [x] 26 · `mlt-ref` abre el popover (cambio sobre la Fase 1) → 26-ref-abre-popover.md · depende de: 03, 18 · grupo: C
- [x] 27 · caso-pane → 27-caso-pane.md · depende de: 21, 25 · grupo: D

## Orden y paralelismo

- **Grupo A**: 9 tareas independientes entre sí, en paralelo (el orquestador puede lanzarlas en tandas o juntar varias en un
  subagente sin cambiar los ficheros de cada una; por ejemplo 02+03, 05+06 o 08+09).
- **Grupo B** (cuando A esté terminado): 10, 11, 12, 13, 14, 15, 16, 17 y 18. Entre sí son independientes.
- **Grupo C** (cuando B esté terminado): 19, 20, 21, 22, 23, 24, 25 y 26. Entre sí son independientes.
- **Grupo D**: 27 (usa `mlt-escenario` y `mlt-caso-arbol`).

Cambios sobre código de fases anteriores (cada uno es una tarea propia): 01 (`shared/ui` y `RevisionCheck`), 02
(`core/spec/modelo.ts`), 04 (`RevisionService` y `public/api/spec.json`) y 26 (`features/referencia`).

## Comprobación

Desde la raíz del repo:

- `cd front && npx ng build --configuration development`
- `cd front && npx ng test --watch=false`

Sin navegador en esta fase (todavía no hay vistas). Además: ningún fichero de `shared/ui/` importa de `core/`, `api/`, `features/` ni
de `shared/common/`; no hay `innerHTML` ni `MatDialog` fuera de su servicio; el único `.scss` nuevo es `caso-arbol.scss`; **el build no
muestra avisos de dependencias circulares** (hay un ciclo potencial `ref → ref-popover → wireframe → texto-enlazado → ref` que
rompe el `@defer` de la tarea 26); ningún componente nuevo escribe un color ni un `px` en el `.html`; los componentes nuevos
reutilizan los genéricos de `shared/ui` en vez de copiar HTML.

## Cómo ha quedado

Implementada en **2 vueltas**. Vuelta 1: las 27 tareas (grupos A-D). Verificación: 4 KO (03, 04, 12, 17) y 2 mejoras menores (21, 27).
Vuelta 2: correcciones + tests. Resultado final: `ng build` y `ngc -p tsconfig.app.json --noEmit` sin errores ni avisos (ningún ciclo de
imports), **77 ficheros de test y 1248 tests en verde**. Sin navegador (no hay vistas todavía). Los `.spec.ts` los escribieron cuatro
escritores en paralelo; no se borró ni debilitó ningún test (solo se amplió `ref.spec.ts` y `chip.spec.ts`).

Rutas bajo `front/src/app/`. Todo es standalone con `templateUrl`, sin `.scss` (salvo `caso-arbol.scss`). Los booleanos que se nombran
«sin `booleanAttribute`» se pasan con `[x]="true"`.

### `api/` y `core/` (tareas 01-06)

- **01 · Booleanos**: todos los `input` booleanos de `shared/ui/componentes/*` y `RevisionCheck.sinTotal` usan
  `input(x, { transform: booleanAttribute })` (valen `<mlt-chip mono pulsable>` y `[x]="true"`). `tarjeta.plegada` sigue siendo
  `model()`. `tabla.html` pasó de `*ngTemplateOutlet` a `[ngTemplateOutlet]`. Los booleanos de los componentes de `features/` **no**
  llevan transform (la tarea pedía `[x]="true"`).
- **02 · `core/spec/modelo.ts`**: exporta `propietarioDeRegla(r)`, `Cobertura { casos, operaciones, reglas }` y
  `DiagramaVista { nombre, items, faltan, completo, sub }`. Métodos nuevos de `Especificacion`: `casosDeActor`, `puedeLibreDeActor`,
  `operacionesSueltasDeActor`, `coberturaDeReq`, `requisitosSinCubrir`, `reglasDeTipo`, `operacionesPermitidasDe`,
  `diagramasDe('entidades'|'pantallas')` (el diagrama completo siempre **al final**; se llama «Diagrama completo» si hay declarados y
  «Todas las entidades/pantallas» si no). `ruleOwner` delega en `propietarioDeRegla`.
- **03 · `core/spec/enlaces.ts`** (TS puro): `rutaDeReferencia(id): string[] | null` (R→`/requisitos`; VAL|RN|RES|CC|RUI→`/reglas`;
  CU|ESC→`/casos`; P→`/pantallas`; S|Q→`/pendiente`; desconocido o mal formado→`null`), `rutaDeEntidad`, `rutaDeEstados`,
  `rutaDeActor`, `rutaDePantalla`, `rutaDeCaso(id, pestana?)` (solo `'escenarios'` añade el segmento), `rutaDeDiagrama(tipo, segmento?)`,
  `rutaDeVista(vista)`.
- **04 · Progreso**: `RevisionService.cuenta(keys): Cuenta { ok, cambio, no, total, falta }` (solo el check propio de cada clave);
  `core/revision/progreso-grupos.ts` (`gruposProgreso(m)`, `TipoProgreso`, `GrupoProgreso`); `core/revision/progreso.service.ts`
  (`ProgresoService.grupos`, `ProgresoService.total`; los tipos `pendiente: true` cuentan por `PendienteService.enviado`).
  `public/api/spec.json`: `vista.revisado = {}` (sin marcas; se conservan `posiciones` y `pendiente`).
- **05 · `core/vista/`**: `PosicionesService` (`posiciones(clave)`, `guardar(clave, pos)`, `automatica(clave)`, `personalizada(clave)`,
  `vigentes()`; clave `hs-layout:<proyecto>/<modulo>/<vista[/diagrama]>`; precedencia localStorage > `vista.posiciones` > `null`; `{}` =
  automática; el estado es un `linkedSignal` sobre `SpecService.modelo`), `exportar.ts` (`construirSpecJson`, `textoSpecJson`) y
  `ExportarService` (`json()`, `descargar()`).
- **06 · Petición**: `api/peticion/` (`PeticionNueva { panel?, mensaje }`, `PeticionEnviada { aviso? }`, `PeticionApi.enviar` →
  `POST apiUrl('Peticion')`, el error se propaga); `core/peticion/peticion.ts` (`construirMensaje`, `contextoDe(elemento, vista)` con
  `closest('[data-ask]')`, `FUENTE_DE_VERDAD`) y `PeticionService` (`panel`, `recordarPanel`, `mensaje`, `enviar`; no recuerda nada
  si falla). El mensaje empieza por `[human-markdown] Petición de cambio desde «…»`.

### Componentes (tareas 07-27)

| Feature / carpeta | Selector (clase) | Inputs · outputs |
|---|---|---|
| `pantalla/wireframe` | `mlt-wireframe` (`Wireframe`) | `pantalla`, `mini` |
| `pantalla/wireframe-componente` | `mlt-wireframe-componente` | `componente`, `id` |
| `pantalla/tarjeta-pantalla` | `mlt-tarjeta-pantalla` | `pantalla`, `pestana`, `progreso`, `enlace` |
| `pantalla/ficha-pantalla` | `mlt-ficha-pantalla` | `pantalla` |
| `pantalla/accion-pantalla` | `mlt-accion-pantalla` | `accion` (`AccionEnPantalla`), `pantalla` |
| `pantalla/alternativa` | `mlt-alternativa` + `partesDeAlternativa()` | `paso`, `pantalla`, `caso` |
| `caso-uso/caso-arbol` | `mlt-caso-arbol` + `arbol.ts` puro | `caso` |
| `caso-uso/escenario` | `mlt-escenario` (`EscenarioFicha`) | `escenario` |
| `caso-uso/caso-pane` | `mlt-caso-pane` | `caso`, `pestana = model<'flujo'\|'escenarios'>` |
| `contexto/contexto-seccion` | `mlt-contexto-seccion` | `titulo`, `clave`, `parrafos`, `destacado`, `dolor`, `ask` |
| `regla/regla-fila` | `mlt-regla-fila` | `regla`, `conPropietario` |
| `regla/grupo-reglas` | `mlt-grupo-reglas` | `tipo` (`val\|rn\|res\|cc`), `reglas` |
| `entidad/operacion` | `mlt-operacion` (`OperacionFicha`) | `operacion`, `conEntidad`, `sinId` |
| `entidad/operacion-enlace` | `mlt-operacion-enlace` | `entidad`, `nombre` |
| `entidad/ficha-entidad` | `mlt-ficha-entidad` + `filasDeCampos()` | `entidad`, `enDiagrama` |
| `diagrama-entidad/diagrama-entidades` | `mlt-diagrama-entidades` + `aristasDeEntidades()`, `multiplicidadUml()` | `diagrama` (`DiagramaVista`) · `entidadPulsada` · `resaltar(nombre)` |
| `diagrama-pantalla/diagrama-pantallas` | `mlt-diagrama-pantallas` + `aristasDePantallas()` | `diagrama` · `pantallaPulsada` · `resaltar(id)` |
| `estado/diagrama-estados` | `mlt-diagrama-estados` + `grafo-estados.ts` | `entidad` |
| `progreso/progreso-grupo` | `mlt-progreso-grupo` + `textoProgreso()` | `grupo` (`GrupoContado`) |
| `progreso/progreso-total` | `mlt-progreso-total` | — (usa `ProgresoService` y `ExportarService`) |
| `requisito/requisito-fila` | `mlt-requisito-fila` | `requisito` |
| `actor/actor-ficha` | `mlt-actor-ficha` | `actor` (`SpecActor & { puede: string[] }`) |
| `pendiente/pendiente-item` | `mlt-pendiente-item` | `pendiente` |
| `referencia/ref-popover` | `mlt-ref-popover` | `id` · `ir` |
| `shared/common/colocacion-automatica` | `mlt-colocacion-automatica` | `clave` (se oculta si no hay posiciones personalizadas) |

- **`mlt-ref` (cambio sobre la Fase 1, tarea 26)**: ya abre `mlt-ref-popover` dentro de un `mlt-popover` con `@defer (when abierta())`
  (sin servicio, `Overlay` ni `import()` manual). Clic simple alterna; doble clic navega con `rutaDeReferencia` y cierra; el `ir` del
  popover lo cierra. Comprobado con `ngc --outDir`: en el `ref.js` no hay `import` estático de `ref-popover` (solo el `import()` del
  `@defer`). El build de desarrollo **no lo demuestra por sí solo** mientras ninguna ruta use `mlt-ref`: repetirlo en la Fase 3
  (salida del build y que `RefPopover` salga en un chunk perezoso). `ref.spec.ts` ahora usa `provideRouter([])` y espía `Router.navigate`.
- Los diagramas **no** navegan ni abren diálogos: solo emiten `entidadPulsada`/`pantallaPulsada`. Las claves de posiciones son
  `diagramas-entidades[/<nombre>]`, `diagramas-pantallas[/<nombre>]` y `estados/<entidad>`.
- **Contrato del boceto con las flechas del árbol**: `data-wf="<fila>.<columna>.<índice>"` va en un `div.c-wireframe__componente`
  envoltorio (junto con `data-destino` y el `min-height`), y `data-wf-item="<i>"` en cada `span` de `pestanas` y `menu`.
  `mlt-caso-arbol` busca `[data-wf]`/`[data-wf-item]` dentro de `mlt-tarjeta-pantalla`; el marco es `.c-wireframe`.
- **`mlt-caso-arbol`**: una sola plantilla recursiva (`ngTemplateOutlet`), sin subcomponente; mide con `afterRenderEffect` y un
  `ResizeObserver` con `requestAnimationFrame` (desconectado al destruir); flechas en un `<svg>` superpuesto. `caso-arbol.scss` solo
  lleva la rejilla de tres columnas y el `svg` absoluto. La rama gris y los conectores son de la Fase 5.
- `mlt-diagrama-estados`: `mlt-punto` no tiene input `ask`, por eso el `data-ask` de inicio y fin va en un `span` envolvente.

### Desvíos respecto a lo planificado

- **19 · `filasDeCampos`**: el nombre de una relación es el destino en minúscula inicial (plural si la cardinalidad es N), como el
  prototipo (`entidadDetalle`), y **no** «verbo/destino» como decía el texto de la tarea (que estaba mal).
- **10 · `mlt-operacion`**: el `id` va en el `mlt-tarjeta` interior; el chip del propietario de `mlt-regla-fila` pinta
  `propietarioDeRegla(regla)` sin el nombre de pantalla que añade el prototipo.
- **13 · `mlt-tarjeta-pantalla`**: el id es un `mlt-chip` y no `mlt-ref` (evita popover y ciclo de imports).
- **15 y 17 usan `<button matButton>`** (lo pedían las tareas); queda pendiente la duda de ADR-04 de la Fase 5. El número grande de
  `mlt-progreso-total` es un `mlt-texto` destacado (no hay componente de número grande; el tamaño es de la Fase 5).
- **21**: la clase es `EscenarioFicha` (el nombre `Escenario` es la interfaz del modelo). **27**: `mlt-pestanas` se enlaza con
  `[activa]` + `(activaChange)` y no con `[(activa)]` por el tipo estrecho de `pestana`.
- **25**: la rejilla del nodo siempre tiene tres columnas (el prototipo colapsaba las vacías); se afina en la Fase 5.
- **Clases BEM sin estilo** (p. ej. `c-ref-popover__*`, `c-diagrama-estados__guarda`, `c-ficha-entidad__fila--relacion`) quedan
  como ganchos para la Fase 5.
- Dos cosas vistas fuera de alcance (código de fases anteriores, **no tocadas**): `Especificacion.pantallaDelPaso(c, i)` lanza
  `TypeError` si `i > c.pasos.length`, y `huella()` con un `string` solo recorta el texto entero (el comentario dice que recorta cada línea).

## Qué documentar en la wiki

(Lo rellena `do-implementar-fase`; la Fase 6 lo escribe con `k-wiki`.) Ya sabido al planificar, para que no se pierda:

- **`arquitectura.md`**: las features con solo `componentes/` (`referencia`, `entidad`, `regla`…) hasta la Fase 3; `core/vista`
  (posiciones y exportar), `core/peticion` y `api/peticion`; `shared/common/colocacion-automatica`; `core/spec/enlaces.ts` como único
  sitio que traduce un id a su ruta; la regla de que un diagrama de una feature no guarda las posiciones él mismo, las guarda
  `PosicionesService`.
- **`ADR.md`**: el popover de referencias se carga con `@defer` dentro de `mlt-ref` (rompe el ciclo de imports; alternativa
  descartada: servicio con `import()` manual); la petición de cambio viaja como `{ panel?, mensaje }` con el texto ya construido por
  el front (alternativa descartada: que el back componga el texto); el boceto de las pantallas es un solo componente con `@switch`.
- **`glosario.md`**: **boceto / wireframe** (dibujo de baja fidelidad de una pantalla), **ficha** (la vista completa de una entidad o
  una pantalla), **operación** (lo que se puede hacer con una entidad: básicas CRUD y otras), **cobertura** (qué casos de uso,
  operaciones y reglas cubren un requisito), **colocación automática**.
- **Tema `diagrama/`** (si se escribe): cómo se usa `mlt-diagrama` con `PosicionesService` y `mlt-colocacion-automatica`.
- Cambios sobre código anterior: ver la lista del párrafo «Cambios sobre código de fases anteriores».

Añadido al implementar (la Fase 6 lo escribe con `k-wiki`):

- **`arquitectura.md`**: `core/revision` ahora también tiene el recuento (`cuenta`, `progreso-grupos.ts`, `ProgresoService`); las rutas se
  construyen siempre con `core/spec/enlaces.ts`; los booleanos de `shared/ui` usan `booleanAttribute` y los de `features/` se pasan con
  `[x]="true"`; una feature puede importar los `componentes/` de otra (ya ocurre: `pantalla` ← `referencia`, `caso-uso` ← `entidad`…).
- **`ADR.md`**: además de lo ya listado, el árbol del caso de uso es un componente propio (no usa `mlt-diagrama`) con su parte pura en
  `arbol.ts`; el contrato `data-wf` entre el boceto y las flechas; ADR-04 (botón propio) sigue sin aplicarse (`matButton` en
  `mlt-pendiente-item` y `mlt-progreso-total`): decidir en la Fase 5.
- **Qué comprobar en la Fase 3**: que el build ya incluye `RefPopover` en un chunk perezoso y sin ciclo; ver las flechas del árbol con
  layout real; `rutaDeCaso(id)` ya no genera `/flujo`.
- Cambios sobre código anterior hechos en esta fase: `shared/ui/*` y `RevisionCheck` (booleanos), `core/spec/modelo.ts`,
  `RevisionService.cuenta` y `public/api/spec.json`, y `mlt-ref` (`@defer` del popover) con su spec.
