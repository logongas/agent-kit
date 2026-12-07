---
description: Fases (0 a 6) para construir el front Angular del explorador, con check de planificada e implementada, qué incluye cada una, de qué depende, qué dudas se resuelven al planificarla y cómo se comprueba.
sources:
  - resource: tareas.md
---

# Fases del front Angular del explorador

Parte `tareas.md` (esta carpeta) en fases que se planifican e implementan **una a una**: cada fase se planifica solo cuando la
anterior está implementada, para ver cómo ha quedado el código. Lo que no diga este fichero sigue valiendo como está en
`tareas.md` (arquitectura, decisiones, las 12 vistas, el reparto en subagentes A-D).

- Se planifica con `/do-planificar-siguiente-fase` (crea `tareas_faseN/` junto a este fichero).
- Se implementa con `/do-implementar-fase` (subagentes, verificación, tests, build y, en las fases 3-6, navegador).
- Prototipo de referencia: `/home/logongas/Documentos/desarrollo/human-spec/prototipos/A-explorador.html`
  (+ `src/hs-core.js`, `src/hs-core.css`; capturas en `prototipos/capturas/A-explorador_*.png`).

## Leyenda

- El check del **resumen** se marca `[x]` solo cuando la fase está **implementada**.
- En cada fase, `- [ ] Planificada` lo marca `do-planificar-siguiente-fase` al crear `tareas_faseN/`, y `- [ ] Implementada`
  lo marca `do-implementar-fase` al acabar con todo en verde (build, tests y, si toca, navegador).
- Comandos de comprobación (desde la raíz del repo): `cd front && npx ng build --configuration development` y
  `cd front && npx ng test --watch=false`.

## Reglas para todas las fases

Valen para planificar e implementar cualquier fase, y mandan sobre lo que diga una fase en concreto.

- **Las fases no son compartimentos.** Cualquier fase puede **crear, ampliar o corregir** código de las anteriores: componentes de
  `shared/` o de una feature, páginas, diálogos, servicios, rutas y tests. Lo hecho antes puede quedarse corto o estar mal; se
  arregla donde está, sin duplicarlo ni rodearlo con un parche.
- **Cada cambio sobre código anterior es una tarea propia** de la fase (con sus tests, que se actualizan pero **nunca se
  debilitan**). Se anota en «Cómo ha quedado» y en «Qué documentar en la wiki» de esa fase.
- **Un patrón visual repetido es un componente genérico con variantes** (`tono`, tamaño, icono…), no una copia por feature
  (ejemplo: todos los chips `R-01`, `VAL-04`, `CC-01` son un `mlt-chip` que solo cambia de tono). Antes de planificar una fase se
  busca qué patrones repetidos faltan por componente.
- **Layouts**: para colocar se usa `l-flex`, `l-columns` y `l-extremo` en la plantilla; un componente de `shared/ui/layout/` solo si la
  colocación es compleja y se repite. Un componente no escribe su propio `display: flex/grid` solo para colocar a sus hijos si `l-*`
  lo resuelve.
- **Mandan los skills `k-wiki` y la wiki** (`agents_wiki/front/`) para carpetas, nombres, imports y estilo.
- **El robot 🤖 no aparece en la vista Progreso** (no es contenido de la spec); el prototipo sí lo muestra y no se copia. Propuesta:
  la ruta `progreso` lleva `data: { robot: false }` y `main-layout` solo pinta el robot si la ruta no lo desactiva (Fases 3 y 4).

## Resumen

- [x] Fase 0 · Marco (hecha)
- [x] Fase 1 · Componentes de `shared`
- [x] Fase 2 · Componentes de cada feature
- [x] Fase 3 · Páginas
- [x] Fase 4 · Diálogos
- [x] Fase 5 · Estilo visual
- [ ] Fase 6 · Cierre

---

## Fase 0 · Marco (hecha)

- [x] Planificada
- [x] Implementada

Sin carpeta de tareas (se hizo antes de existir este sistema).

**Qué hay**: cabecera, pie, menú lateral (`opciones-menu.ts` con las 12 vistas), `main-layout` (sidenav + cabecera + pie +
`router-outlet` dentro de `mlt-recurso`, modo `side`/`over` según ancho), `revision-check`, `revision-progreso`, la capa `api/`
(`api.ts`, `spec/spec.model.ts`, `spec/spec-api.ts`), `core/spec` (`referencias.ts` con `partirTexto()`, `huella()`, `cuantos()`,
`plural()`, `normalizar()`; `modelo.ts` con la clase `Especificacion`; `spec.service.ts`), `core/revision`
(`claves-vista.ts`, `revision.service.ts`, `pendiente.service.ts`), y `shared/ui/componentes/{cargando,recurso}`. SASS
esqueleto en `src/styles/` y overrides de Material solo de `dialog` y `card`. `app.routes.ts` solo tiene `main-layout` con
redirect a `progreso`. Los datos salen de `front/public/api/spec.json`.

**Estado**: solo compila; no se ha probado en navegador y no hay `.spec.ts`.

---

## Fase 1 · Componentes de `shared`

- [x] Planificada
- [x] Implementada

Carpeta de tareas: `tareas_fase1/`

> La lista de abajo es la idea inicial. **Lo que vale es `tareas_fase1/tareas.md`**: tras un inventario de patrones repetidos del
> prototipo la fase incluye además `mlt-chip`, `mlt-contador`, `mlt-punto`, `mlt-check`, `mlt-etiqueta-seccion`, `mlt-fila-dato`,
> `mlt-llamada`, la barra y la rueda de progreso, `mlt-popover`, `mlt-boton-flotante`, `mlt-campo-edicion`, los layouts
> `mlt-pagina`, `mlt-dos-paneles` y `mlt-rejilla`, y que `ref` y `texto-enlazado` viven en `features/referencia`, no en
> `shared/common`.

### Qué hay que hacer

`shared/ui/componentes/` (genéricos: no importan de `api/` ni de `core/`):

- **`diagrama`** (`mlt-diagrama`), **el componente clave**. Port de `layeredGraph()` de `hs-core.js` (líneas 635-924).
  - Entradas: `nodos: {id}[]`, `aristas: {from, to, label?, ends?: {from, to}, both?, labelBack?, cls?}[]` y opciones
    (`vertical`, `colGap`, `rowGap`, `roots`, `longest`, `directional`, `backBelow`, `fitLabels`, `draggable`, `arrows`,
    `posicionesGuardadas`, `claveLayout`).
  - El contenido de cada caja se proyecta con una plantilla (`contentChild(TemplateRef)`, contexto `{ $implicit: id }`).
  - Hace: colocación automática por capas (BFS + `longest`), rutas SVG (lados, puertos repartidos, bucles, ruta «por
    debajo»), etiquetas y multiplicidades UML en los extremos, resaltado (`highlight(id)`: `near`/`sel`/`on`,
    `directional`), arrastre con auto-scroll y zoom de ajuste (mínimo 60 %).
  - Salidas: `posicionesCambiadas`, `nodoPulsado`, `nodoSobre`.
  - Mide tamaños tras renderizar (`afterNextRender` + `ResizeObserver`).
  - La parte pura (cálculo de posiciones y rutas) va en `diagrama-layout.ts`, **con tests**.
- **`dialogo`** (`mlt-dialogo`): copiar la plantilla de `agents_wiki/front/dialogo/templates/` (ts, html, scss y
  `_dialog.scss`, ya hecho).
- **`vista-partida`** (`mlt-vista-partida`) y **`vista-partida-item`** (clave, título, sub, progreso): lista a la izquierda y
  panel a la derecha; la selección entra por input (viene de la ruta). Es el `splitView`/`diagramView` del prototipo.
- **`tarjeta`** (`mlt-tarjeta`: `mat-card`, título con icono, plegable), **`titulo`** (`mlt-titulo`: h1/h2 + subtítulo con
  texto), **`pestanas`** (Flujo · Escenarios; sobre `mat-tab-nav-bar` o `mat-button-toggle`), **`tabla`** + **`columna`**
  (`mlt-tabla`/`mlt-columna`, para la tabla de campos), **`chip-boton`**, **`aviso`/`nota`**, **`texto`** (`mlt-texto`),
  **`mensajes`**.

`shared/common/` (conocen la app; pueden usar `core/` y `api/`):

- **`texto-enlazado`** (`mlt-texto-enlazado [texto]`): usa `partirTexto()` → texto, negrita, cursiva y un `mlt-ref` por cada
  referencia. Nada de `innerHTML`.
- **`ref`** (`mlt-ref [id]`): chip `R-01`/`VAL-04`/… con color por tipo, **sin popover** (el popover es de la Fase 2
  porque necesita el wireframe).

Reglas de la fase: **sin `.scss` propio** (la estética es de la Fase 5); clases BEM `c-*` en las plantillas y `data-ask`
donde el robot lo vaya a necesitar.

### Depende de

Fase 0.

### Dudas que se resuelven al planificarla

- Dónde viven `texto-enlazado`, `ref` y `ref-popover`: ¿`shared/common` o una feature `referencia`
  (`features/referencia/componentes/…`)? Ver «Dudas pendientes» de `tareas.md`. El nombre de la feature de referencia sale
  aquí si se elige la feature.

### Cómo se comprueba

`ng build`, tests de `diagrama-layout` y un `.spec.ts` «se crea» (con `setInput`) por componente. Sin navegador (todavía no hay
vistas).

---

## Fase 2 · Componentes de cada feature

- [x] Planificada
- [x] Implementada

Carpeta de tareas: `tareas_fase2/`

> **Lo que vale es `tareas_fase2/tareas.md`**: además de los componentes de cada feature, la fase incluye `core/spec/enlaces.ts` (id → ruta), la
> ampliación de `Especificacion`, el recuento de progreso, `core/vista` (posiciones y exportar), `api/peticion` + `core/peticion` (`POST /api/Peticion`,
> decidido ya), `mlt-colocacion-automatica` en `shared/common`, `mlt-operacion-enlace`, `mlt-ref-popover` abierto con `@defer` desde `mlt-ref`, y cambios
> sobre la Fase 1 (`booleanAttribute` en `shared/ui`, `mlt-ref`). Se parte sin marcas de `vista.revisado`.
>
> La rueda de progreso y la barra total **ya las hace la Fase 1** (`mlt-progreso-rueda`, `mlt-progreso-barra`); aquí queda solo
> `mlt-progreso-grupo` y «Exportar spec.json». Los nombres de feature `referencia`, `diagrama-entidad` y `diagrama-pantalla` ya están
> decididos. Ver las reglas para todas las fases al principio.

### Qué hay que hacer

Todo el apartado 3 de `tareas.md`, en `features/<f>/componentes/`:

- **`regla`**: `mlt-regla-fila [regla] [conPropietario]` (port de `ruleRow`), `mlt-grupo-reglas` (`ruleGroup`: VAL/RN/RES/CC
  con título).
- **`entidad`**: `mlt-operacion [operacion] [conEntidad]` (port de `accionEl`: quién, qué envía, alcance, VAL, RN, «no se
  permite»); `mlt-ficha-entidad` (cabecera + tabla de campos con tipo enlazado a estados, relaciones como campos, RES, CC y
  operaciones básicas/otras; se usa en `/entidades` y en el diálogo del diagrama).
- **`pantalla`**: `mlt-wireframe [pantalla] [mini]` (port de `renderWireframe`/`renderComponent`; componentes `titulo`, `texto`,
  `nota`, `boton`, `enlace`, `campo`, `area`, `selector`, `check`, `dato`, `pestanas`, `menu`, `tarjeta`, `tabla`, `lista`,
  `imagen`, `cola`; pantallas con `dialogo`, `sistema` y miniaturas; un componente por tipo o un `@switch` sobre `mlt-wf-*`);
  `mlt-tarjeta-pantalla` (`screenCard`); `mlt-ficha-pantalla` (datos, boceto por pestaña, pendiente, «Qué puedes hacer aquí»
  con alternativas parseadas `altParts`, y «Cómo se comporta» con RUI).
- **`diagrama-entidad`**: `mlt-diagrama-entidades [diagrama]` sobre `mlt-diagrama`: caja `.ent` (cabecera, campos, punto si el
  campo tiene regla), aristas con verbo `a / b`, multiplicidad UML (`0..N`→`*`, `1..N`→`1..*`), `longest`, `arrows:false`,
  `colGap 90, rowGap 22`, etiquetas solo al resaltar.
- **`diagrama-pantalla`**: `mlt-diagrama-pantallas`: caja `mlt-tarjeta-pantalla` mini, aristas por affordance con destino, ida
  y vuelta fusionada (`both`, `labelBack`), `directional`, `backBelow`, `colGap 120, rowGap 30`, raíz = primera pantalla.
- **`estado`**: `mlt-diagrama-estados`: nodos `st` (inicio `__start` punto, fin `__end`), `vertical`, `colGap 70,
  rowGap 60`, `fitLabels`, etiqueta con `texto-enlazado` + `[guarda]`.
- **`caso-uso`**: `mlt-caso-arbol` (port de `casoArbol`: nodos pantalla+pestaña, notas por paso a izquierda/derecha, flechas
  rojas SVG a lo que señala `hotTargets`, ramas grises, alternativas discontinuas, `ResizeObserver`), `mlt-escenario`,
  `mlt-caso-pane` (cabecera + pestañas Flujo/Escenarios, pestaña recordada entre casos).
- **`progreso`**: `mlt-rueda-progreso` (SVG del anillo con color por `hsl`), `mlt-progreso-grupo`, barra total y «Exportar
  spec.json».
- **`requisito`**: `mlt-requisito-fila`. **`pendiente`**: `mlt-pendiente-item` (Confirmar/Corregir/Responder, check automático,
  aviso de enviado, Ctrl+Enter).
- **Popover de referencias** (`mlt-ref-popover` + servicio): las fichas de `refCard()` (R, reglas, CU, ESC, P con mini
  wireframe, S/Q); se engancha a `mlt-ref`. Ubicación según lo decidido en la Fase 1.
- **`core/vista/posiciones.service.ts`**: posiciones de los diagramas en `localStorage` `hs-layout:proyecto/modulo/vista[/diagrama]`,
  con `vista.posiciones` del JSON como base y `{}` = «colocación automática»; botón «↺ Colocación automática». Y el servicio de
  `core/vista` que une revisado + posiciones + pendiente y descarga el JSON (exportar).
- **`core/peticion`**: la parte que construye el texto de la petición (el cableado completo es de la Fase 4).

Orden: primero a mano `regla-fila`, `operacion` y `wireframe` para que los demás no se bloqueen entre sí; después el reparto
en paralelo A-D de `tareas.md` (A: progreso, contexto, requisito, actor, pendiente; B: regla, entidad, diagrama-entidad;
C: pantalla, diagrama-pantalla, caso-uso; D: estado, referencia/popover, robot/peticion).

### Depende de

Fase 1.

### Dudas que se resuelven al planificarla

- Nombres definitivos de las features de diagrama (`diagrama-entidad`, `diagrama-pantalla`) y de la de referencia, si no se
  fijaron en la Fase 1.
- ¿Se conservan las marcas de `vista.revisado` del `spec.json` de ejemplo (regenerar huellas) o se parte sin marcas?
- ¿El «Enviar» del robot es simulado (portapapeles) o se define ya `POST /api/Peticion` con su `PeticionApi`? (Esta última
  puede dejarse para la Fase 4.)

### Cómo se comprueba

`ng build`, `.spec.ts` «se crea» por componente y tests de lógica (`Especificacion`, `RevisionService`, `partirTexto`, `huella`,
`posiciones`). Sin navegador.

---

## Fase 3 · Páginas

- [x] Planificada
- [x] Implementada

Carpeta de tareas: `tareas_fase3/`

> **Lo que vale es `tareas_fase3/tareas.md`**: además de las 12 páginas y sus `<f>.routes.ts`, la fase incluye `core/navegacion` (`FlashService` y los matchers de
> segmento opcional, que reutilizan la página al cambiar de elemento), la URL del detalle de un diagrama **por queryParam** (`/diagramas-entidades/<diagrama>?entidad=X`,
> `?pantalla=P-nn`; decidido), `mlt-cabecera-panel` en `shared/common`, `mlt-chip-tipo` en `features/referencia`, las claves de posiciones y de progreso de los diagramas, y
> cambios sobre la Fase 1 y 2 (`mlt-chip`, `enlaces.ts`, los tres diagramas, `mlt-ref`, `mlt-ficha-entidad`, `pantallaDelPaso`). La ruta `progreso` lleva `data: { robot: false }`
> (decidido). Cada página guarda su lógica en un `.ts` puro al lado.

### Qué hay que hacer

- Las 12 vistas de la tabla del apartado 4 de `tareas.md` (Progreso, Contexto, Requisitos, Actores, Entidades, Diagramas de
  entidades, Pantallas, Diagramas de pantallas, Casos de uso, Reglas, Estados, Pendiente), cada una en
  `features/<f>/paginas/<nombre>/` con su `<f>.routes.ts` y `loadComponent`.
- `loadChildren` de cada feature en `app.routes.ts`, como hijos de `main-layout`. Rutas (iguales a las del prototipo):
  `/progreso`, `/contexto`, `/requisitos[/:id]`, `/actores[/:nombre]`, `/entidades[/:nombre]`,
  `/diagramas-entidades[/:diagrama|:entidad]`, `/pantallas[/:id]`, `/diagramas-pantallas[/:diagrama|:id]`,
  `/casos[/:id[/escenarios]]` (también `/casos/ESC-nn`), `/reglas[/:tipo|:id]`, `/estados[/:entidad]`, `/pendiente[/:id]`.
- Textos de cabecera de cada vista, del objeto `RENDER` de `A-explorador.html` (líneas 798-1020).
- Helper en `core/` que traduce un id de referencia a su ruta (`R→/requisitos/id`, `VAL|RN|RES|CC|RUI→/reglas/id`,
  `CU|ESC→/casos/id`, `P→/pantallas/id`, `S|Q→/pendiente/id`), y el destacado temporal (`flash`) del elemento al llegar.
- Las páginas **solo colocan componentes**. En los diagramas, pulsar una caja **navega a la URL del detalle** (`queryParam` o
  ruta hija) pero **todavía no abre el diálogo** (es de la Fase 4).

### Depende de

Fases 1 y 2.

### Dudas que se resuelven al planificarla

Las que no se resolvieron antes y afecten a las rutas (por ejemplo, ruta hija o `queryParam` para el detalle en los diagramas).

### Cómo se comprueba

`ng build`, tests de rutas y del helper de enlaces, un `.spec.ts` por página; **en navegador**, vista a vista contra
`A-explorador.html` y `prototipos/capturas/A-explorador_*.png`.

---

## Fase 4 · Diálogos

- [x] Planificada
- [x] Implementada

Carpeta de tareas: `tareas_fase4/`

> **Lo que vale es `tareas_fase4/tareas.md`**: además de `dialogo-entidad`, `dialogo-pantalla`, `dialogo-peticion` y `robot`, la fase incluye `core/navegacion/detalle-en-url.ts` (la URL abre y cierra el
> diálogo; las páginas de diagrama lo usan) y `datos-ruta.ts` (leer `data.robot`), la lógica pura del robot, y cambios sobre la Fase 0, 1, 2 y 3 (`mlt-boton-flotante` fijo, `askFila` en `mlt-tabla`, `data-ask` en
> `mlt-titulo`, las dos páginas de diagrama y `main-layout`). «Enviar» es `POST /api/Peticion` (decidido en la Fase 2). Los diálogos de detalle van en `features/entidad/dialogos/` y `features/pantalla/dialogos/`.

### Qué hay que hacer

- `dialogo-entidad` y `dialogo-pantalla` (la ficha en grande, 1280 px), abiertos desde su servicio (ADR-03: nadie inyecta
  `MatDialog`) a partir de la URL de las páginas de diagramas; al cerrar vuelve a la vista.
- `dialogo-peticion` + su servicio, `robot` (hover + botón fijo, contexto subiendo por el DOM con `data-ask`) puesto en
  `main-layout`, y el cableado completo de `core/peticion` (recuerda el panel, aviso; con el endpoint o el portapapeles
  según se decida).

### Depende de

Fase 3.

### Dudas que se resuelven al planificarla

Si «Enviar» es simulado o usa `POST /api/Peticion` (si no se decidió en la Fase 2).

### Cómo se comprueba

`ng build`, tests de los servicios de diálogo; **en navegador**, apertura/cierre y vuelta a la vista.

---

## Fase 5 · Estilo visual

- [x] Planificada
- [x] Implementada

Carpeta de tareas: `tareas_fase5/`

> **Lo que vale es `tareas_fase5/tareas.md`**: 24 tareas en 2 grupos. Decidido con el usuario: **sin botón propio** (ADR-04 descartado: todo `matButton`/`matIconButton` con `mat.button-overrides`), prototipo **redondeado a las escalas** del sistema, **escalas de espacio y de letra redefinidas** (pasos finos al principio y cada vez más separados, con migración de usos en la tarea 01) y arreglo previo de NG0919. Incluye las escalas y tonos de sistema, los overrides de Material y el `.scss` de cada componente; la comprobación en navegador exige capturas de todo el prototipo y de la app lado a lado.

### Qué hay que hacer

- `.scss` BEM de cada componente con tokens de diseño y estado privado (`--<componente>-*`), según
  `agents_wiki/front/sistema-diseno/`, portando los estilos de `hs-core.css` y del `<style>` de `A-explorador.html`
  (wireframes `wf-*`, chips `ref`, grafo `hs-*`, ficha, árbol `cut-*`, rueda, robot). Donde no haya token de sistema que
  sirva (medidas sueltas de wireframes) el valor literal va en la cabecera del bloque.
- `s02_vendor/material/*-overrides` de los componentes de Material usados (sidenav, toolbar, list, tabs, button, icon…).
- Botón propio `<button boton>` (ADR-04 de `front/ADR.md`) si se mantiene la regla.
- Aspecto del prototipo: menú lateral oscuro `#151a2d`, acento indigo `#4f46e5`, fondo `#f6f7fb`.

### Depende de

Fase 4 (toda la funcionalidad hecha).

### Dudas que se resuelven al planificarla

¿El botón propio de ADR-04 se aplica a todos los botones de la app o solo se usa Material?

### Cómo se comprueba

`ng build` y los tests existentes siguen en verde; **en navegador**, comparación visual con las capturas del prototipo vista a
vista.

---

## Fase 6 · Cierre

- [ ] Planificada
- [ ] Implementada

Carpeta de tareas: `tareas_fase6/`

### Qué hay que hacer

- Comparar vista a vista con el prototipo y corregir diferencias.
- Cubrir los huecos de tests (la lista de «Calidad y cierre» de `tareas.md`: `partirTexto`, `huella`, `Especificacion`
  —índices, `pantallaDelPaso`, `campoDeEstado`—, `RevisionService`, `diagrama-layout`, y `.spec.ts` «se crea» por componente).
- **Actualizar la wiki** (`agents_wiki/front/arquitectura.md`, `glosario.md` con «diagrama», «ficha», «vista partida»,
  «referencia», «revisado», `ADR.md` con las decisiones que salgan, y `agents_wiki/index.md`), a partir de lo que cada fase
  dejó en su sección «Qué documentar en la wiki». Lo hace **un solo subagente** que sigue `k-wiki`, como describe
  `do-plan-aplicar` (paso «Actualizar la documentación»). Candidatas a ADR: el diagrama es un componente genérico que
  proyecta sus cajas con plantillas; el modelo derivado vive en `core/spec` y las huellas de revisado se calculan sobre el
  JSON. Añadir a `arquitectura.md` la regla de que dentro de `core` un tema puede usar a otro si no hay ciclos.
- Opcional: un script que regenere `vista.revisado` del `spec.json` de ejemplo con las huellas nuevas.

### Depende de

Fase 5.

### Dudas que se resuelven al planificarla

Si se hace o no el script de `vista.revisado` (si no se decidió en la Fase 2).

### Cómo se comprueba

Build, tests, navegador y repaso del `git diff` de la wiki (sin contradicciones, `index.md` completo, sin enlaces rotos ni
menciones a `agents_plans`).
