---
description: Tarea 05 de la Fase 5 - cambio sobre shared/ui/layout - los cuatro layouts (pagina, rejilla, vista-partida, dos-paneles) con tokens de sistema en vez de px literales y con el aspecto de la vista partida del prototipo.
---

# 05 · Layouts con tokens

## Objetivo

Los cuatro layouts de la Fase 1 son solo posicionales y llevan `px` literales (1100, 180/260/360, 240, 900). Se pasan a tokens de sistema (los anchos de la tarea 01) y a los breakpoints de `u.$breakpoints`,
y se ajustan al aspecto del prototipo (rejilla, panel partido). Siguen siendo **solo posicionales** (`layout.md`: un layout nunca pone colores ni fuentes).

## Ficheros a crear o modificar

- `front/src/app/shared/ui/layout/pagina/pagina.scss`
- `front/src/app/shared/ui/layout/rejilla/rejilla.scss`
- `front/src/app/shared/ui/layout/vista-partida/vista-partida.scss`
- `front/src/app/shared/ui/layout/dos-paneles/dos-paneles.scss`

## Contrato

La API (inputs, host, clases `l-pagina`, `l-rejilla`, `l-vista-partida`, `l-dos-paneles`) **no cambia**.

- `pagina.scss` (hoy `--pagina-ancho-maximo: 1100px`, línea 7): el token de diseño pasa a `var(--mlt-sys-ancho-pagina)`. `padding` como el `main` del prototipo (`A:21`: `28px 36px 80px` → `padding-10` / `padding-11` /
  `padding-11`); `gap` de `margin-8`/`margin-9` (el prototipo separa bloques 16-22 px); el modificador `--separacion-estrecha` baja un escalón.
- `rejilla.scss` (hoy 180/260/360px, líneas 4-6): `var(--mlt-sys-ancho-rejilla-estrecha|normal|ancha)`; `gap` 16 px (`A:27`: `.grid { gap: 16px }`).
- `vista-partida.scss` (hoy `--vista-partida-ancho-lista: 240px` línea 5 y `@media (max-width: 900px)` línea 29): el ancho pasa a `var(--mlt-sys-ancho-lista)`; el `@media` pasa a leer `map.get(u.$breakpoints, 'desktop')`
  como `dos-paneles.scss:22` (con `@use 'sass:map'` y `@use '…/styles/s01_utilities/index' as u`), **por debajo de `desktop` se apila** y la lista deja de ser `sticky` (`A:229-239`: `gap: 18px` → `margin-8`; la lista
  `position: sticky; top: 20px` → `margin-9`; lista y panel con `min-width: 0`). Se añade la estructura de columna de la lista (`gap: 6px` → `margin-4`).
- `dos-paneles.scss`: `gap` de 18-20 px del prototipo (`A:94-96`); `5fr 6fr` ya está (`A:94`: `minmax(320px, 5fr) 6fr` → mantener `5fr 6fr`).
- No poner colores: el fondo gris del panel izquierdo de una ficha (`A:96`) lo pone **la ficha** (tareas 19 y 20), no el layout.
- Mantener el patrón del fichero: tokens de diseño, estado privado, propiedades, modificadores; todo en `:host` (encapsulación emulada) como ya está.

## Referencia del prototipo

`A:21` (main), `A:27` (grid), `A:94-105` (`.scr-dlg-b`, panel partido de la ficha), `A:228-239` (`.split`, `.split-list`, `.split-pane`).

## Criterios de aceptación

- Ningún `px` ni `@media (max-width: …px)` en los cuatro ficheros (`grep -n 'px' …` solo puede dar tokens de la tarea 01).
- A 1280 px la vista partida muestra la lista a la izquierda (240 px) y el panel a la derecha.
- El breakpoint de apilado es el de `u.$breakpoints` `desktop` (768 px) y **no** los 900 px del prototipo (desvío que se apunta en el informe). Por debajo de 768 px lista y panel se apilan.
- `pagina` con `ancho="limitado"` se limita a `--mlt-sys-ancho-pagina` y se centra.
- `ng build` sin avisos.

## Tests esperados

Ninguno nuevo (los de los layouts son «se crea» y host; no cambian). Siguen en verde.

## Fuera de alcance de la tarea

Colores y fondos; los componentes que se colocan dentro; el `l-flex` global.
