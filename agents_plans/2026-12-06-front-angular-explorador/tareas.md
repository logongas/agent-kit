---
type: plan
title: Front Angular del explorador de la especificación (A-explorador)
description: Estado y tareas pendientes para reconstruir en Angular 22 el prototipo A-explorador.html de human-spec, con la arquitectura de la wiki y un componente diagrama reutilizable.
---

# Front Angular del explorador de la especificación

Rehacer en Angular (`/human-markdown/front`) la app de `/home/logongas/Documentos/desarrollo/human-spec/prototipos/A-explorador.html`
(fuente: `prototipos/src/A-explorador.html` + `prototipos/src/hs-core.js` + `prototipos/src/hs-core.css`),
siguiendo la arquitectura de la wiki (`agents_wiki/front/`), todo con componentes `mlt-*` (sin HTML vanilla en páginas y
diálogos) y con un componente **`mlt-diagrama`** genérico del que salgan los diagramas de entidades, de pantallas y de estados.

## Intención

- **Por qué**: el prototipo es JS imperativo (`el()`, `innerHTML`) en un solo HTML. Hay que rehacerlo con una arquitectura
  sólida, modular y mantenible, que luego hablará con un back NestJS (puente con herdr).
- **Resultado**: la misma app que el prototipo (mismas 12 vistas, mismos diálogos, mismos enlaces entre piezas), pero hecha
  de componentes. Los datos llegan **de un JSON** que sirve el API; la forma del API la decidimos nosotros.

## Orden de trabajo (lo pidió el usuario)

1. Marco: cabecera, pie y menú lateral. **Hecho.**
2. Componentes de `shared`.
3. Componentes de cada feature.
4. A la vez, las páginas y los diálogos usando esos componentes.
5. **Al final** lo visual: SASS, tokens de diseño y personalizar Material. Primero la funcionalidad, luego la estética.

## Contexto: qué hay hecho (todo en `/human-markdown/front`, compila con `npx ng build --configuration development`)

- Proyecto Angular 22.2 + Material 22.3 creado con `ng new front --prefix=mlt --style=scss` y `ng add @angular/material`.
  Iconos con `material-symbols-outlined` (registrado en `app.config.ts`). Vitest como test runner (por defecto).
- **SASS** (esqueleto; lo estético queda para el final): `src/styles/s01_utilities … s06_global` y `src/styles.scss`
  según `agents_wiki/front/sistema-diseno/`. Tokens `--mlt-sys-*` generados (colores con gamas `indigo` y `pizarra` añadidas,
  semánticos `principal`=indigo, `alternativo`, `peligroso`, `correcto`, `aviso`), `l-flex`/`l-columns`/`l-extremo`,
  globales `g--` de espaciado, tipografía y color, y overrides de Material solo de `dialog` y `card` + `_sistema.scss`.
  Los componentes hechos **aún no tienen `.scss`** (las clases BEM `c-*` están puestas en las plantillas, sin estilos).
- **api/**: `api.ts` (`API_BASE_URL='/api'`, `apiUrl()`, `mensajesError()`), `spec/spec.model.ts` (tipos del JSON),
  `spec/spec-api.ts` (`getSpec()` → `httpResource` de `/api/spec.json`). Mientras no haya back, `front/public/api/spec.json`
  es una copia de `human-spec/examples/banco-cuentas/spec/spec.json`.
- **core/spec/**: `referencias.ts` (tipos de referencia, `partirTexto()` que sustituye a `linkify` devolviendo segmentos
  —texto, negrita, cursiva o `ref`— para pintarlos con componentes, `huella()`, `cuantos()`, `plural()`, `normalizar()`),
  `modelo.ts` (clase `Especificacion`: port de `parseSpec`/`indexModel`/`indexRevision` del prototipo sobre el JSON:
  `byId`, `operacionesDe`, `reglasDe`, `campoDeEstado`, `pantallaDelPaso`, `accionesEnPantalla`, `datosDePantalla`,
  `casosDeReq`…, `revisables` con huellas calculadas sobre el JSON, y `vistasDePestanas()`), `spec.service.ts`
  (`SpecService`: `modelo()` signal, `m` getter, `recurso`).
- **core/revision/**: `claves-vista.ts` (`clavesDeVista()`, `claveDiagrama()`, tipo `IdVista`), `revision.service.ts`
  (`RevisionService`: marcas en `localStorage` `hs-revisado:proyecto/modulo`, `estado/progreso/toggle/marcasVigentes`),
  `pendiente.service.ts` (`PendienteService`: decisiones sobre supuestos y preguntas, `localStorage` `hs-pendiente:…`).
- **shared/ui/componentes/**: `cargando` (`mlt-cargando`), `recurso` (`mlt-recurso`, recibe un `httpResource`).
- **shared/common/**: `main-layout` (sidenav + cabecera + pie + `router-outlet` dentro de `mlt-recurso`, modo `side`/`over`
  según ancho), `cabecera`, `menu-lateral` (+ `opciones-menu.ts` con las 12 vistas, rutas `/<id>`), `pie`,
  `revision-check` (`mlt-revision-check [clave]`) y `revision-progreso` (`mlt-revision-progreso [claves]`).
- `app.ts` (solo `router-outlet`), `app.config.ts` (HttpClient, router con `withComponentInputBinding`, locale es-ES, EUR),
  `app.routes.ts` (solo `main-layout` con redirect a `progreso`; **faltan las rutas de las features**).
- Nada de esto se ha probado en el navegador todavía (solo compila). No hay `.spec.ts` (se borró el de `app`).

## Decisiones tomadas (por el usuario o por la sesión; confirmar si se dudan)

- **Datos**: el API devuelve el `spec.json` completo; el modelo derivado vive en `core/spec` (no en `api/`). `core/revision`
  importa de `core/spec` (dentro de `core` un tema puede usar a otro si no hay ciclos; **añadir esto a `front/arquitectura.md`**).
- **Huellas de revisado**: se calculan sobre el JSON de cada pieza, no sobre el markdown. Las marcas que ya trae
  `vista.revisado` de `spec.json` saldrán como «cambió desde que lo revisaste». Pendiente decidir si se regenera esa
  sección con un script o se acepta (el usuario debe decidir).
- **Sin HTML vanilla**: lo que el prototipo hacía con `linkify()`/`innerHTML` pasa a `mlt-texto-enlazado` (usa
  `partirTexto()`); nada de `innerHTML`. Las cajas de los diagramas y las notas se proyectan con `ng-template`.
- **Robot 🤖**: el prototipo calcula el contexto subiendo por el DOM con `data-ask`. Mantener `data-ask` en las plantillas y
  hacer el robot así. Como el back no existe, «Enviar» copia al portapapeles y avisa (igual que el prototipo). Reparto
  respetando «quién usa a quién»: `core/peticion/` (construye el texto, recuerda el panel, aviso), `shared/common/dialogo-peticion`
  (+ `-service`) y `shared/common/robot` (hover + botón fijo) puesto en `main-layout`.
- **Rutas** (iguales a las vistas del prototipo): `/progreso`, `/contexto`, `/requisitos[/:id]`, `/actores[/:nombre]`,
  `/entidades[/:nombre]`, `/diagramas-entidades[/:diagrama|:entidad]`, `/pantallas[/:id]`, `/diagramas-pantallas[/:diagrama|:id]`,
  `/casos[/:id[/escenarios]]` (también `/casos/ESC-nn`), `/reglas[/:tipo|:id]`, `/estados[/:entidad]`, `/pendiente[/:id]`.
  El detalle de una entidad o pantalla en los diagramas se abre como **diálogo** (ruta hija o `queryParam`; al cerrar vuelve
  a la vista). Las carpetas van en singular (`features/entidad`, `features/diagrama-entidad`…), las URL en plural.
- **Texto de estilo**: componentes con `.scss` propio en BEM con tokens de diseño (`--<componente>-*`); como en el
  prototipo hay muchas medidas sueltas (wireframes), los tokens de diseño pueden llevar el valor literal en la cabecera del
  bloque si no hay token de sistema que sirva. Esto se hace en la fase final.

## Tareas

### 2. Componentes de `shared`

`shared/ui/componentes/` (genéricos, no importan de `api/` ni `core/`):

- **`diagrama`** (`mlt-diagrama`) — **el componente clave**. Port de `layeredGraph()` de `hs-core.js` (líneas 635-924):
  entradas `nodos: {id}[]`, `aristas: {from,to,label?,ends?:{from,to},both?,labelBack?,cls?}[]`, y opciones
  (`vertical`, `colGap`, `rowGap`, `roots`, `longest`, `directional`, `backBelow`, `fitLabels`, `draggable`, `arrows`,
  `posicionesGuardadas`, `claveLayout`). El contenido de cada caja se proyecta con una plantilla
  (`contentChild(TemplateRef)` con contexto `{ $implicit: id }`). Colocación automática por capas (BFS + `longest`),
  rutas SVG (lados, puertos repartidos, bucles, ruta «por debajo»), etiquetas y multiplicidades UML en los extremos,
  resaltado (`highlight(id)`: `near`/`sel`/`on`, `directional`), arrastre con auto-scroll y zoom de ajuste (mín. 60 %),
  salidas `posicionesCambiadas` y `nodoPulsado`/`nodoSobre`. Medir tamaños tras renderizar (`afterNextRender` +
  `ResizeObserver`). Separar la parte pura (cálculo de posiciones y rutas) en un fichero `diagrama-layout.ts` **con tests**.
- `dialogo` (`mlt-dialogo`): copiar tal cual `agents_wiki/front/dialogo/templates/` (ts, html, scss, y `_dialog.scss` ya hecho).
- `vista-partida` (`mlt-vista-partida`): lista a la izquierda (`mlt-vista-partida-item`: clave, título, sub, progreso) y panel
  a la derecha; selección por input (viene de la ruta). Es el `splitView`/`diagramView` del prototipo.
- `tarjeta` (`mlt-tarjeta`: `mat-card`, titulo con icono, plegable), `titulo` (`mlt-titulo`: h1/h2 + subtítulo con texto),
  `pestanas` (Flujo · Escenarios; sobre `mat-tab-nav-bar` o `mat-button-toggle`), `tabla` (`mlt-tabla` + `mlt-columna`
  para la tabla de campos), `chip-boton`, `aviso`/`nota`, `texto` (`mlt-texto`), `mensajes`.

`shared/common/` (conocen la app; pueden usar `core/` y `api/`):

- `texto-enlazado` (`mlt-texto-enlazado [texto]`): `partirTexto()` → texto/negrita/cursiva + `mlt-ref` por cada referencia.
- `ref` (`mlt-ref [id]`): el chip `R-01`/`VAL-04`/… con color por tipo (en CSS gris para casi todos, rojo VAL, acento RN);
  clic abre el **popover** de la referencia (el prototipo: clic = ficha emergente con «Ir a …»; doble clic = ir).
- `ref-popover` (`mlt-ref-popover` + servicio): las fichas de `refCard()` (R, reglas, CU, ESC, P con mini wireframe,
  S/Q). Para P necesita `mlt-wireframe` (feature `pantalla`): resolverlo con un `ng-template` proyectado o ubicar el popover
  en `features/referencia/` (más simple: feature `referencia` con `componentes/ref`, `texto-enlazado`, `ref-popover`).
- `robot` + `dialogo-peticion` + `core/peticion` (ver Decisiones).
- `revision-check` y `revision-progreso`: ya hechos.

### 3. Componentes de cada feature (`features/<f>/componentes/`)

- `regla` → `mlt-regla-fila [regla] [conPropietario]` (port de `ruleRow`), `mlt-grupo-reglas` (`ruleGroup`: VAL/RN/RES/CC con título).
- `entidad` → `mlt-operacion [operacion] [conEntidad]` (port de `accionEl`: quién, qué envía, alcance, VAL, RN, «no se permite»);
  `mlt-ficha-entidad` (cabecera + tabla de campos con tipo enlazado a estados, relaciones como campos, RES, CC, y operaciones
  básicas/otras) — se usa en `/entidades` y en el diálogo del diagrama.
- `pantalla` → `mlt-wireframe [pantalla] [mini]` (port de `renderWireframe`/`renderComponent`; componentes `titulo`, `texto`,
  `nota`, `boton`, `enlace`, `campo`, `area`, `selector`, `check`, `dato`, `pestanas`, `menu`, `tarjeta`, `tabla`, `lista`,
  `imagen`, `cola`; pantallas con `dialogo`, `sistema`, miniaturas) con un componente por tipo o un `@switch` sobre
  `mlt-wf-*`; `mlt-tarjeta-pantalla` (`screenCard`); `mlt-ficha-pantalla` (datos, boceto por pestaña, pendiente, «Qué puedes
  hacer aquí» con alternativas parseadas `altParts`, y «Cómo se comporta» con RUI).
- `diagrama-entidad` → `mlt-diagrama-entidades [diagrama]` sobre `mlt-diagrama`: caja `.ent` (cabecera, campos, punto si el
  campo tiene regla), aristas con verbo `a / b`, multiplicidad UML (`0..N`→`*`, `1..N`→`1..*`), `longest`, `arrows:false`,
  `colGap 90, rowGap 22`, etiquetas solo al resaltar.
- `diagrama-pantalla` → `mlt-diagrama-pantallas`: caja `mlt-tarjeta-pantalla` mini, aristas por affordance con destino,
  ida y vuelta fusionada (`both`, `labelBack`), `directional`, `backBelow`, `colGap 120, rowGap 30`, raíz = primera pantalla.
- `estado` → `mlt-diagrama-estados`: nodos `st` (inicio `__start` punto, fin `__end`), `vertical`, `colGap 70, rowGap 60`,
  `fitLabels`, etiqueta con `texto-enlazado` + `[guarda]`.
- `caso-uso` → `mlt-caso-arbol` (port de `casoArbol`: nodos pantalla+pestaña, notas por paso a izquierda/derecha, flechas rojas
  SVG a lo que señala `hotTargets`, ramas grises, alternativas discontinuas, `ResizeObserver`), `mlt-escenario`,
  `mlt-caso-pane` (cabecera + pestañas Flujo/Escenarios, pestaña recordada entre casos).
- `progreso` → `mlt-rueda-progreso` (SVG del anillo con color por `hsl`), `mlt-progreso-grupo`, barra total y «Exportar spec.json»
  (service `core/vista` que une revisado + posiciones de los diagramas + pendiente y descarga el JSON).
- `requisito` → `mlt-requisito-fila`; `pendiente` → `mlt-pendiente-item` (Confirmar/Corregir/Responder, check automático,
  aviso de enviado, Ctrl+Enter).
- `core/vista/posiciones.service.ts`: posiciones de los diagramas en `localStorage` `hs-layout:proyecto/modulo/vista[/diagrama]`,
  con `vista.posiciones` del JSON como base y `{}` = «colocación automática»; botón «↺ Colocación automática».

### 4. Páginas y diálogos (a la vez, usando lo anterior)

Cada página en `features/<f>/paginas/<nombre>/` con `<f>.routes.ts` y `loadComponent`; solo colocan componentes. Textos de cabecera
de cada vista: copiar de `prototipos/src/A-explorador.html` (objeto `RENDER`, líneas 798-1020).

| Vista | Feature | Qué enseña |
|-------|---------|-----------|
| Progreso | `progreso` | total + ruedas por grupo (Contexto, Entidades, Pantallas, Casos de uso, Pendiente) |
| Contexto | `contexto` | «Qué es» y «Qué duele hoy» con check |
| Requisitos | `requisito` | vista partida por prioridad; resalta `R-nn` al llegar |
| Actores | `actor` | partida por actor; casos de uso y operaciones sueltas |
| Entidades | `entidad` | partida; `mlt-ficha-entidad` |
| Diagramas de entidades | `diagrama-entidad` | partida por diagrama + completo; **diálogo** `dialogo-entidad` con la ficha |
| Pantallas | `pantalla` | partida; `mlt-ficha-pantalla` |
| Diagramas de pantallas | `diagrama-pantalla` | partida; **diálogo** `dialogo-pantalla` (ficha en grande, 1280px) |
| Casos de uso | `caso-uso` | partida; `mlt-caso-pane` |
| Reglas | `regla` | partida por tipo (VAL, RN, RES, CC, RUI) con propietario |
| Estados | `estado` | partida por entidad; campo que guarda el estado |
| Pendiente | `pendiente` | supuestos y preguntas |

- Diálogos con el patrón de la wiki: `dialogo-<nombre>.ts/html` (sin selector, dentro de `mlt-dialogo`) + `dialogo-<nombre>-service.ts`
  con `open(configuracion, …)`; nadie inyecta `MatDialog`. El detalle en diagramas se enlaza con la URL (al cerrar, vuelve a la vista).
- Añadir cada `loadChildren` en `app.routes.ts` como hijo de `main-layout`.
- Enlaces entre piezas (`#reglas/VAL-04`, `#casos/ESC-11`, `#entidades/Cuenta`…): helper `core/` que traduce un id de referencia a
  su ruta (`R→/requisitos/id`, `VAL|RN|RES|CC|RUI→/reglas/id`, `CU|ESC→/casos/id`, `P→/pantallas/id`, `S|Q→/pendiente/id`) y el
  destacado temporal (`flash`) del elemento al llegar.

### 5. Estética (al final)

- Componentes `.scss` en BEM con tokens de diseño y estado privado, según `agents_wiki/front/sistema-diseno/`; portar los estilos
  de `hs-core.css` y del `<style>` de `A-explorador.html` (wireframes grises `wf-*`, chips `ref`, grafo `hs-*`, ficha, árbol
  del caso `cut-*`, rueda de progreso, robot).
- `s02_vendor/material/`: `*-overrides` de los componentes de Material usados (sidenav, toolbar, list, tabs, button, icon…).
- Botón propio `<button boton>` (ADR-04 de `front/ADR.md`) si se mantiene la regla.
- Aspecto del prototipo: menú lateral oscuro (`#151a2d`), acento indigo `#4f46e5`, fondo `#f6f7fb`.

### 6. Calidad y cierre

- `.spec.ts` por componente (mínimo «se crea» con `setInput`) y tests de lógica: `partirTexto`, `huella`, `Especificacion`
  (índices, `pantallaDelPaso`, `campoDeEstado`), `RevisionService`, `diagrama-layout`.
- Probar en el navegador con `npx ng serve` y comparar vista a vista con `human-spec/prototipos/A-explorador.html`
  (hay capturas del prototipo en `human-spec/prototipos/capturas/A-explorador_*.png`).
- Actualizar la **wiki** (`agents_wiki/front/arquitectura.md`, glosario del front con «diagrama», «ficha», «vista partida»,
  «referencia», «revisado»; ADR del front: diagrama genérico proyectado con plantillas, modelo derivado en `core/spec`, huellas
  sobre JSON; y `agents_wiki/index.md`). Ver «Documentación».
- Opcional: script que regenere `vista.revisado` del `spec.json` de ejemplo con las huellas nuevas.

## Cómo repartir el trabajo con subagentes (propuesta)

Una vez haga `mlt-diagrama` y los componentes de `shared` (los contratos de los demás dependen de ellos), lanzar en paralelo
4 subagentes, cada uno con su carpeta: (A) progreso, contexto, requisito, actor, pendiente; (B) regla, entidad,
diagrama-entidad; (C) pantalla (wireframe), diagrama-pantalla, caso-uso; (D) estado, referencia (popover), robot/peticion.
Antes: hacer yo `regla-fila`, `operacion` y `wireframe` para que B y C no se bloqueen entre sí.

## Documentación

Al aplicar: actualizar `agents_wiki/front/arquitectura.md` (nuevas carpetas reales, `core/spec`, `core/revision`, `features/*`,
regla de imports dentro de `core`), `agents_wiki/front/glosario.md` (términos nuevos) y `agents_wiki/front/ADR.md`
(candidatas: «El diagrama es un componente genérico que proyecta sus cajas con plantillas», «El modelo derivado de la spec vive
en core/spec y las huellas de revisado se calculan sobre el JSON»), e `index.md` si cambian las descripciones.

## Dudas pendientes

- ¿Se conservan las marcas de `vista.revisado` del `spec.json` de ejemplo (regenerar huellas) o se parte sin marcas?
- ¿El «Enviar» del robot sigue siendo simulado (portapapeles) hasta que exista el back, o se define ya el endpoint
  (`POST /api/Peticion`) y su `PeticionApi` en `api/`?
- ¿El botón propio (ADR-04) se aplica a todos los botones de la app o solo se usa Material?
- ¿Nombres de feature para los diagramas (`diagrama-entidad`, `diagrama-pantalla`) y para el popover de referencias
  (`referencia`, que no es una opción del menú)?
