---
description: Plan de la Fase 1 del front Angular del explorador - componentes genéricos de shared/ui (diagrama, diálogo, átomos como chip, contador y check, tarjeta, progreso, popover, layouts…) y la feature referencia (ref y texto-enlazado), con decisiones, reglas, 16 tareas por grupos y comprobación.
---

# Fase 1 · Componentes de `shared` y de `referencia`

## Objetivo

Crear **todos los componentes genéricos** que luego usan las features de la Fase 2 y las páginas de la Fase 3, y los dos componentes
que pintan referencias dentro de un texto (`mlt-ref`, `mlt-texto-enlazado`). Se hizo un **inventario de los patrones visuales
repetidos del prototipo** (chips con distinto color, contadores, checks, cabeceras de sección, filas etiqueta-valor, llamadas con
borde, barra y rueda de progreso, tarjetas, rejillas, popover, botón circular, campo de edición, listas partidas, fichas a dos
columnas…) para que cada patrón sea **un componente que solo cambia de variante**, y no una copia por feature.

El componente más complejo es `mlt-diagrama` (port de `layeredGraph()` de `hs-core.js`), con su parte pura en `diagrama-layout.ts`
**con tests**.

Sin páginas, sin rutas y sin navegador: todavía no hay vistas donde probar nada.

## Decisiones tomadas

Tomadas con el usuario en esta sesión:

- **`ref`, `texto-enlazado` y (en la Fase 2) `ref-popover` viven en la feature `features/referencia/componentes/`**, no en
  `shared/common`. Motivo: el popover de una pantalla necesita el wireframe (`features/pantalla`) y `shared/common` no puede
  importar de `features/`. Para no crear un ciclo de imports `referencia → pantalla → referencia`, en la Fase 2 `ref` abrirá el
  popover con un servicio que carga `ref-popover` con `import()` perezoso. **En esta fase no hay popover**: `ref` solo emite
  `pulsada`. `shared/common` no recibe ningún componente nuevo.
- **`mlt-diagrama` lleva un `diagrama.scss` solo estructural** (cajas absolutas, SVG superpuesto, `pointer-events`, cursor de
  arrastre; sin colores ni tipografía). Las posiciones y medidas dinámicas van con `[style.*]`. La estética es de la Fase 5.
- **`mlt-pestanas` va sobre `mat-tab-nav-bar`** (pestañas subrayadas como el prototipo).

Tomadas al planificar (se derivan de la intención y de las reglas de arquitectura):

- **Nombres de features** (cierra la duda de `tareas.md` y de la Fase 2): `referencia`, `diagrama-entidad`, `diagrama-pantalla`.
- **`mlt-diagrama` no toca `localStorage` ni `core/`** (vive en `shared/ui`). Se elimina la opción `claveLayout`: el diagrama
  recibe `posicionesGuardadas` y emite `posicionesCambiadas`; guardar y leer es del servicio de posiciones de la Fase 2.
  `posicionesGuardadas` vacío o `null` = colocación automática.
- **Cajas y etiquetas por plantilla**: la caja de cada nodo se proyecta con `<ng-template #caja let-id>`; las etiquetas de las
  aristas se pintan como texto, o con una plantilla opcional `<ng-template #etiqueta let-texto>` (la usarán los estados con
  `texto-enlazado`). Nada de `innerHTML`.
- **El SVG y las cajas se pintan con plantilla de Angular** (`@for` sobre las rutas calculadas), no creando DOM a mano.
- **Sin `getTotalLength` ni `getPointAtLength`** (jsdom no los tiene): la posición de las etiquetas y de las multiplicidades se
  calcula en `diagrama-layout.ts` muestreando la ruta, para poder testearla.
- **`vista-partida` es por proyección de contenido**: la página pone un `mlt-vista-partida-item` por elemento y el panel. El
  progreso de revisado (`mlt-revision-progreso`, de `shared/common`) llega proyectado dentro del item, porque `shared/ui` no
  puede importar de `shared/common`.
- **`mlt-columna` admite una plantilla de celda** (`<ng-template let-fila>`), porque la tabla de campos de la ficha de entidad
  tiene celdas con contenido propio (tipo enlazado a estados, notas con referencias). `mlt-tabla` va en `mat-card` salvo
  `[conTarjeta]="false"`.
- **`data-ask`**: no existe aún en el código (el robot es de la Fase 4). Los componentes genéricos no lo ponen por su cuenta;
  `vista-partida` y `vista-partida-item` aceptan un input opcional `ask` que se vuelca en `[attr.data-ask]`.
- **Un solo tipo `Tono`** (`shared/ui/tono.ts`: `'neutro' | 'acento' | 'peligro' | 'exito' | 'aviso' | 'oscuro'`) para todo lo que
  cambia de color (chip, contador, punto, tarjeta, llamada, aviso, barra). En la Fase 5 cada tono se traduce a los colores
  semánticos del sistema (`principal`, `peligroso`, `correcto`, `aviso`…). El prototipo tiene el verde y el ámbar escritos a mano;
  los tokens `correcto` y `aviso` ya existen.
- **`mlt-ref` es un `mlt-chip`** con el mapa tipo → tono (tarea 08); **`mlt-chip-boton` no existe**: el chip clicable o con enlace es
  `mlt-chip`. **`mlt-revision-check` y `mlt-revision-progreso`** (Fase 0) se refactorizan para usar `mlt-check` y `mlt-contador`
  (tarea 16; mismo API).
- **`mlt-vista-partida` es un layout** (`shared/ui/layout/`, con `.scss` solo posicional: rejilla, `sticky`, apilado en pantalla
  estrecha); los layouts `mlt-dos-paneles` y `mlt-rejilla` también (`layout.md` de la wiki).
- **Salen de la Fase 2** (y esta fase los hace): la barra de progreso total y la rueda de progreso, que comparten el color de rojo a
  verde según lo hecho (decisión del usuario: la barra no usa los tres tramos verde/naranja/gris del prototipo). La Fase 2 solo hará
  `mlt-progreso-grupo` y «Exportar spec.json». El popover genérico (`mlt-popover`), el botón circular (`mlt-boton-flotante`, el botón
  del agente) y el campo de edición (`mlt-campo-edicion`) también se hacen aquí y los usarán la Fase 2 (`ref-popover`, `pendiente-item`)
  y la 4 (robot, `dialogo-peticion`).
- **Se quedan en su feature (un solo uso o dominio)**: el árbol del caso de uso (`mlt-caso-arbol`), el wireframe, las cajas de los
  diagramas, `RuleRow`, `RuleGroup`, `ActionBlock`, las fichas y `mlt-pendiente-item`.
- **Material (ADR-01)**: `mlt-chip`, `mlt-contador`, `mlt-check`, etc. son HTML propio porque Material no tiene nada equivalente
  (`mat-chip` es de 32 px y con semántica de selección; `mat-badge` va pegado a un icono). `mlt-popover` sí se apoya en
  `cdk/overlay`, y `mlt-pestanas`, `mlt-tabla`, `mlt-tarjeta` y `mlt-campo-edicion` en Material.
- **Las líneas del prototipo son aproximadas**: los análisis que se hicieron no coinciden del todo entre sí. En cada tarea, localizar
  por el nombre de la clase CSS o de la función y no fiarse de la línea.
- **`mlt-dialogo` copia la plantilla de la wiki tal cual**, incluido su `dialogo.scss` (es la excepción a «sin `.scss`»:
  está en la wiki y no se modifica). `_dialog.scss` ya existe en `styles/s02_vendor/material/` y está en su `@forward`: no se
  toca.

## Reglas generales de la fase

Valen para todas las tareas.

- **Convenciones del código vigente**: componentes standalone con `templateUrl`; clase en PascalCase sin sufijo `Component`;
  carpeta, `.ts`, `.html` y `.spec.ts` con el mismo nombre en kebab-case; prefijo `mlt-`; `input()`/`input.required()`,
  `output()`, `model()`, `computed`, `inject()` en campos; `readonly`; `protected readonly` para lo que usa la plantilla;
  control de flujo `@if/@for/@switch` (con `track`); `[class.x]` en vez de `ngClass`; JSDoc de una línea en español sobre la
  clase; comentarios y textos de interfaz en español; comillas simples y 2 espacios. Referencia: `shared/ui/componentes/cargando/`
  y `shared/common/revision-check/`.
- **Imports permitidos** (`agents_wiki/front/arquitectura.md`): `shared/ui` solo importa de `shared/ui` (más Angular, Material y
  CDK); nunca de `api/`, `core/` ni `features/`. `features/referencia` puede importar de `core/spec` y de `shared/`. Nota: la
  tabla de `arquitectura.md` no lista `core/` entre lo que puede importar `features/`; es un hueco de la wiki que se corrige en
  la Fase 6, y aquí se asume que sí puede.
- **Sin `.scss` propio**, salvo: `diagrama.scss` (estructural), `dialogo.scss` (plantilla de la wiki) y los `.scss` **posicionales**
  de los layouts de `shared/ui/layout/` (`vista-partida`, `dos-paneles`, `rejilla`; solo posición y tamaño, nunca colores ni fuentes).
  No tocar `src/styles/`.
- **BEM `c-*`** en las plantillas (`c-<componente>`, `c-<componente>__elemento`, `c-<componente>--modificador`), aunque aún no
  tengan estilos.
- **Nada de `innerHTML`**, ni `ViewEncapsulation.None` salvo el de `mlt-dialogo` (viene en la plantilla).
- **Iconos**: `<mat-icon>nombre</mat-icon>` (Material Symbols ya registrado).
- **No tocar**: `api/`, `core/`, `app.routes.ts`, `styles/`, la wiki ni los planes; de `shared/common/` solo lo que dice la tarea 16.
  No hacer commits.
- **Tonos**: todo lo que cambia de color recibe un input `tono = input<Tono>(…)` y pone la clase `c-<componente>--<tono>`; nunca un
  color ni una clase de color concreta.
- **Layouts**: para colocar se usa `l-flex`, `l-columns` y `l-extremo` en la plantilla (cubren casi todo el flex del prototipo); un
  componente de `shared/ui/layout/` solo si la colocación es compleja y se repite (ver tarea 15). Un componente nunca escribe su
  propio `display: flex/grid` solo para colocar a sus hijos si `l-*` lo resuelve.
- **Variantes, no copias**: antes de escribir HTML propio para una etiqueta, un contador, un check, un bloque con borde o una fila
  etiqueta-valor, usar el componente genérico correspondiente de esta fase.
- **Lo que se aplaza**: popover de referencias, wireframe, servicio de posiciones, páginas, diálogos concretos, robot y todo lo
  estético.
- **Los `.spec.ts` los escribe el paso de tests de `do-implementar-fase`**, no el implementador; cada tarea dice cuáles. Ningún
  componente de esta fase inyecta `SpecService`, así que no hacen falta `provideHttpClient` ni `provideRouter` salvo que se
  diga.
- Los tests usan Vitest con globales (`describe`, `it`, `expect`, `vi`), sin importarlos. Esquema de «se crea» (la app es
  zoneless):

  ```ts
  await TestBed.configureTestingModule({ imports: [X] }).compileComponents();
  const fixture = TestBed.createComponent(X);
  fixture.componentRef.setInput('entrada', valor);
  await fixture.whenStable();
  expect(fixture.componentInstance).toBeTruthy();
  ```

## Tareas

**Paso 0 (lo hace el orquestador antes del grupo A, no es una tarea):** crear `front/src/app/shared/ui/tono.ts` con exactamente

```ts
/** Tono de color de los componentes genéricos; cada tono se traduce a colores del sistema en la Fase 5. */
export type Tono = 'neutro' | 'acento' | 'peligro' | 'exito' | 'aviso' | 'oscuro';
```

- [x] 01 · diagrama-layout (parte pura, con tests) → 01-diagrama-layout.md · depende de: — · grupo: A
- [x] 03 · dialogo → 03-dialogo.md · depende de: — · grupo: A
- [x] 04 · vista-partida (layout) y vista-partida-item → 04-vista-partida.md · depende de: — · grupo: A
- [x] 05 · tarjeta (ampliada), titulo y texto → 05-tarjeta-titulo-texto.md · depende de: — · grupo: A
- [x] 06 · aviso, nota y mensajes → 06-aviso-nota-mensajes.md · depende de: — · grupo: A
- [x] 07 · pestanas, tabla y columna → 07-pestanas-tabla.md · depende de: — · grupo: A
- [x] 09 · chip, contador y punto → 09-chip-contador-punto.md · depende de: — · grupo: A
- [x] 10 · check → 10-check.md · depende de: — · grupo: A
- [x] 11 · etiqueta-seccion, fila-dato y llamada → 11-seccion-fila-llamada.md · depende de: — · grupo: A
- [x] 12 · progreso barra y rueda (mismo degradado rojo → verde) → 12-progreso.md · depende de: — · grupo: A
- [x] 13 · popover → 13-popover.md · depende de: — · grupo: A
- [x] 14 · boton-flotante y campo-edicion → 14-boton-flotante-campo.md · depende de: — · grupo: A
- [x] 15 · layouts pagina, dos-paneles y rejilla → 15-layouts.md · depende de: — · grupo: A
- [x] 02 · diagrama (componente) → 02-diagrama.md · depende de: 01 · grupo: B
- [x] 08 · referencia: ref y texto-enlazado → 08-referencia.md · depende de: 09 · grupo: B
- [x] 16 · refactor de revision-check y revision-progreso → 16-revision-refactor.md · depende de: 09, 10 · grupo: B

(La numeración sigue el orden en que se pensaron las tareas, no el de ejecución.)

## Orden y paralelismo

- **Grupo A**: 13 tareas independientes entre sí, en paralelo. Son muchas y casi todas pequeñas: el orquestador puede lanzarlas en
  tandas o juntar varias en un subagente (por ejemplo 05+06, 09+10+11, 13+14+15) sin cambiar los ficheros que toca cada una.
- **Grupo B** (cuando el grupo A esté terminado): 02 (usa la 01), 08 (usa `mlt-chip`) y 16 (usa `mlt-check` y
  `mlt-contador`). Entre sí son independientes.

## Para fases posteriores

Decisiones del usuario que `do-planificar-siguiente-fase` debe recoger:

- **Cualquier fase puede crear, ampliar o corregir código de las fases anteriores**: componentes de `shared/` y de las features,
  páginas, diálogos, servicios, rutas o tests. Las fases no son compartimentos: esta fase no pretende ser exhaustiva y lo que se
  haga después puede mostrar que algo anterior se quedó corto o estaba mal. Reglas:
  - Si aparece un patrón repetido sin componente (un chip, una fila, un layout con columnas fijas…), se crea como **componente
    genérico con variantes**, no como copia local.
  - Si algo ya hecho no encaja (falta un input, un modificador o un `output`, o hay un fallo), **se corrige o se amplía donde está**,
    sin duplicarlo en la fase nueva ni rodearlo con un parche.
  - Cada cambio sobre código anterior es **una tarea propia** en `tareas_faseN/` (con sus tests, que se actualizan, nunca se
    debilitan), porque `do-implementar-fase` limita a cada subagente a los ficheros de su tarea. El planificador la deduce de lo que
    dicen las secciones «Cómo ha quedado» de las fases anteriores.
  - Se anota en «Cómo ha quedado» (con el porqué) y en «Qué documentar en la wiki» de la fase que lo hace, para que la Fase 6 no
    documente lo viejo.
  - Los tests de lo anterior deben seguir en verde: la comprobación de cada fase es el `ng build` y el `ng test` de todo el front.
- **El robot 🤖 no aparece en la vista Progreso** (`/progreso`): no es contenido de la spec, no hay nada que preguntarle. En el
  prototipo sí sale (el botón fijo se ve en las capturas `A-explorador_progreso*.png`); aquí **no se copia**. Propuesta para la
  Fase 3 (rutas) y la Fase 4 (robot en `main-layout`): la ruta `progreso` lleva `data: { robot: false }` y `main-layout` solo
  pinta el robot si la ruta activa no lo desactiva. El resto de vistas (Contexto, Requisitos… Pendiente) sí lo llevan. El botón
  en sí es `mlt-boton-flotante` (tarea 14), que no sabe nada de esto.

## Comprobación

Desde la raíz del repo:

- `cd front && npx ng build --configuration development`
- `cd front && npx ng test --watch=false`

Sin navegador en esta fase (todavía no hay vistas). El aspecto del diagrama se compara con el prototipo en la Fase 3.

Además: ningún fichero de `shared/ui/` importa de `core/`, `api/`, `features/` ni de `shared/common/`; no hay `innerHTML`; los `.scss`
nuevos son solo los permitidos en las reglas; ningún componente nuevo escribe un color ni un `px` en el `.html`.

## Cómo ha quedado

Resultado: 2 vueltas (la 1 con un KO menor de BEM en la tarea 12, arreglado en la 2), `ng build` limpio y `ng test`: 34 ficheros,
451 tests en verde. Sin navegador (la fase no lo lleva). Rutas bajo `front/src/app/`; `shared/ui/tono.ts` (`Tono`) y
`shared/ui/progreso-color.ts` (`colorProgreso(valor, total)` → `{trazo, pista}` en `hsl`, de rojo a verde) son compartidos.

**`shared/ui/componentes/`** (todos con `.spec.ts`; sin `.scss` salvo `diagrama` y `dialogo`)

- `diagrama/`: `diagrama-layout.ts` (TS puro: `calcularDiagrama({ids, aristas, medidas, guardadas?, opciones?, medirEtiqueta?})` →
  `{pos, rutas, huecos, ancho, alto, custom}`, más `calcularProfundidad`, `agruparCapas`, `calcularHuecos`, `colocarCapas`,
  `relacionCajas`, `elegirRutas`, `repartirPuertos`, `trazarRuta`, `puntoEnRuta`, `posicionEtiquetas`, `calcularResaltado`,
  `calcularZoom`, `moverCaja`, `normalizarPosiciones`, `direccionAutoScroll`…) y `mlt-diagrama` (`Diagrama`):
  inputs `nodos` (req.), `aristas`, `vertical`, `longest`, `directional`, `backBelow`, `fitLabels`, `draggable`, `arrows`, `ajustar`,
  `colGap` 90, `rowGap` 28, `pad`, `roots`, `posicionesGuardadas` (`null`/`{}` = colocación automática), `ask`; outputs
  `posicionesCambiadas`, `nodoPulsado`, `nodoSobre`; método `resaltar(id|null)` y signal `personalizado`; plantillas
  `<ng-template #caja let-id>` (obligatoria) y `#etiqueta let-texto` (opcional). Volver a la colocación automática = pasar `{}`.
- `dialogo/` (`mlt-dialogo`, input `titulo`; `ConfiguracionDialogo`; copia literal de la plantilla de la wiki).
- `tarjeta/` (`mlt-tarjeta`: `titulo`, `icono`, `plegable`, `plegada` (model), `borde` ninguno|izquierdo|superior, `tono`, `discontinua`,
  `pulsable`, `ask`; ranuras `[inicio]`, `[acciones]`), `titulo/` (`nivel` 1|2, `titulo`, `icono`, `descripcion`), `texto/` (`destacado`),
  `nota/`, `aviso/` (`tono`, `role=alert` solo con `peligro`), `mensajes/` (`mensajes: string[]`).
- `pestanas/` (`mlt-pestanas`: `pestanas` `{id,titulo,contador?}[]`, `activa` model; sobre `mat-tab-nav-bar`), `tabla/` (`Tabla<T>`:
  `datos`, `conTarjeta`, `pulsable`, `claseFila`, output `filaPulsada`), `columna/` (`campo`, `titulo`, `destacada`, `numerica`,
  plantilla de celda `contentChild(TemplateRef)`).
- `chip/` (`mlt-chip`: `tono`, `mono`, `forma`, `tamano`, `invertido`, `tachado`, `iconoFinal`, `titulo`, `enlace`, `pulsable`, `ask`;
  `<a>`/`<button>`/`<span>`), `contador/` (`valor`, `tono`, `forma`, `invertido`, `titulo`), `punto/`, `check/` (`estado`
  no|ok|cambio, `titulo`, `deshabilitado`, `automatico`, `ask`; output `alternado: MouseEvent`; `EstadoCheck`),
  `etiqueta-seccion/` (`tono`, `nota`, `icono`, `como` h3|h4|p), `fila-dato/` (`etiqueta`, `anchoEtiqueta`, `mono`, ranura `[extra]`),
  `llamada/` (`tono`, `cita`, `prefijo`, `mono`, `discontinua`).
- `progreso-barra/` (`valor`, `total`, `alto` normal|grande, `titulo`) y `progreso-rueda/` (`valor`, `total`, `tamano`, `titulo`; el centro
  se puede sustituir proyectando contenido).
- `popover/` (`mlt-popover`: `ancla` req. `HTMLElement|null`, `posicion` abajo|arriba, `titulo`, `abierto` model; sobre
  `CdkConnectedOverlay`), `boton-flotante/` (`etiqueta` req., `icono`, `posicion` en-linea|fija, `tamano`, `activo`, `deshabilitado`,
  `ask`), `campo-edicion/` (`etiqueta` req., `tipo` texto|area, `filas`, `marcador`, `deshabilitado`, `ask`, `valor` model; output
  `enviar` con Ctrl/Cmd+Enter en área).
- `vista-partida-item/` (`clave`, `titulo`, `enlace` req.; `sub`, `ask`; ranura `[progreso]`; solo dentro de `mlt-vista-partida`).

**`shared/ui/layout/`** (`.scss` solo posicional): `vista-partida/` (`seleccion`, `ask`), `pagina/` (`ancho` completo|limitado,
`separacion`), `dos-paneles/` (ranuras `[izquierda]` y `[derecha]`, `separacion`, `ask`), `rejilla/` (`anchoMinimo`, `separacion`).

**`features/referencia/componentes/`**: `mlt-ref` (input `id`; output `pulsada: RefPulsada = {id, elemento, doble}`; es un `mlt-chip`
con tono: RN acento, VAL peligro, resto neutro; hace `preventDefault`/`stopPropagation`) y `mlt-texto-enlazado` (input `texto`).

**`shared/common/`**: `mlt-revision-check` y `mlt-revision-progreso` refactorizados sobre `mlt-check` y `mlt-contador` con el mismo API
(la clase `c-revision-progreso` ya no existe: la sustituye `c-contador--exito|neutro`).

**Desvíos respecto a lo planificado (y porqué)**

- **Booleanos como atributo suelto**: `Tabla`/`Columna` usan `booleanAttribute`; `Chip`, `Tarjeta` y el resto **no**, así que hay que
  escribir `[mono]="true"`, `[pulsable]="true"`. Inconsistente: candidato a unificar en la Fase 2 (tarea propia sobre `shared/ui`).
- `Tabla` es genérica (`Tabla<T>`) para tipar `filaPulsada`/`claseFila` sin importar modelos. `mlt-columna` usa `numerica` (la wiki dice `numerico`).
- `diagrama-layout.ts`: `posicionEtiquetas` devuelve además `lateral`; el −3 px de las multiplicidades se aplica siempre (como el
  prototipo); el muestreo de curvas (24 tramos) difiere ligeramente del cálculo con cuerdas de 1 px del prototipo.
- `mlt-diagrama`: etiquetas invisibles de medida con `fitLabels`/`vertical`; el contenedor queda oculto hasta la primera medición; su
  `.scss` incluye `stroke/fill: currentColor` en rutas y flechas (si no, no se verían). El resaltado solo pone clases: se ve en la Fase 5.
- `mlt-progreso-rueda`: el centro es un `<span>` junto al `<svg>`, no un `<text>` (para poder proyectarlo); la Fase 5 lo superpone con
  CSS. Los tamaños (76 px / 10-14 px) no están: solo `--grande`. Los colores `hsl` van en línea (`[style.*]`, `[attr.stroke]`).
- Layouts: sus `.scss` usan `:host` (encapsulación emulada) en vez de `.l-*`; los anchos (`--pagina-ancho-maximo` 1100 px, anchos
  de la rejilla 180/260/360 px) los fijó el implementador porque la tarea no daba cifras: revisar en la Fase 5. `vista-partida` apila a
  900 px literales (un `@media` no admite `var()`), distinto de los breakpoints de `u.$breakpoints`.
- `chip`, `etiqueta-seccion` y `llamada` sacan su contenido con `ngTemplateOutlet` (un `<ng-content>` repetido en ramas `@if` solo
  recibe contenido en la última). `etiqueta-seccion` importa `MatIcon`.
- `texto-enlazado` usa `@if/@else if` y no `@switch`.
- `mlt-revision-check` lleva `c-revision-check` en el host; `alternar` recibe `MouseEvent`.

**Cosas a corregir fuera de esta fase**

- `front/src/styles/s02_vendor/material/_dialog.scss` usa `--mlt-sys-border-radius-6` y la plantilla de la wiki `border-radius-4`: decidir cuál vale
  (no se tocó).
- `Punto` es a la vez la clase de `mlt-punto` y una interfaz de `diagrama-layout.ts`: alias si se importan juntas.
- `tabla.html` usa `*ngTemplateOutlet` y los demás `[ngTemplateOutlet]` (solo estilo).
- La Fase 5 decide si deja `fill/stroke: currentColor` en `diagrama.scss` y cómo pasa los `hsl` de progreso al sistema de diseño.

## Qué documentar en la wiki

Ya sabido al planificar (lo que haya que documentar, se escribe en la Fase 6 con `k-wiki`; `do-implementar-fase` conserva esta
lista, la corrige con lo que haya cambiado de verdad y añade lo que falte):

**`agents_wiki/front/arquitectura.md`**

- Tabla «Quién usa a quién»: añadir `core/` a lo que puede importar `features/` (hoy no está y el código ya lo hace). Añadir la
  regla de que dentro de `core/` un tema puede usar a otro si no hay ciclos (`core/revision` usa `core/spec`).
- Árbol y apartado `features/`: una feature puede no ser una opción del menú ni tener `paginas/` (caso `features/referencia`, solo
  con `componentes/`). Decir qué hay en ella y por qué no está en `shared/common` (ADR nuevo, ver abajo).
- Tabla de `shared/ui/componentes`: añadir los componentes genéricos nuevos y qué aportan (`mlt-diagrama`, `mlt-chip`, `mlt-contador`,
  `mlt-punto`, `mlt-check`, `mlt-etiqueta-seccion`, `mlt-fila-dato`, `mlt-llamada`, `mlt-progreso-barra`, `mlt-progreso-rueda`,
  `mlt-popover`, `mlt-boton-flotante`, `mlt-campo-edicion`, `mlt-pestanas`, `mlt-aviso`, `mlt-nota`, `mlt-vista-partida-item`) y
  corregir las filas de `mlt-tabla` (`conTarjeta`, `mlt-columna` con plantilla de celda) y `mlt-tarjeta` (borde de tono, pulsable).
  Explicar el principio: **un patrón visual repetido es un componente que solo cambia de variante (`tono`)**, no una copia por feature.
- Apartado `shared/ui/layout/`: ahora tiene `mlt-vista-partida`, `mlt-dos-paneles` y `mlt-rejilla` (el árbol cita `mlt-pagina` y
  `mlt-layout-formulario`, que no existen); decir que su `.scss` es solo posicional.
- Ejemplo de página de `features/`: usa `<mlt-titulo tamanyo-xl …>`; el componente real usa `nivel` (1 o 2). Poner el ejemplo con la
  API real.
- Decir que `shared/ui` no puede recibir nada de `shared/common`: lo que vive en `common` (progreso de revisado) llega proyectado
  con `ng-content` (caso `mlt-vista-partida-item`); y que `shared/common` puede componer piezas de `shared/ui` (caso
  `mlt-revision-check` sobre `mlt-check`).

**`agents_wiki/front/ADR.md`** (candidatas; solo se escriben las que sigan vigentes al acabar el front)

- El diagrama es un componente genérico en `shared/ui` que proyecta sus cajas (y, opcionalmente, sus etiquetas) con plantillas, con
  el cálculo en funciones puras (`diagrama-layout.ts`) y sin `localStorage`: quien lo usa guarda las posiciones. Alternativas
  descartadas: un componente por tipo de diagrama; que el diagrama conociera la spec; medir rutas con `getTotalLength`.
- `ref` y `texto-enlazado` viven en una feature (`referencia`) y no en `shared/common`, y el popover se carga con `import()`
  perezoso. Alternativas descartadas: `shared/common` con el popover por `InjectionToken`; popover sin boceto.

**`agents_wiki/front/glosario.md`** (términos nuevos con sentido propio)

- **Diagrama** (el componente genérico `mlt-diagrama` y, en el dominio, un diagrama declarado en la spec), **vista partida**
  (lista a la izquierda y panel a la derecha, con la selección en la URL), **referencia** (identificador `R-01`, `VAL-04`… que se
  pinta como chip), **colocación automática** (posiciones calculadas frente a las guardadas por el usuario), **tono** (la variante
  de color de un componente genérico: `neutro`, `acento`, `peligro`, `exito`, `aviso`, `oscuro`), **chip** (etiqueta pequeña,
  clicable o con enlace).

Otra candidata a ADR: **los patrones visuales repetidos son un componente genérico con variantes (`tono`), no una copia por feature**
(alternativa descartada: que cada feature pinte sus chips y sus checks con su propio HTML y CSS). Y los layouts de `shared/ui/layout/`
llevan `.scss` posicional propio (ya lo prevé `layout.md`).

**Tema nuevo posible: `agents_wiki/front/diagrama/TEMA.md`** — cómo se usa `mlt-diagrama` (inputs, plantillas `#caja` y `#etiqueta`,
resaltado, arrastre, posiciones) y cómo se prueba la parte pura. Decidir en la Fase 6 si es una página o un tema según su tamaño.

- Robot: documentar (cuando exista, Fase 4) que no aparece en la vista Progreso y cómo se desactiva por ruta.

**`agents_wiki/index.md`**: reflejar cualquier página o tema nuevo y los cambios de `description` de las páginas tocadas.

**No hay que cambiar**: `agents_wiki/front/dialogo/` (el marco se copia tal cual de su plantilla) ni `sistema-diseno/` (esta fase
no toca estilos; el `diagrama.scss` estructural no introduce tokens de sistema nuevos).

Añadido tras implementar:

- **Glosario/arquitectura**: `mlt-columna` usa `numerica` (la wiki dice `numerico` en el ejemplo de `mlt-tabla`); `mlt-tabla` es genérica
  (`Tabla<T>`). Los booleanos de los componentes genéricos se pasan con corchetes (`[pulsable]="true"`) salvo en `mlt-tabla`/`mlt-columna`
  (o unificarlo antes de documentar).
- **`mlt-revision-progreso`** ya no pinta `c-revision-progreso`: pinta un `mlt-contador`.
- **`diagrama`**: documentar el `ng-content`/`ngTemplateOutlet` y las etiquetas de medida; el resaltado solo pone clases (estilo en la Fase 5); cómo
  se simulan `offsetWidth/offsetHeight` en jsdom para probarlo.
- **Layouts**: `.scss` con `:host` por la encapsulación emulada, y el `@media` con valor literal.
- **`_dialog.scss`** vs. plantilla de la wiki (`border-radius-6` / `border-radius-4`): corregir uno de los dos.
