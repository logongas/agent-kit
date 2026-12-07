---
description: Tarea 08 de la Fase 5 - shared/ui/componentes - estilo de check (el ✓ de revisado), etiqueta-seccion (los encabezados pequeños en mayúsculas) y fila-dato (etiqueta y valor en dos columnas).
---

# 08 · Check, etiqueta de sección y fila de dato

## Objetivo

Los tres componentes pequeños que más se repiten dentro de las fichas: el cuadradito de «revisado», el encabezado en mayúsculas de cada bloque y la fila «etiqueta → valor».

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`: crear `check/check.scss`, `etiqueta-seccion/etiqueta-seccion.scss`, `fila-dato/fila-dato.scss` y añadir `styleUrl` al `.ts` de cada uno.

## Contrato

- **`mlt-check`** (`check.html`: `span.c-check`, `.c-check--automatico`, `button.c-check__boton`, `__boton--ok`, `__boton--cambio`; el botón lleva `✓` en `ok` y `!` en `cambio`): es `.hs-rev` (`C:166-171`).
  - Botón cuadrado `width-7`/`height` (18 → 20 px… usar `width-6`, 20 px), `border-radius-3`, `border-width-fino` (1.5 → fino) `pizarra-7`, fondo `blanco-9`, `display: inline-grid; place-items: center` **solo para
    centrar el glifo del botón** (comentar), `font-size-3`, `font-weight-bold`, `vertical-align` de línea.
  - `--ok`: fondo y borde `correcto-4`, glifo `blanco-9`. `--cambio`: fondo `aviso-9`, borde `aviso-4`, glifo `aviso-3`. `:hover` del botón: borde `correcto-4` (`C:167`).
  - `c-check--automatico` (`A:257`): `cursor: default`, sin cambio de borde en hover si no está ok. `disabled` → `opacity-deshabilitado`. `:focus-visible` con el contorno global.
- **`mlt-etiqueta-seccion`** (`h3|h4|p.c-etiqueta-seccion--{tono}`, `__icono`, `__nota`, `como` h3|h4|p): el `.sec-t` / `.ab-k` del prototipo (`A:79`, `A:129-131`, `A:50`): `font-size-3`, `font-weight-bold`,
  `text-transform: uppercase`, `letter-spacing-ancho`, color `pizarra-5`; con tono `peligro` rojo (`.ab-k.val`), `acento` indigo (`.ab-k.rn`), etc. (usar `texto` del tono y `u.tonos-*`); `margin` de `margin-6` arriba y `margin-2`
  abajo (`A:79`: `margin: 22px 0 6px` → `margin-8`/`margin-4`; el primero de un panel no lleva margen superior: lo resuelve el contenedor con `:first-child`). `__nota` (`small`): `font-weight-medium`,
  `text-transform: none`, `letter-spacing-normal` (`A:131`). `__icono`: tamaño `icon-size-2`, `margin-right: margin-2`.
- **`mlt-fila-dato`** (`div.c-fila-dato` + `--estrecho|--normal|--ancho`, `--mono`; `__etiqueta`, `__valor`, ranura `[extra]`): dos columnas (`.wt` `A:216` 74 px / `.rr` `A:132` 88 px). Columnas:
  `grid-template-columns: <ancho de etiqueta> 1fr` con `gap` `margin-2`/`margin-4` (este es uno de los pocos `display: grid` permitidos: es una tabla de dos columnas de datos). Los tres anchos son tokens de diseño con
  literal en la cabecera (`--fila-dato-ancho-estrecho: 74px`, `-normal: 88px`, `-ancho: 120px`, «medida del prototipo, sin token de sistema»). `__etiqueta`: `font-size-3`, `font-weight-bold`, mayúsculas, `pizarra-5`, `padding-top`
  `padding-2` (`A:217`). `__valor`: `font-size-5`, `line-height-normal`. `--mono`: monoespaciada. Ranura `[extra]`: ocupa la segunda columna (`grid-column: 2`, `A:141-146`).

## Referencia del prototipo

`C:166-172`, `A:50`, `A:79`, `A:129-131`, `A:132-147`, `A:216-217`, `A:257`.

## Criterios de aceptación

- `mlt-check` sin marcar es un cuadrado gris; `ok` verde con ✓ blanco; `cambio` ámbar con «!»; `automatico` no reacciona.
- Una etiqueta de sección en `peligro` y en `acento` se ve del color de su tono y en mayúsculas.
- `mlt-fila-dato` con los tres anchos alinea valores en una columna.
- Sin `px`/hex fuera de tokens de diseño comentados; cada `.scss` < 4 kB.

## Tests esperados

Ninguno nuevo. Los de `check`, `etiqueta-seccion` y `fila-dato` siguen en verde.

## Fuera de alcance de la tarea

`mlt-revision-check` (que envuelve a `mlt-check`: tarea 15); los tonos y mixins (01).
