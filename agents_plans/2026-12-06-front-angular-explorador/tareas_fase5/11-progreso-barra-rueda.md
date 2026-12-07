---
description: Tarea 11 de la Fase 5 - shared/ui/componentes - estilo de progreso-barra (pista y relleno con colores hsl en línea) y progreso-rueda (anillo SVG con el texto centrado encima).
---

# 11 · Barra y rueda de progreso

## Objetivo

Los dos indicadores de progreso de «revisado». Sus **colores** (de rojo a verde según lo que falta) los calcula `colorProgreso()` (`shared/ui/progreso-color.ts`) y los pone la plantilla en línea (`[style.background-color]`,
`[attr.stroke]`, `[style.color]`): **no se cambian ni se mueven al SCSS** (el color viene del dato, no del diseño). Esta tarea pone el tamaño, la forma y la colocación.

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`: crear `progreso-barra/progreso-barra.scss` y `progreso-rueda/progreso-rueda.scss` y añadir `styleUrl` al `.ts` de cada uno.

## Contrato

- **`mlt-progreso-barra`** (`div.c-progreso-barra` + `--grande`; `__pista[role=progressbar]` con `background-color` en línea; `__relleno` con `width.%` y `background-color` en línea): es `.pg-bar` (`A:34`, `A:38`).
  - `__pista`: `display: block` con `overflow: hidden`, `border-radius-8`; altura **normal `width-3` (8 px), `--grande` `width-5` (16 px)** (`.pg-bar` 10 px y `.pg-total .pg-bar` 14 px). El relleno `height: 100%` con `transition` de `width` con `--mlt-sys-transicion-normal`. **No** poner colores de fondo (los pone la plantilla).
- **`mlt-progreso-rueda`** (`span.c-progreso-rueda` + `--grande`; `svg.c-progreso-rueda__svg` `viewBox 0 0 100 100`; `circle.__pista`, `circle.__arco` con `stroke` y `stroke-dasharray` en atributo; `span.__centro` con
  `color` en línea; el centro se puede proyectar): es la rueda de `A:783-796` (R=40, `stroke-width` 10, `stroke-linecap` round) y la `.pg-gcard`/`.pg-mini` (`A:42-47`).
  - Tamaño: `.c-progreso-rueda` en `inline-block`/`block` de `width` y `height` iguales (la rueda necesita sitio para el texto: tokens de diseño con el literal `--progreso-rueda-tamano: 76px` y `--progreso-rueda-tamano-grande: 96px`, «medida del prototipo, sin token de sistema»); `position: relative`.
  - `__svg`: `width: 100%; height: 100%`. `__centro`: **superpuesto al anillo** (`position: absolute; inset: 0`, centrado con `display: grid; place-items: center` — único uso de grid permitido aquí, para centrar el
    texto proyectado; comentarlo), `font-size-7` y `font-weight-bold` (`font-size-8` en `--grande`), `line-height-tight`, `pointer-events: none`. `small`/`b` proyectados dentro del centro: sin estilo propio.
  - `__pista` y `__arco`: `fill: none` (el stroke llega por atributo), `stroke-linecap` ya está en el atributo.

## Referencia del prototipo

`A:34-36`, `A:37-47`, `A:783-796` (la rueda), `A:798-804`. Capturas: `A-explorador_progreso1.png` … `progreso4.png`.

## Criterios de aceptación

- La barra se ve como una píldora con el relleno de color hsl; la grande (progreso total) es más gruesa.
- La rueda es un anillo con el número/texto centrado dentro, y el color del número coincide con el del arco; cambia de tamaño con `--grande`.
- Sin `px`/hex fuera de tokens de diseño comentados; cada `.scss` < 4 kB; los colores en línea siguen en la plantilla.

## Tests esperados

Ninguno nuevo. Los de `progreso-barra` y `progreso-rueda` siguen en verde (no deben depender del `.scss`).

## Fuera de alcance de la tarea

`colorProgreso()` y su paleta hsl (la Fase 6 decide si pasa al sistema de diseño); `mlt-progreso-grupo` y `mlt-progreso-total` (tarea 23).
