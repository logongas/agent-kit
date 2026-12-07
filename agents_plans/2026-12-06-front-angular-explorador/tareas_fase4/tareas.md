---
description: Plan de la Fase 4 del front Angular del explorador - los diálogos de detalle de entidad y pantalla abiertos desde la URL de los diagramas, el diálogo de petición con su servicio, el robot (botón que sigue al ratón y botón fijo) puesto en main-layout con data.robot, y los cambios sobre fases anteriores que necesitan; 13 tareas en 3 grupos.
---

# Fase 4 · Diálogos

## Objetivo

1. **Detalle de una entidad o pantalla desde un diagrama**: cuando la URL de `/diagramas-entidades/<diagrama>` lleva `?entidad=X` (o la de
   `/diagramas-pantallas/<diagrama>` lleva `?pantalla=P-nn`) se abre un **diálogo** con la ficha en grande (1280 px), `dialogo-entidad` y
   `dialogo-pantalla`; al cerrarlo (×, Esc, fondo) se quita el parámetro y se vuelve al mismo diagrama (ADR-08).
2. **Petición de cambio**: `dialogo-peticion` (+ su servicio) y el **robot 🤖** (un botón que aparece en la esquina de la pieza bajo el ratón y un
   botón fijo para la vista entera) puesto en `main-layout`, que no sale en Progreso (`data: { robot: false }`). «Enviar» es `POST /api/Peticion`
   (decidido en la Fase 2): si falla, el diálogo se queda abierto y enseña el error.
3. Los cambios sobre código anterior que eso necesita (botón flotante fijo, `data-ask` en filas de tabla y títulos, helpers de `core/navegacion`).

**Esta fase sí se prueba en navegador.**

## Decisiones tomadas

Tomadas con el usuario en esta sesión:

- **Carpeta de los diálogos de detalle**: `features/entidad/dialogos/dialogo-entidad/` y `features/pantalla/dialogos/dialogo-pantalla/`, junto a la ficha que
  envuelven. Las páginas de diagrama importan su servicio (una feature puede usar los `dialogos/` de otra).
- **Título de la barra de `mlt-dialogo`**: el **tipo de pieza**, «Entidad» y «Pantalla»; la ficha pone debajo el nombre, el check y (en pantalla) el chip
  `P-nn`. Así no se repite el texto y la barra es el `ariaLabel` del diálogo.
- **«Enviar» = `POST /api/Peticion`** (ya decidido en la Fase 2; `PeticionApi` y `PeticionService` existen). Sin back, en el navegador falla: el diálogo lo
  enseña con `mlt-mensajes` y no se cierra ni se recuerda nada.

Tomadas al planificar (se derivan de la intención y de las reglas):

- **El URL manda y la página es la dueña del diálogo.** Un helper de `core/navegacion` (`detalleEnUrl`, tarea 03) liga el elemento de la URL con un
  diálogo: lo abre cuando aparece, **cambia su contenido sin cerrarlo** si el elemento pasa de uno a otro (la ficha de entidad enlaza dentro del diagrama
  con `?entidad=<destino>`), lo cierra si el parámetro desaparece (atrás del navegador) o si la página se destruye (un enlace de la ficha que va a
  `/entidades/X`), y solo cuando **la persona** lo cierra (×, Esc, fondo) navega para quitar el parámetro, con `replaceUrl: true` (no añade entrada al
  historial). Por eso los servicios de estos dos diálogos abren con `closeOnNavigation: false`: la URL, no el historial de Material, decide.
- **Los servicios de estos diálogos reciben señales**: `DialogoEntidadService.open(configuracion, entidad: Signal<Entidad | null>, diagrama: Signal<string | null>)`
  y `DialogoPantallaService.open(configuracion, pantalla: Signal<Pantalla | null>)`. Devuelven el `MatDialogRef` (el diálogo solo informa). El contenido
  pinta la ficha dentro de `@if (entidad(); as e)`.
- **`dialogo-peticion` vive en `shared/common/dialogo-peticion/`** (usa `core/peticion`, así que no puede ir en `shared/ui`) y el servicio devuelve
  `Promise<PeticionEnviada | undefined>`: la respuesta si se envió, `undefined` si se canceló. El **diálogo envía él mismo** (para poder enseñar el error y
  seguir abierto); el robot solo recibe el resultado y enseña el aviso.
- **El aviso tras enviar** es un `MatSnackBar` (Material, ADR-01) inyectado en `mlt-robot`: «🤖 Enviado a <panel>» (o el `aviso` que traiga la respuesta);
  3,2 s, como el toast del prototipo. Su estética es de la Fase 5.
- **El robot sale de lo que hay de `data-ask`** (el contexto lo calcula `contextoDe` de `core/peticion`): ya no hay selectores ni etiquetas por clase como en el
  prototipo. Sobre la pieza bajo el ratón se pone el botón pequeño; el botón fijo usa `contextoDe(null, vista)`. No sale el robot sobre el boceto grande
  (`.c-wireframe` sin `--mini`: «el boceto es una imagen»), ni sobre sí mismo ni sobre el diálogo de petición (atributo `data-sin-robot`). Sí sale dentro de los diálogos de
  detalle (la ficha lleva su `data-ask`). Un elemento sin tamaño (host `display: inline` vacío) se salta y se prueba con el siguiente `data-ask` hacia arriba.
- **Nombre de la vista** (`vista «X»`): el título de `OPCIONES_MENU` de la primera parte de `router.url` (el prototipo usaba el del menú; el `title` de la ruta de
  Pendiente es «Pendiente de decidir» y el del menú «Pendiente»).
- **`data.robot`**: `main-layout` lo lee con `datoDeRuta` (tarea 02: recorre la ruta activa de raíz a hoja y gana el valor definido más profundo, sin depender de la
  herencia de `data`) en cada `NavigationEnd`; solo pinta `<mlt-robot />` si no es `false` y los datos están cargados (`@if (spec.modelo())`, ADR-09).
- **Más piezas con `data-ask`** (la wiki de dominio dice «entidad, campo, regla, requisito, pantalla, operación, paso, escenario, estado, título»): faltaban el
  **campo** de una entidad (fila de `mlt-tabla`) y el **título** (`mlt-titulo`). Se añade `askFila` a `mlt-tabla` y `data-ask` automático (`título «…»`) a `mlt-titulo`
  (tareas 08 y 09).
- **Lo estructural no es lo estético**: `position: fixed` del botón flotante fijo y del robot que sigue al ratón son necesarios para que funcione; se escriben con
  tokens de sistema en un `.scss` mínimo (como `caso-arbol.scss` y `g-flash.scss`). Colores, sombras, tamaños y la estética del diálogo de petición son de la Fase 5.
- **Se aplaza**: todo lo estético y `matButton` frente al botón propio (ADR-04, Fase 5); el back de `POST /api/Peticion`; una ruta hija para el detalle (descartada
  en ADR-08).

## Reglas generales de la fase

Valen para todas las tareas.

- **Convenciones del código vigente**: componentes standalone con `templateUrl`; clase en PascalCase sin sufijo `Component`; carpeta, `.ts`, `.html` y `.spec.ts` con el
  mismo nombre en kebab-case; prefijo `mlt-`; `input()`/`input.required()`, `output()`, `model()`, `computed`, `effect`, `inject()` en campos; `readonly`;
  `protected readonly` para lo que usa la plantilla; control de flujo `@if/@for/@switch` (con `track`); `[class.x]` en vez de `ngClass`; JSDoc de una línea en
  español sobre la clase; comentarios y textos de interfaz en español; comillas simples y 2 espacios; imports **siempre relativos**. Referencia:
  `shared/ui/componentes/dialogo/` (marco), `shared/common/cabecera-panel/` y `features/pendiente/componentes/pendiente-item/` (usa `PeticionService` y `mlt-mensajes`).
- **Imports permitidos** (`agents_wiki/front/arquitectura.md`): `features/<f>` importa de `shared/`, `core/`, `api/` y de los `componentes/` y `dialogos/` de otra feature, **nunca de
  sus `paginas/`**; `shared/common` de `shared/ui`, `core/` y `api/`; `core/` de `api/` y de otro tema de `core/` si no hay ciclos; `shared/ui` solo de `shared/ui`.
- **Un diálogo son dos piezas** (`agents_wiki/front/dialogo/TEMA.md`, ejemplos en `agents_wiki/front/dialogo/examples/`): `dialogo-<nombre>.ts/.html` (clase `Dialogo<Nombre>`,
  **sin selector**, todo dentro de `<mlt-dialogo [titulo]="...">`, datos con `inject(MAT_DIALOG_DATA)` tipados con `DatosDialogo<Nombre>`) y `dialogo-<nombre>-service.ts` (clase
  `Dialogo<Nombre>Service`, `providedIn: 'root'`, un único `open(configuracion: ConfiguracionDialogo, …)` con `width`, `maxWidth` en `vw`, `ariaLabel: configuracion.titulo` y
  `autoFocus: 'dialog'`). **Nadie inyecta `MatDialog` salvo los servicios de diálogo** (ADR-03). `ConfiguracionDialogo` es de `shared/ui/componentes/dialogo/dialogo.ts`.
- **Páginas**: siguen sin `.scss` ni `MatDialog` y solo colocan componentes; la lógica del diálogo la llama el helper de `core/navegacion` desde el constructor.
- **Estilos**: solo lo estructural indicado en cada tarea, con `var(--mlt-sys-*)` (mirar los nombres reales en `front/src/styles/s01_utilities/_variables.scss` y en `dialogo.scss`);
  ningún color, `px` ni `display: flex/grid` para colocar hijos fuera de lo que diga la tarea. En plantillas, `[style.left.px]`/`[style.top.px]` solo en el robot (coordenadas dinámicas).
- **`data-ask`**: lo que cree una tarea lleva el suyo (lo dice la tarea). El diálogo de petición y el robot llevan `data-sin-robot`.
- **Tests**: los `.spec.ts` los escribe el paso de tests de `do-implementar-fase`, **no el implementador**; cada tarea dice cuáles. Los de lo anterior que una tarea cambia se **actualizan sin
  debilitarlos**. Vitest con globales, TestBed zoneless; falsos de servicios con `{ provide: X, useValue: falso }` y un `Especificacion` construido de un `SpecJson` mínimo
  (como en `diagrama-entidad-pagina.spec.ts`); nunca `HttpClient` real. Para el falso de `PeticionService`: `{ panel: signal(''), recordarPanel: vi.fn(), mensaje: vi.fn(() => ''), enviar: vi.fn() }`
  (referencia `pendiente-item.spec.ts:17-35`).
- **No hacer commits.** No tocar la wiki ni los planes. No tocar nada fuera de los ficheros de la tarea.

## Tareas

- [x] 01 · `mlt-boton-flotante` fijo en la esquina (`.scss` estructural) → 01-boton-flotante-fijo.md · depende de: — · grupo: A
- [x] 02 · `datoDeRuta` (dato definido más profundo de la ruta activa) → 02-dato-de-ruta.md · depende de: — · grupo: A
- [x] 03 · `detalleEnUrl` (ligar el elemento de la URL con un diálogo) → 03-detalle-en-url.md · depende de: — · grupo: A
- [x] 04 · lógica pura del robot (`robot-objetivo.ts`) → 04-robot-logica.md · depende de: — · grupo: A
- [x] 05 · `dialogo-peticion` y su servicio → 05-dialogo-peticion.md · depende de: — · grupo: A
- [x] 06 · `dialogo-entidad` y su servicio → 06-dialogo-entidad.md · depende de: — · grupo: A
- [x] 07 · `dialogo-pantalla` y su servicio → 07-dialogo-pantalla.md · depende de: — · grupo: A
- [x] 08 · `mlt-tabla` con `askFila` y `mlt-ficha-entidad` etiqueta sus campos → 08-tabla-ask-fila.md · depende de: — · grupo: A
- [x] 09 · `mlt-titulo` con `data-ask` → 09-titulo-ask.md · depende de: — · grupo: A
- [x] 10 · `mlt-robot` → 10-robot.md · depende de: 01, 04, 05 · grupo: B
- [x] 11 · página Diagramas de entidades abre el detalle → 11-diagrama-entidad-detalle.md · depende de: 03, 06 · grupo: B
- [x] 12 · página Diagramas de pantallas abre el detalle → 12-diagrama-pantalla-detalle.md · depende de: 03, 07 · grupo: B
- [x] 13 · `main-layout` pone el robot y respeta `data.robot` → 13-main-layout-robot.md · depende de: 02, 10 · grupo: C

## Orden y paralelismo

- **Grupo A**: 01 a 09, independientes entre sí, en paralelo (se pueden juntar en un subagente sin cambiar los ficheros de cada una, p. ej. 01+02, 03+04, 05, 06+07, 08+09).
- **Grupo B** (cuando A esté terminado): 10, 11 y 12, independientes entre sí.
- **Grupo C**: 13 (toca `main-layout`; necesita `mlt-robot`).

Cambios sobre código de fases anteriores (cada uno es una tarea propia): 01 (`shared/ui` botón flotante, Fase 1), 08 (`mlt-tabla` de la Fase 1 y `mlt-ficha-entidad` de la Fase 2),
09 (`mlt-titulo`, Fase 1), 11 y 12 (las páginas de la Fase 3) y 13 (`main-layout`, Fase 0).

## Comprobación

Desde la raíz del repo:

- `cd front && npx ng build --configuration development` (sin avisos ni dependencias circulares; el diálogo de entidad/pantalla no debe meter su ficha en el chunk de la
  página de diagrama de forma que se rompa el `@defer` de `RefPopover`: seguir saliendo en su chunk perezoso) y `cd front && npx ng test --watch=false`.
- **En navegador** (Playwright con `playwright-core` en un directorio fuera del repo y el Chromium del sistema, headless con `--no-sandbox`; `cd front && npx ng serve`), contra
  `human-spec/prototipos/A-explorador.html` (sin juzgar lo estético):
  - `/diagramas-entidades/<diagrama>?entidad=Cuenta` cargado directamente abre el diálogo «Entidad» con la ficha de Cuenta; pulsar una caja del diagrama (sin parámetro) lo abre y la URL
    pasa a `?entidad=`; la × / Esc / pulsar el fondo lo cierra y la URL queda en el mismo diagrama sin parámetro; **atrás** del navegador también lo cierra; con el diálogo abierto, pulsar en la
    ficha una relación (`Movimiento`) cambia el contenido a esa entidad (`?entidad=Movimiento`) **sin parpadeo de cierre**; pulsar en la ficha un enlace que sale (a `/entidades/X`, a un estado) cierra el
    diálogo y navega. Lo mismo para `/diagramas-pantallas/<diagrama>?pantalla=P-03` (ficha con boceto, «Qué puedes hacer aquí»; los chips de Datos van a `/entidades/<n>`).
  - **Robot**: pasar el ratón por una fila de requisito, una regla, una entidad del diagrama y un paso de un caso aparece el botón 🤖 en su esquina; pulsarlo abre el diálogo de petición con
    «Sobre qué» = `vista «…» › …` correcto; el botón fijo (esquina inferior derecha) abre el mismo diálogo con solo `vista «…»`; **no sale en Progreso**, sí en el resto; no sale sobre el boceto
    grande de una pantalla, sí sobre una miniatura; sale dentro del diálogo de detalle. El texto de la vista previa son las cuatro líneas de `construirMensaje`. Con `POST /api/Peticion`
    sin back el envío falla: el diálogo sigue abierto con el error y no se recuerda nada; interceptando la ruta con Playwright para responder `200 {}` el diálogo se cierra y sale el aviso.
    Ctrl+Enter envía; el panel escrito se recuerda al reabrir.
- Ningún `.html` nuevo lleva colores ni `px` salvo `[style.left.px]`/`[style.top.px]` del robot; no hay `.scss` nuevo salvo `boton-flotante.scss` y `robot.scss`; los componentes nuevos reutilizan los
  genéricos de `shared/ui`.

## Cómo ha quedado

Fase implementada en 3 vueltas (1.ª: 2 KO del verificador; 2.ª: tests y navegador con 1 KO de apilamiento; 3.ª: arreglado). Al final: build limpio, 127 ficheros y 1833 tests en
verde, y navegador comprobado con Chromium + `playwright-core` (scripts fuera del repo).

Todo bajo `front/src/app/`:

- **`shared/ui/componentes/boton-flotante/`**: nuevo `boton-flotante.scss` (solo `position: fixed`, `right`/`bottom` con `--mlt-sys-margin-6`, z-index 900 en `.c-boton-flotante--fija`). API igual.
- **`shared/ui/componentes/tabla/`**: `askFila = input<(fila: T) => string | null | undefined>()`; el `<tr mat-row>` lleva `[attr.data-ask]`.
- **`shared/ui/componentes/titulo/`**: `ask = input<string>()`; el host lleva `data-ask` = `ask` o `título «…»` (el título recortado a 60 caracteres); `ask=""` lo quita.
- **`features/entidad/componentes/ficha-entidad/`**: pasa `askFila` (`campo <nombre>`) a `mlt-tabla`.
- **`core/navegacion/datos-ruta.ts`**: `datoDeRuta(raiz: ActivatedRouteSnapshot, clave: string): unknown` (baja por `firstChild`; gana el último valor definido).
- **`core/navegacion/detalle-en-url.ts`**: `detalleEnUrl<T>({ elemento: Signal<T | null>, abrir: (elemento) => DetalleAbierto, cerrar: () => void }): void` (se llama en un contexto de
  inyección). Abre al aparecer el elemento, no reabre al cambiar de uno a otro, cierra sin llamar a `cerrar` si desaparece de la URL o se destruye la página, y llama a `cerrar` solo
  si lo cierra la persona.
- **`shared/common/robot/`**: `robot-objetivo.ts` (`ATRIBUTO_SIN_ROBOT`, `objetivoDeRobot`, `posicionDeRobot`, `nombreDeVista`), y `mlt-robot` (`Robot`, sin inputs ni outputs; `robot.html`,
  `robot.scss`): `mouseover` global sobre `document`, `scroll` en captura que lo oculta, botón sobre la pieza (`.c-robot__sobre`, z-index 1100) y `mlt-boton-flotante posicion="fija"`.
  Al pulsar abre `DialogoPeticionService` con `contextoDe(…, nombreDeVista(router.url))` y, si se envió, un `MatSnackBar` «🤖 Enviado a <panel o (sin panel)>[ · aviso]» 3,2 s.
- **`shared/common/dialogo-peticion/`**: `DialogoPeticion` (sin selector; `data-sin-robot`; agente, «Sobre qué» con chips, texto con Ctrl+Enter, vista previa plegable con las 4 líneas,
  `mlt-mensajes` con el error) y `DialogoPeticionService.open(configuracion, contexto: string[]): Promise<PeticionEnviada | undefined>`. El diálogo envía él mismo; si falla se queda abierto.
- **`features/entidad/dialogos/dialogo-entidad/`** y **`features/pantalla/dialogos/dialogo-pantalla/`**: `DialogoEntidadService.open(configuracion, entidad: Signal<Entidad | null>,
  diagrama: Signal<string | null>)` y `DialogoPantallaService.open(configuracion, pantalla: Signal<Pantalla | null>)`; ancho 1280 px, `maxWidth` 96vw, `closeOnNavigation: false`.
  Título de la barra «Entidad» / «Pantalla».
- **Páginas de diagrama** (`diagrama-entidad-pagina.ts`, `diagrama-pantalla-pagina.ts`): resuelven `?entidad=` / `?pantalla=` contra el modelo, llaman a `detalleEnUrl` y al cerrar la
  persona navegan al diagrama activo con `replaceUrl: true`.
- **`shared/common/main-layout/`**: `robotActivo` (`NavigationEnd` + `datoDeRuta(router.routerState.snapshot.root, 'robot') !== false`) y `<mlt-robot />` **fuera** de
  `mat-sidenav-container`, con `@if (spec.modelo() && robotActivo())`.
- **`app.config.ts`** (cambio sobre la Fase 0, no previsto): `{ provide: OVERLAY_DEFAULT_CONFIG, useValue: { usePopover: false } }`.

Desvíos respecto a lo planificado, con su porqué:

- **Overlays del CDK sin popover** (`app.config.ts`): el CDK 22.3.2 pinta los overlays con la Popover API (capa superior del navegador, por encima de cualquier `z-index`), con lo que el robot
  quedaba tapado y no se podía pulsar dentro del diálogo de detalle. Con `usePopover: false` el overlay vuelve a `z-index` 1000 y el robot de la pieza (1100) se ve encima; el botón fijo (900)
  queda bajo el fondo del diálogo, como se quería. Afecta a todos los overlays de la app (hoy solo `mlt-popover` y los diálogos).
- **Robot fuera de `mat-sidenav-container`** (`main-layout.html`): `mat-sidenav-content` crea un contexto de apilamiento (z-index 1).
- **Tokens del robot en `:host`** (no en `.c-robot`, que es el host: con encapsulación emulada no casaba).
- **`detalleEnUrl` reabre** si la URL vuelve a traer un elemento mientras el diálogo se estaba cerrando por la URL (marca `cerradoPorUrl`); sin ello `cerrar()` quitaba el parámetro nuevo.
- **El pie del diálogo de petición usa `l-flex` con `justify-content-flex-end`**, no `l-extremo` (como `dialogo-confirmar` de la wiki).
- **`host` de `mlt-robot` usa el literal `'data-sin-robot'`** y no la constante `ATRIBUTO_SIN_ROBOT` (por no fiarse del compilador AOT con una clave calculada en el decorador).
- **El panel se recuerda al teclearlo**, no solo al enviar con éxito (`localStorage['hs-ask-pane']`, como el prototipo); lo que no se recuerda si falla el envío es el texto de la petición.
  `?entidad=` o `?pantalla=` con un valor que no existe no abre nada y deja el parámetro en la URL.

**Hallazgo fuera de alcance (ya existía antes de esta fase, comprobado en un worktree de `HEAD`)**: en el servidor de desarrollo (`ng serve`), pulsar un chip `[data-ref]` (p. ej. en
`/casos/CU-01`) no abre el popover de referencia y la consola da `NG0919: Cannot read @Component metadata` (posible dependencia circular o un problema del `@defer` de `RefPopover` en
dev). Se arregla en la Fase 6 (o antes si molesta) y dentro del diálogo de detalle afecta igual a los chips de la ficha. No se comprobó en un build de producción.

## Qué documentar en la wiki

(Lo rellena `do-implementar-fase`; la Fase 6 lo escribe con `k-wiki`.) Ya sabido al planificar, para que no se pierda:

- **`arquitectura.md`**: `shared/common/robot` y `shared/common/dialogo-peticion` (un diálogo de `shared/common` va en su propia carpeta, no en `dialogos/`); los diálogos de detalle en
  `features/entidad/dialogos/` y `features/pantalla/dialogos/`, abiertos desde las páginas de diagrama; `core/navegacion` con `datoDeRuta` y `detalleEnUrl`; `main-layout` lee `data.robot`.
- **`ADR.md`**: el detalle se abre desde la URL y la página es su dueña (`closeOnNavigation: false`, el contenido cambia sin cerrar, `replaceUrl` al cerrar; alternativa descartada: abrir desde el
  clic de la caja y dejar a Material el cierre por historial); el robot calcula el contexto solo con `data-ask` (alternativa descartada: etiquetar por clases CSS como el prototipo); «Enviar»
  es `POST /api/Peticion` y el diálogo envía él mismo para poder enseñar el error.
- **`glosario.md`**: **robot** (el botón 🤖 con el que se pide un cambio), **detalle** (ya está; ahora incluye el diálogo), **petición** (remitir a `dominio/peticion-de-cambio.md`).
- **`dominio/peticion-de-cambio.md`**: ya describe el robot y el diálogo; revisar que el aviso y el error de envío coinciden.
- Cambios sobre código anterior: ver la lista del párrafo «Cambios sobre código de fases anteriores».
- **Añadido al implementar**:
  - **`app.config.ts`**: `OVERLAY_DEFAULT_CONFIG` con `usePopover: false` para que los overlays del CDK (diálogos) no usen la Popover API; ADR candidato: el robot es un `position: fixed` que debe
    verse sobre los diálogos y la capa superior del navegador lo impide (alternativa descartada: poner el robot con `popover="manual"` en la capa superior).
  - **Robot fuera de `mat-sidenav-container`** y tokens de un componente en `:host` cuando la clase BEM está en el host (con encapsulación emulada `.c-x` no casa con el host).
  - **`detalleEnUrl` reabre** si la URL trae otro elemento mientras se cierra por la URL.
  - El panel de la petición se recuerda al teclearlo; el texto no.
  - **Bug anterior sin resolver**: NG0919 al abrir el popover de referencia en `ng serve` (ver «Cómo ha quedado»).
