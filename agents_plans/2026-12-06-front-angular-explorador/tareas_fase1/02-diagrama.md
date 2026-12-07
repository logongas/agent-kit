---
description: Tarea 02 de la Fase 1 - el componente mlt-diagrama, genérico, que coloca cajas proyectadas con plantillas y dibuja aristas SVG, con resaltado, arrastre y zoom de ajuste, sobre diagrama-layout.ts.
---

# 02 · `mlt-diagrama` (componente)

## Objetivo

El componente genérico del que saldrán los diagramas de entidades, de pantallas y de estados (Fase 2). Recibe nodos y aristas,
proyecta el contenido de cada caja con una plantilla, y se encarga de medir, colocar, dibujar, resaltar, arrastrar y ajustar el
zoom. Es el port de la parte de DOM de `layeredGraph()`; el cálculo está en la tarea 01.

## Ficheros a crear o modificar

- `front/src/app/shared/ui/componentes/diagrama/diagrama.ts`
- `front/src/app/shared/ui/componentes/diagrama/diagrama.html`
- `front/src/app/shared/ui/componentes/diagrama/diagrama.scss` (**solo estructural**: ver abajo)
- `front/src/app/shared/ui/componentes/diagrama/diagrama.spec.ts` (paso de tests)

Importa de `./diagrama-layout` (tarea 01, ya hecha). No importa nada de `core/`, `api/` ni `features/`.

## Contrato

Selector `mlt-diagrama`. Clase `Diagrama`.

Inputs (todos con `input()`):

| Input | Tipo y defecto | Notas |
|-------|----------------|-------|
| `nodos` | `{ id: string }[]` (requerido) | |
| `aristas` | `AristaDiagrama[]` (por defecto `[]`) | tipo de `diagrama-layout.ts` |
| `vertical` | `false` | capas como filas |
| `colGap` / `rowGap` / `pad` | 90 / 28 / 30 | |
| `roots` | `string[] \| undefined` | |
| `longest`, `directional`, `backBelow`, `fitLabels`, `draggable` | `false` | |
| `arrows` | `true` | con `false` no hay punta de flecha |
| `ajustar` | `true` | zoom de ajuste (equivale a `fit`) |
| `posicionesGuardadas` | `Record<string, {x: number; y: number}> \| null` | vacío o `null` = colocación automática |
| `ask` | `string \| undefined` | `[attr.data-ask]` del contenedor |

Outputs: `posicionesCambiadas = output<Record<string, {x, y}>>()` (al soltar tras un arrastre efectivo, con
`normalizarPosiciones`), `nodoPulsado = output<string>()`, `nodoSobre = output<string | null>()`.

Método público: `resaltar(id: string | null): void` (equivale a `highlight`). Signal público de solo lectura
`personalizado` (`true` si hay posiciones guardadas con claves o si el usuario ha arrastrado), para que la Fase 2 enseñe «↺
Colocación automática».

Plantillas proyectadas (con `contentChild`):

- `<ng-template #caja let-id>`: contenido de cada caja; contexto `{ $implicit: id }`. Obligatoria.
- `<ng-template #etiqueta let-texto>`: contenido de una etiqueta de arista (`label`, `labelBack`); contexto `{ $implicit: texto }`.
  Opcional: sin ella se pinta el texto.

Comportamiento:

- **Medición**: tras renderizar (`afterNextRender`) y con un `ResizeObserver` por caja y por etiqueta (con `fitLabels`, las
  etiquetas se miden en elementos ocultos pero con tamaño), se guardan las medidas en un signal y un `computed` llama a
  `calcularDiagrama`. Se desconectan los observadores al destruirse (`DestroyRef`).
- **Plantilla**: un contenedor con `overflow:auto`, un `stage` con ancho y alto calculados y, dentro, un `<svg>` con las rutas
  (`@for`, `[attr.d]`), las cajas (`left/top` con `[style.*]`, proyectando `#caja`), las etiquetas y las multiplicidades.
  `marker-end`/`marker-start` con un id **único por instancia** (contador estático), no el global `hs-arrow` del prototipo.
- **Resaltado**: `resaltar(id)` y `(mouseenter/mouseleave)` de cada caja; clases `c-diagrama__caja--near`, `--sel`,
  `c-diagrama__arista--on`, `--dir-fwd`, `--dir-rev`, y `c-diagrama--foco` en el contenedor. En una arista `both`, solo queda la
  punta de la dirección útil. El resaltado se conserva al redibujar.
- **Arrastre** (si `draggable`): `pointerdown` botón 0, umbral de 4 px, `pointermove`/`pointerup` en `window`, `rAF` para
  redibujar, **auto-scroll** (`direccionAutoScroll`), clase `c-diagrama--arrastrando`. Al soltar tras mover: emite
  `posicionesCambiadas` y **se traga el `click` siguiente** para que no dispare `nodoPulsado`. También escuchar `pointercancel`.
  Limpiar listeners y `rAF` en `ngOnDestroy`/`DestroyRef`.
- **Zoom de ajuste** (`ajustar`): una sola vez tras el primer cálculo, `stage.style.zoom = calcularZoom(ancho, clientWidth - 24)`;
  no cambia mientras se arrastra. Las medidas de las cajas se toman sin zoom.
- `nodoPulsado` se emite en `click` sobre una caja (excepto tras un arrastre).

### SCSS estructural (`diagrama.scss`)

Solo lo imprescindible para que funcione, **sin colores, tipografía ni sombras**: contenedor `position:relative; overflow:auto`;
stage `position:relative; margin:0 auto`; caja `position:absolute`; SVG `position:absolute; inset:0; overflow:visible;
pointer-events:none`; etiquetas `position:absolute; transform:translate(-50%,-50%); white-space:nowrap; pointer-events:none`;
`--arrastrable` con `cursor:grab; touch-action:none; user-select:none`; `--arrastrando` con `cursor:grabbing`. Bloque `.c-diagrama`
con tokens de diseño `--diagrama-*` solo si hace falta un valor. Las clases de estado de resaltado (`--foco`, `--near`, `--on`)
**no** llevan estilo todavía (opacidades y colores son de la Fase 5), salvo que el diagrama deje de ser usable sin ellas.

## Referencia del prototipo

- `hs-core.js` 637-643 (setup), 693-696 (SVG y marcador), 702-829 (`drawEdges`), 831-857 (resaltado), 859-862 (zoom), 864-921
  (arrastre y auto-scroll).
- Uso real (para ver cómo se llama): `A-explorador.html` (fuente `src/A-explorador.html`) 862 (entidades), 896 (pantallas), 969
  (estados); cableado de `mouseenter/mouseleave` y botón de reset: 489-496.
- CSS: `hs-core.css` 117-136 (`hs-graph`, `hs-node`, `hs-edges`, `hs-edge-label`, `hs-end-label`).

## Criterios de aceptación

- Compila y `ng build` pasa; el SCSS no supera el presupuesto de estilos de componente.
- Dados dos nodos y una arista, el componente pinta dos cajas proyectadas con la plantilla `#caja` y un `<path>` en el SVG.
- Las cajas cambian de sitio cuando cambia `posicionesGuardadas`; con `{}` o `null` vuelve a la colocación automática.
- `resaltar('a')` pone `c-diagrama__caja--sel` en `a`, `--near` en `a` y sus vecinos y `c-diagrama--foco` en el contenedor;
  `resaltar(null)` lo quita todo.
- Con `directional`, `resaltar(x)` no activa las aristas que solo llegan a `x`.
- Arrastrar una caja (si `draggable`) emite `posicionesCambiadas` con `x` e `y` redondeados, y el `click` posterior no emite
  `nodoPulsado`. Sin `draggable` no hay arrastre.
- Dos `mlt-diagrama` en la misma página no comparten el id del marcador de flecha.
- No hay `innerHTML`, `document.querySelector` ni `getTotalLength`; no hay `localStorage`.

## Tests esperados

`diagrama.spec.ts`:

- «Se crea» con `setInput('nodos', [{id:'a'},{id:'b'}])` y `setInput('aristas', [{from:'a', to:'b'}])`.
- Pinta una caja por nodo (plantilla de prueba con un host de test) y una arista (`path`) por arista.
- `resaltar` aplica y quita las clases `--sel`, `--near`, `--foco`.
- `nodoPulsado` se emite al hacer click en una caja.
- jsdom no mide: los tests deben **simular** `offsetWidth/offsetHeight` o inyectar medidas (p. ej. con `vi.spyOn` sobre
  `HTMLElement.prototype`) y mockear `ResizeObserver` si jsdom no lo trae; que quede documentado en el propio test.

## Fuera de alcance de la tarea

Guardar y leer posiciones (servicio de la Fase 2), el botón «↺ Colocación automática», los contenidos concretos de las cajas
(entidades, pantallas, estados), la estética (colores, opacidades, sombras, flechas) y las pruebas en navegador.
