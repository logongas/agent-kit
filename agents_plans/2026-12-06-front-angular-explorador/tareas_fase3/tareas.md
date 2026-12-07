---
description: Plan de la Fase 3 del front Angular del explorador - las 12 páginas (una por vista del menú) con sus rutas, el destacado temporal (flash), los matchers de ruta, la URL del detalle de los diagramas por queryParam y los cambios sobre la Fase 1 y 2 que necesitan; 22 tareas en 3 grupos.
---

# Fase 3 · Páginas

## Objetivo

Crear las **12 páginas** del menú (Progreso, Contexto, Requisitos, Actores, Entidades, Diagramas de entidades, Pantallas, Diagramas de
pantallas, Casos de uso, Reglas, Estados, Pendiente), cada una en `features/<f>/paginas/<f>-pagina/`, con su `<f>.routes.ts`, y
engancharlas en `app.routes.ts` como hijas de `main-layout`. Las páginas **solo colocan componentes** de las Fases 1 y 2; la lógica
que necesiten (elegir el elemento activo según la URL, agrupar, contar) va en ficheros `.ts` puros al lado de la página, con tests.

Además: el destacado temporal (`flash`) de un elemento al llegar por URL, los matchers de ruta que dejan el segmento opcional sin
recrear la página, la URL del detalle de una entidad o pantalla desde un diagrama, y los pequeños genéricos y correcciones del
código anterior que las páginas necesitan.

**Esta fase sí se prueba en navegador**, vista a vista contra el prototipo.

## Decisiones tomadas

Tomadas con el usuario en esta sesión:

- **URL del detalle de un diagrama = queryParam sobre el diagrama**: `/diagramas-entidades/<diagrama>?entidad=Cuenta` y
  `/diagramas-pantallas/<diagrama>?pantalla=P-03`. El segmento de la ruta es **siempre el nombre del diagrama** (para el completo,
  «Diagrama completo» o «Todas las entidades/pantallas»). Al cerrar el diálogo (Fase 4) se quita el queryParam y se vuelve al mismo
  diagrama. En esta fase **pulsar una caja solo navega a esa URL**: no se abre ningún diálogo, pero la caja se queda resaltada. Obliga a
  cambiar `core/spec/enlaces.ts`, `mlt-chip` y la ficha de entidad (tareas 03, 04 y 09).
- **Robot 🤖 no sale en Progreso**: la ruta `progreso` lleva `data: { robot: false }` (tarea 22). Que `main-layout` lo respete es de la
  Fase 4, cuando exista el robot.

Tomadas al planificar (se derivan de la intención y de las reglas):

- **Nombres**: la carpeta de la página es `features/<f>/paginas/<f>-pagina/` y la clase `<F>Pagina` (`RequisitoPagina`, `DiagramaEntidadPagina`…),
  sin selector ni `.scss`. El fichero de rutas es `features/<f>/paginas/<f>.routes.ts` y exporta `routes` (como pide la wiki). Las carpetas
  van en singular, las URL en plural (las de `OPCIONES_MENU`).
- **Segmentos opcionales con un solo `Route` (matchers)**: `/requisitos` y `/requisitos/:id` son **el mismo `Route`** (un `matcher`
  que acepta 0 ó 1 segmento), para que Angular **reutilice la página** al pasar de un elemento a otro y no la destruya (se conservan la
  lista, la pestaña recordada y el scroll). Con `withComponentInputBinding` el parámetro llega como `input()` (`id`, `diagrama`, `pestana`).
  Los matchers están en `core/navegacion/matchers.ts` (tarea 02).
- **Un segmento que puede ser dos cosas se resuelve con el modelo**: `/requisitos/:id` es una prioridad (`imprescindible`, `deseable`,
  `fuera-de-alcance`) o un `R-nn` (selecciona su prioridad y hace `flash` de la fila); `/reglas/:id` es un tipo (`VAL`, `RN`, `RES`, `CC`,
  `RUI`) o un id de regla (selecciona su tipo y `flash`); `/casos/:id` es un `CU-nn` o un `ESC-nn` (selecciona su caso, pestaña
  «Escenarios» y `flash`); `/pendiente/:id` hace `flash` del `S-nn`/`Q-nn`. Un id que no existe elige **el primer elemento**.
- **Sin segmento = el primer elemento** de la lista (como la primera visita al prototipo). Una clave desconocida, también el primero.
- **Pestaña de un caso de uso**: va en la URL (`/casos/CU-04` = Flujo; `/casos/CU-04/escenarios`). La página **recuerda la última pestaña
  elegida** (como `cuTab` del prototipo): los enlaces de la lista y un `/casos/CU-nn` sin pestaña usan la recordada; cambiar de pestaña
  navega con `replaceUrl: true` (no añade entrada al historial). Un `ESC-nn` fuerza «Escenarios».
- **Cabecera de página**: `<mlt-pagina>` con `<mlt-titulo [nivel]="1" …>` y la descripción **proyectada** dentro de `mlt-titulo` (permite
  `<b>`, `mlt-chip-tipo` y `mlt-ref`; nunca `innerHTML`). Los textos son los del objeto `RENDER` del prototipo, con los `<b>` en
  plantilla. La excepción de Progreso: el `h1` es `spec.m.titulo`. El `<title>` del documento lo pone la propia ruta (`title:` en cada
  `<f>.routes.ts`; el robot de la Fase 4 lo usa para el contexto).
- **Cabecera del panel** (check + título + acciones a la derecha) es un componente: `mlt-cabecera-panel` en `shared/common` (tarea 07). Lo
  usan Requisitos, Reglas, Diagramas de entidades, Diagramas de pantallas y Estados. `mlt-ficha-entidad`, `mlt-actor-ficha`,
  `mlt-ficha-pantalla` y `mlt-caso-pane` ya traen su propia cabecera.
- **Chip de tipo sin interacción**: dentro de un `<a>` (la fila de la lista) no cabe un `mlt-ref` (es un botón con popover). Para los
  chips `P-03`, `CU-04`, `VAL`… de la lista y de la descripción de Reglas se crea `mlt-chip-tipo` en `features/referencia` (tarea 06), con
  el tono por tipo que hoy está dentro de `mlt-ref`, que pasa a usarlo.
- **Posiciones de diagramas**: la fórmula de la clave (`diagramas-entidades[/<nombre>]`, `estados/<entidad>`) estaba escrita en cada
  diagrama; ahora vive en `core/vista/claves-posiciones.ts` y la usan los tres diagramas y las páginas (tarea 05).
- **`flash`**: `FlashService.destacar(id)` en `core/navegacion` (tarea 01): espera a que exista el elemento con ese `id`, hace
  `scrollIntoView({ behavior: 'smooth', block: 'center' })` y le pone la clase global `g--flash` (animación de `box-shadow` de ~1,2 s,
  en `styles/s06_global/`). Lo llaman las páginas con un `effect` cuando el elemento destacado de la URL cambia. Los `id` del DOM los
  ponen ya `mlt-requisito-fila`, `mlt-regla-fila`, `mlt-escenario`, `mlt-pendiente-item` y `mlt-caso-pane` (Fase 2).
- **Corrección de código anterior**: `Especificacion.pantallaDelPaso(c, i)` lanza `TypeError` si `i > pasos.length` (lo anotó la Fase 2 y
  no se tocó); con datos reales lo dispara una alternativa «7b» en un caso de 5 pasos. Se corrige en la tarea 08 porque el árbol del caso
  de uso lo llama.
- **Se aplaza**: los diálogos de entidad y pantalla, el robot y su diálogo (Fase 4); todo lo estético (Fase 5, incluidos los estilos de
  `g--flash` más allá de la animación mínima, el botón propio de ADR-04 y `matButton`); el script de huellas (innecesario).
  `huella()` con un `string` solo recorta el texto entero (el comentario dice que recorta cada línea): no se toca, no afecta a las páginas.

## Reglas generales de la fase

Valen para todas las tareas.

- **Convenciones del código vigente**: componentes standalone con `templateUrl`; clase en PascalCase sin sufijo `Component`; carpeta,
  `.ts`, `.html` y `.spec.ts` con el mismo nombre en kebab-case; prefijo `mlt-` (las páginas no tienen selector); `input()`/`input.required()`,
  `output()`, `model()`, `computed`, `effect`, `inject()` en campos; `readonly`; `protected readonly` para lo que usa la plantilla; control de
  flujo `@if/@for/@switch` (con `track`); `[class.x]` en vez de `ngClass`; JSDoc de una línea en español sobre la clase; comentarios y textos de
  interfaz en español; comillas simples y 2 espacios; imports **siempre relativos**. Referencia: `features/requisito/componentes/requisito-fila/`,
  `shared/common/colocacion-automatica/` y `shared/ui/layout/vista-partida/`.
- **Imports permitidos** (`agents_wiki/front/arquitectura.md`): `features/<f>` importa de `shared/`, `core/`, `api/` y de los `componentes/` de
  otra feature, **nunca de sus `paginas/`**; `shared/common` de `shared/ui`, `core/` y `api/`; `core/` de `api/` y de otro tema de `core/` si no
  hay ciclos; `shared/ui` solo de `shared/ui`.
- **Una página solo coloca componentes** (`wiki`: «Páginas»): un `.ts` que inyecta `SpecService` (`spec.m`; ya está dentro de `mlt-recurso` en
  `main-layout`, así que el modelo está cargado) y calcula con `computed` lo que enseña, y un `.html` que coloca `mlt-*`. En sus plantillas solo
  `mat-icon` y `mat-progress-bar` de Material. **Sin `.scss`**, sin `ViewEncapsulation.None`, sin `innerHTML`, sin `MatDialog`, sin colores ni
  `px` en el `.html`. Colocar se hace con `l-flex`, `l-columns`, `l-extremo` o un layout de `shared/ui/layout/`; nunca `display: flex/grid` propio.
- **Lógica de una página en un fichero puro** `paginas/<f>-pagina/<algo>.ts` (funciones sin Angular, con el `Especificacion` como argumento) y
  su `.spec.ts`: lo que decide qué elemento está activo según el parámetro, los grupos de la lista y los textos de `sub`.
- **Lista + panel** = `<mlt-vista-partida [seleccion]="…" [ask]="…">` con un `<mlt-vista-partida-item>` por elemento (`clave`, `titulo`, `sub`,
  `[enlace]`, `ask`; el progreso se proyecta con `<mlt-revision-progreso progreso [claves]="…" />` y el chip/etiqueta de tipo como contenido
  proyectado por defecto) y el panel como contenido. `seleccion` es la clave del elemento activo. Sin elementos: un `mlt-nota` «No hay nada que
  mostrar.». Referencia de la API: `shared/ui/layout/vista-partida/` y `vista-partida-item/` (su `.spec.ts` muestra el uso).
- **Las plantillas de las tareas son esquemas**, no código para pegar: el contrato (componentes, inputs, claves, textos del prototipo) es lo que vale. Un `<mlt-vista-partida-item>` dentro de `@for`
  tiene que seguir proyectándose en la lista (un único elemento raíz por iteración): comprobarlo al implementar la primera página y, si falla, **avisar** en lugar de rodearlo.
- **Enlaces siempre con `core/spec/enlaces.ts`** (`rutaDeEntidad`, `rutaDeCaso`, `rutaDeDiagrama`, `rutaDeVista`…); ningún `routerLink` con la ruta
  escrita a mano salvo `['/requisitos', clave]` y análogas de la lista de su propia vista (la clave es la de la lista, no una referencia).
- **Parámetros de ruta como `input()`**: `readonly id = input<string>();` (el nombre es el del parámetro del matcher). Con la página reutilizada, un
  parámetro que desaparece llega como `undefined`.
- **`data-ask`**: cada `mlt-vista-partida`, `mlt-vista-partida-item` y panel lleva el `ask` del prototipo (lo dice cada tarea). Los componentes de
  la Fase 2 ya ponen el suyo.
- **Tests**: los `.spec.ts` los escribe el paso de tests de `do-implementar-fase`, **no el implementador**; cada tarea dice cuáles. Los de lo anterior
  que una tarea cambia se **actualizan sin debilitarlos**. Vitest con globales. Esquema de «se crea» (zoneless):

  ```ts
  await TestBed.configureTestingModule({ imports: [X], providers: [provideRouter([]), { provide: SpecService, useValue: { m } }] }).compileComponents();
  const fixture = TestBed.createComponent(X);
  fixture.componentRef.setInput('id', 'R-01');
  await fixture.whenStable();
  expect(fixture.componentInstance).toBeTruthy();
  ```

  Una página que pinta componentes con `RevisionService`/`PendienteService`/`ProgresoService`/`PosicionesService`/`PeticionService` necesita sus falsos
  (`{ provide: X, useValue: falso }`, como `requisito-fila.spec.ts`) y un `Especificacion` construido de un `SpecJson` mínimo; nunca `HttpClient` real.
- **No hacer commits.** No tocar la wiki ni los planes. No tocar nada fuera de los ficheros de la tarea.
- **Contexto del robot**: el prototipo pone `data-ask` en lista y panel; en la Fase 4 el robot sube por el DOM con `closest('[data-ask]')`. Hay que
  mantenerlos en las plantillas.

## Tareas

- [x] 01 · flash: `FlashService` y estilo global `g--flash` → 01-flash.md · depende de: — · grupo: A
- [x] 02 · matchers de ruta con segmentos opcionales → 02-matchers.md · depende de: — · grupo: A
- [x] 03 · `mlt-chip` con `parametros` (queryParams) → 03-chip-parametros.md · depende de: — · grupo: A
- [x] 04 · enlaces del detalle y diagrama activo (`seleccion.ts`) → 04-enlaces-seleccion.md · depende de: — · grupo: A
- [x] 05 · claves de los diagramas: posiciones y progreso → 05-claves-posiciones.md · depende de: — · grupo: A
- [x] 06 · `mlt-chip-tipo` → 06-chip-tipo.md · depende de: — · grupo: A
- [x] 07 · `mlt-cabecera-panel` → 07-cabecera-panel.md · depende de: — · grupo: A
- [x] 08 · `pantallaDelPaso` robusto → 08-modelo-pantalla-del-paso.md · depende de: — · grupo: A
- [x] 10 · página Progreso → 10-progreso-pagina.md · depende de: — · grupo: A
- [x] 11 · página Contexto → 11-contexto-pagina.md · depende de: — · grupo: A
- [x] 09 · `mlt-ficha-entidad` enlaza dentro del diagrama → 09-ficha-entidad-diagrama.md · depende de: 03, 04 · grupo: B
- [x] 12 · página Requisitos → 12-requisito-pagina.md · depende de: 01, 02, 07 · grupo: B
- [x] 13 · página Actores → 13-actor-pagina.md · depende de: 02 · grupo: B
- [x] 14 · página Entidades → 14-entidad-pagina.md · depende de: 02 · grupo: B
- [x] 15 · página Diagramas de entidades → 15-diagrama-entidad-pagina.md · depende de: 02, 04, 05, 07 · grupo: B
- [x] 16 · página Pantallas → 16-pantalla-pagina.md · depende de: 02, 06 · grupo: B
- [x] 17 · página Diagramas de pantallas → 17-diagrama-pantalla-pagina.md · depende de: 02, 04, 05, 07 · grupo: B
- [x] 18 · página Casos de uso → 18-caso-uso-pagina.md · depende de: 01, 02, 06, 08 · grupo: B
- [x] 19 · página Reglas → 19-regla-pagina.md · depende de: 01, 02, 06, 07 · grupo: B
- [x] 20 · página Estados → 20-estado-pagina.md · depende de: 02, 05, 07 · grupo: B
- [x] 21 · página Pendiente → 21-pendiente-pagina.md · depende de: 01, 02 · grupo: B
- [x] 22 · rutas en `app.routes.ts` → 22-rutas.md · depende de: 10 a 21 · grupo: C

## Orden y paralelismo

- **Grupo A**: 01 a 08, 10 y 11, independientes entre sí, en paralelo (se pueden juntar en un subagente sin cambiar los ficheros de cada una, p. ej.
  01+02, 03+04, 05+06, 07+08, 10+11).
- **Grupo B** (cuando A esté terminado): 09 a 21 (salvo 10 y 11). Entre sí son independientes (cada una toca su carpeta `features/<f>/paginas/`).
- **Grupo C**: 22 (enlaza las 12 páginas; es el único que toca `app.routes.ts`).

Cambios sobre código de fases anteriores (cada uno es una tarea propia): 03 (`shared/ui` chip), 04 (`core/spec/enlaces.ts`), 05 (los tres diagramas y `claves-vista.ts`),
06 (`mlt-ref`), 08 (`core/spec/modelo.ts`) y 09 (`mlt-ficha-entidad`).

## Comprobación

Desde la raíz del repo:

- `cd front && npx ng build --configuration development` (sin avisos de dependencias circulares) y `cd front && npx ng test --watch=false`.
- **En el build, ya con rutas** (lo que la Fase 2 no pudo demostrar): que `RefPopover` salga en un **chunk perezoso** (`ng build` lista los `lazy chunk
  files`) y no en el de `Ref`; revisar `ngc` si hace falta.
- **En navegador** (`cd front && npx ng serve`), vista a vista contra `human-spec/prototipos/A-explorador.html` y las capturas
  `prototipos/capturas/A-explorador_*.png` (sin juzgar lo estético, que es de la Fase 5): cada una de las 12 rutas carga; el primer elemento está
  activo sin segmento; los enlaces entre piezas (`rutaDeReferencia`: `R-01`, `VAL-04`, `CU-02`, `ESC-11`, `P-03`, `S-01`/`Q-01`) llegan con el elemento
  correcto y `flash` (sobre todo `/requisitos/R-nn`, `/reglas/VAL-nn`, `/casos/ESC-nn`, `/pendiente/S-nn`); cambiar de elemento **no recrea** la
  página; la pestaña de casos de uso se recuerda; los diagramas se pueden arrastrar, «↺ Colocación automática» aparece y devuelve la colocación, y al
  pulsar una caja la URL pasa a `?entidad=`/`?pantalla=` y la caja queda resaltada; las flechas rojas del árbol del caso de uso salen con layout real;
  Progreso no lleva robot (aún no existe: comprobar que `data.robot === false` en la ruta).
- Ningún `.html` nuevo lleva colores ni `px`; no hay `.scss` nuevo salvo `styles/s06_global/_g-flash.scss`; los componentes nuevos reutilizan los
  genéricos de `shared/ui`.

## Cómo ha quedado

Fase implementada en **3 vueltas** (la 1 con todas las tareas; la 2 y la 3 arreglaron lo que halló la comprobación en navegador con Playwright). Build sin avisos ni
circulares, 117 ficheros y 1676 tests en verde y las 12 rutas comprobadas en Chromium contra el prototipo (carga directa, enlaces con `flash`, pestaña recordada, diagramas).
`RefPopover` sale en su propio chunk perezoso y cada página en el suyo.

### Código nuevo (rutas relativas a `front/src/app/`)

- **`core/navegacion/flash.service.ts`**: `FlashService.destacar(id: string | null | undefined): void`. Reintenta hasta 20 fotogramas, `scrollIntoView` suave, pone `g--flash`, la
  quita en el `animationend` **del propio elemento** (ignora el que burbujea de un hijo) y a los 1500 ms. Una llamada nueva cancela la anterior. Estilo en
  `styles/s06_global/_g-flash.scss` (`@keyframes g-flash`, `.g--flash`, 1,2 s, `var(--mlt-sys-color-principal-5)`).
- **`core/navegacion/matchers.ts`**: `matcherParametro(nombre): UrlMatcher` (0 ó 1 segmento) y `matcherCaso` (`id` y `pestana` `flujo|escenarios`).
- **`core/spec/seleccion.ts`**: `elegir(items, clave, claveDe)` (el primero si falta o no existe) y `diagramaActivo(m, tipo, nombre?, elemento?)`.
- **`core/spec/enlaces.ts`**: `TipoDiagrama`, `parametrosDeDetalle(tipo, elemento)` → `{ entidad }` o `{ pantalla }`; `rutaDeDiagrama(tipo, diagrama?)` lleva siempre el nombre del diagrama.
- **`core/vista/claves-posiciones.ts`**: `clavePosicionesDiagrama(tipo, diagrama)` y `clavePosicionesEstados(entidad)` (los tres diagramas los usan; el valor no cambió). En
  `core/revision/claves-vista.ts`: `clavesDeDiagrama(tipo, d)`.
- **`shared/common/cabecera-panel`** `mlt-cabecera-panel`: inputs `titulo` (requerido), `clave`, `sinTotal`, `ask`; el contenido proyectado va a la derecha.
- **`features/referencia/componentes/chip-tipo`** `mlt-chip-tipo` (`tipo` requerido, contenido por defecto el tipo) y `tonoDeTipo(tipo)`; `mlt-ref` lo usa.
- **Páginas**: `features/<f>/paginas/<f>-pagina/` (sin selector ni `.scss`; clase `<F>Pagina`) y `features/<f>/paginas/<f>.routes.ts` (exporta `routes`, una sola `Route` con `matcher`
  y `title`; `loadComponent`). `app.routes.ts` carga las 12 con `loadChildren` como hijas de `main-layout`; `progreso` lleva `data: { robot: false }`.

| Ruta | Página | Inputs de ruta | Lógica pura al lado |
|---|---|---|---|
| `progreso` | `ProgresoPagina` | — | — |
| `contexto` | `ContextoPagina` | — | — |
| `requisitos[/:id]` | `RequisitoPagina` | `id` (prioridad o `R-nn`) | `prioridades.ts` (`gruposDePrioridad`, `resolverPrioridad`) |
| `actores[/:nombre]` | `ActorPagina` | `nombre` | `resumen-actor.ts` |
| `entidades[/:nombre]` | `EntidadPagina` | `nombre` | `resumen-entidad.ts` |
| `diagramas-entidades[/:diagrama]` | `DiagramaEntidadPagina` | `diagrama`, `entidad` (queryParam) | — |
| `pantallas[/:id]` | `PantallaPagina` | `id` | `resumen-pantalla.ts` |
| `diagramas-pantallas[/:diagrama]` | `DiagramaPantallaPagina` | `diagrama`, `pantalla` (queryParam) | — |
| `casos[/:id[/flujo\|escenarios]]` | `CasoUsoPagina` | `id` (`CU-nn` o `ESC-nn`), `pestana` | `resolver-caso.ts` (`resolverCaso`, `resumenDeCaso`) |
| `reglas[/:id]` | `ReglaPagina` | `id` (tipo o id de regla) | `tipos-regla.ts` (`gruposDeReglas`, `resolverGrupoRegla`) |
| `estados[/:entidad]` | `EstadoPagina` | `entidad` | `resumen-estados.ts` |
| `pendiente[/:id]` | `PendientePagina` | `id` | — |

Títulos de documento (`title:`): «Progreso», «Contexto», «Requisitos», «Actores», «Entidades», «Diagramas de entidades», «Pantallas», «Diagramas de pantallas», «Casos de uso»,
«Reglas y validaciones», «Estados», «Pendiente de decidir».

Comportamiento: `FlashService.destacar` lo llaman con un `effect` Requisitos (`R-nn`), Reglas (id de regla), Casos de uso (`ESC-nn`) y Pendiente. Los diagramas de entidades y de
pantallas navegan con `router.navigate(rutaDeDiagrama(...), { queryParams: parametrosDeDetalle(...) })` al pulsar una caja y la resaltan con `resaltar(entidad|pantalla)`. Casos de uso
recuerda la última pestaña y cambiar de pestaña navega con `replaceUrl: true`.

### Cambios sobre código de fases anteriores

- **`mlt-chip`**: nuevo input `parametros` (queryParams del enlace).
- **`mlt-ficha-entidad`**: `enDiagrama` pasa a `diagrama: string | null` (nombre del diagrama de origen); `filasDeCampos(m, e, diagrama)` y `FilaCampo.tipoParametros`.
- **`pantallaDelPaso`** (`core/spec/modelo.ts`): ya no lanza con `i > pasos.length` (limita el recorrido; `i < 0` como 0).
- **Los tres diagramas** usan los helpers de `claves-posiciones.ts`; `mlt-ref` usa `tonoDeTipo`.
- **`mlt-operacion`**: «Puede enviar: nada — nota» cuando no hay campos y sí nota (como el prototipo).
- **`caso-arbol`, `caso-pane`, `escenario`**: `track $index` en las listas de referencias (aviso `NG0956`).
- **`mlt-diagrama`**: el escenario centrado ya no se desplaza al crecer al arrastrar (`anclaje` como `linkedSignal` sobre los ids de los nodos y `margenIzquierdo`, enlazado con
  `[style.margin-left.px]`); se reinicia al cambiar de diagrama y con «Colocación automática».
- **`index.html`**: `<mlt-root>` pasaba a `<mlt-app>` (el selector de `app.ts`; la app arrancaba en blanco desde la Fase 0).
- **`main-layout.html`**: `<router-outlet />` y `<mlt-menu-lateral />` van dentro de `@if (spec.modelo())`: lo proyectado con `ng-content` se crea aunque `mlt-cargando` no lo enseñe y las
  páginas leían `spec.m` antes de cargar la spec.

### Desvíos respecto a lo planificado

- `mlt-vista-partida-item` está en `shared/ui/componentes/vista-partida-item/` (no en `layout/`). La proyección dentro de `@for` funciona sin rodeos.
- `mlt-cabecera-panel`: Requisitos pone el `data-ask` en el `div` envolvente del panel (cubre también las filas), no en la cabecera. Estados añade `[ask]` a la cabecera.
- Requisitos y Reglas usan un `computed` `idsPorGrupo`/`idsDe` para las claves de progreso en vez de llamar a un método en la plantilla (evita crear un array nuevo en cada detección de cambios).
- `claves-vista.spec.ts` no existía y se creó (con los tests de `clavesDeDiagrama`).
- Las páginas de diagramas y la de Estados no tienen `.ts` puro propio: la lógica ya vive en `core/spec/seleccion.ts` y `core/vista/claves-posiciones.ts`.

### Pendiente para fases posteriores (visto en navegador)

- **Fase 4**: `main-layout` aún no lee `data.robot`; los diálogos de entidad y pantalla aún no existen (la URL `?entidad=`/`?pantalla=` ya está y la caja se resalta).
- **Fase 5 (estético)**: sin estilos la app se ve casi cruda; el chip `P-nn` de la lista de Pantallas va detrás del título (en el prototipo, delante); las flechas rojas del árbol de casos
  de uso tienen `stroke: none` hasta que haya SCSS; el `ask` de los items de los diagramas es `diagrama X` y el prototipo usa `diagrama «X»`; el contador del menú lateral sale pegado
  al total («0/596»).
- Tras arrastrar, el escenario de un diagrama queda anclado y no se recentra si se redimensiona la ventana hasta pulsar «Colocación automática».
- `public/api/spec.json` trae posiciones guardadas en «Cuentas y transferencias» y en Estados, así que «↺ Colocación automática» ya se ve al cargar.
- Observaciones sin tocar: `huella()` con un `string` recorta el texto entero; el prototipo agrupa «Datos» y «Casos de uso» y su botón se llama «Exportar revisado.json» (la app usa los grupos de la spec actual y «Exportar spec.json»).

## Qué documentar en la wiki

(Lo rellena `do-implementar-fase`; la Fase 6 lo escribe con `k-wiki`.) Ya sabido al planificar, para que no se pierda:

- **`arquitectura.md`**: las páginas (`features/<f>/paginas/<f>-pagina/` + `<f>.routes.ts`) y cómo se enganchan en `app.routes.ts` (las 12 hijas de
  `main-layout`, `progreso` con `data: { robot: false }`); `core/navegacion/` (`FlashService`, matchers); la regla de que una página guarda la lógica en
  un `.ts` puro al lado; `mlt-cabecera-panel` en `shared/common`; `mlt-chip-tipo` en `features/referencia`; `core/vista/claves-posiciones.ts`.
- **`ADR.md`**: el detalle de un diagrama va por queryParam (`?entidad=`, `?pantalla=`) y el segmento es el diagrama (alternativas descartadas: un solo
  segmento ambiguo como el prototipo; ruta hija); los segmentos opcionales se resuelven con un `matcher` para reutilizar la página (alternativa
  descartada: dos `Route` con la misma página, que la destruyen al cambiar de elemento).
- **`glosario.md`**: **flash** (destacado temporal de un elemento al llegar por URL), **vista partida** (lista a la izquierda y panel a la derecha),
  **detalle** (la ficha de una entidad o pantalla abierta desde un diagrama).
- **Tema `diagrama/`** (si se escribe): la URL del detalle y el resaltado.
- Cambios sobre código anterior: ver el párrafo «Cambios sobre código de fases anteriores».

### Añadido tras implementar

- **Comprobación en navegador**: para las fases 3 a 6 se usa Playwright (`playwright-core` en un directorio fuera del repo y el Chromium del sistema, headless con `--no-sandbox`).
- **`ADR.md`**: lo proyectado con `ng-content` se instancia aunque el componente no lo muestre; por eso `main-layout` envuelve `<router-outlet />` y el menú en `@if (spec.modelo())`.
  Las páginas no toleran spec nula (`SpecService.m` lanza).
- **`arquitectura.md`**: `mlt-diagrama` ancla el escenario centrado mientras haya posiciones personalizadas (no se mueve al crecer al arrastrar); `mlt-vista-partida-item` vive en
  `shared/ui/componentes/`; la lista de «Cambios sobre código de fases anteriores» de arriba.
- **`front/ADR.md` o convenciones**: el `track` de un `@for` de referencias usa `$index` cuando el valor puede repetirse o se reutiliza.
