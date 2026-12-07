---
description: Tarea 02 de la Fase 5 - cambio sobre styles/s03_base, styles.scss e index.html - reset, tipografía base, fondo del cuerpo y los pesos de la fuente para que se vea como el prototipo antes de estilar componentes.
---

# 02 · Base global: reset, tipografía, fondo y fuentes

## Objetivo

Lo que afecta a toda la app y no es de un componente: el reset (enlaces, listas, tablas, foco), la tipografía base de `html`/`body` y de los encabezados, el fondo y la carga de los pesos de la fuente que
los tokens `--mlt-sys-font-weight-*` ya usan (600, 700 y 800 no se cargan hoy: el navegador los sintetiza).

## Ficheros a crear o modificar

- `front/src/styles/s03_base/_reset.scss` (hoy 22 líneas: `box-sizing`, `body { margin: 0 }`, `button { font: inherit; cursor: pointer }`, `h1..h4, p { margin-top: 0 }`).
- `front/src/styles/s03_base/_typography.scss` (hoy solo `html { font-family; color }`).
- `front/src/styles.scss` (solo el bloque `body`; **no tocar** el `@use`, `mat.theme` ni `mat.theme-overrides`).
- `front/src/index.html` (los `<link>` de Google Fonts).

## Contrato

- **Reset** (`C:13-15` más lo que Material y el navegador dejan feo): `a { color: inherit }` sin subrayado por defecto (`text-decoration: none`); `ul, ol` sin `margin-top` de más y con `padding-left`
  del sistema; `table { border-collapse: collapse }`; `code, pre, kbd { font-family: var(--mlt-sys-font-monospace) }`; `img, svg { max-width: 100% }` solo si no rompe `mlt-diagrama` (comprobarlo: el SVG de
  las aristas es `position:absolute`; **no** poner `max-width` a `svg` en general, solo a `img`); `:focus-visible { outline: <border-width-medio> solid var(--mlt-sys-color-principal-4); outline-offset }`
  (un único contorno de foco para toda la app; los componentes solo lo ajustan si lo necesitan); `[hidden] { display: none !important }` (varios hosts usan `[hidden]` y su `display` lo pisaría).
- **Tipografía**: `html { font-size: var(--mlt-sys-font-size-5); line-height: var(--mlt-sys-line-height-normal); font-family: var(--mlt-sys-font-default); color: var(--mlt-sys-color-pizarra-1) }`
  (`C:10-11`: el texto base del prototipo es 14-14.5 px); `h1 { font-size-9; font-weight-bold }`, `h2 { font-size-8; bold }`, `h3` / `h4` según el uso del prototipo (`A:22`, `A:50`, `A:79`: `h3` pequeño,
  mayúsculas y `letter-spacing-ancho` solo cuando lo pide un componente; **aquí `h3`/`h4` solo llevan `font-size-5` y `font-weight-bold`**); `b, strong { font-weight: bold }`; `code` mono `font-size-3`.
  No fijar márgenes verticales de `h1..h4`/`p` más allá de lo que ya hay (los márgenes los ponen `l-flex` y los componentes).
- **`styles.scss`**: `body { background: var(--mlt-sys-color-pizarra-9) }` ya está; añadir `min-height: 100%` si hace falta, `-webkit-font-smoothing: antialiased` y `color` heredado. El fondo equivale a `--bg #f6f7fb` (`C:3`).
- **`index.html`**: pedir `Roboto` con los pesos `400;500;600;700;800` (`family=Roboto:wght@400;500;600;700;800`). Mantener `display=swap`, el `preconnect` y la hoja de los iconos
  (`Material+Symbols+Outlined`). No cambiar la pila `$fuentes` de `_variables.scss`.

## Referencia del prototipo

`C:2-15` (variables, `font-family`, `box-sizing`, `body`, `button`), `A:22-23` (h1, h2, `.sub`), `A:48-50` (`.lead`, h3), `A:67`.

## Criterios de aceptación

- `ng build` compila; `html` y `body` tienen la tipografía y el fondo; un `<a>` sin clase no sale azul ni subrayado.
- `:focus-visible` muestra un contorno `principal` en botones, enlaces y tarjetas pulsables.
- `index.html` pide los cinco pesos de Roboto.
- Ningún número suelto: todo `var(--mlt-sys-*)`.

## Tests esperados

Ninguno nuevo. Los existentes siguen en verde.

## Fuera de alcance de la tarea

Estilar componentes (cada uno su `.scss`); los overrides de Material (03); nuevas clases `g--*`; cambiar `s01_utilities`; la fuente monoespaciada (se queda la pila del sistema).
