---
description: Tarea 13 de la Fase 5 - shared/ui/componentes/diagrama - el aspecto del diagrama genérico (aristas, etiquetas, multiplicidades, resaltado por cercanía, caja seleccionada, arrastre y lienzo punteado) sobre su .scss estructural, con el z-index del sistema.
---

# 13 · Diagrama

## Objetivo

`mlt-diagrama` ya tiene un `diagrama.scss` **estructural** (posiciones absolutas, `stroke: currentColor`, cursor de arrastre). Falta lo visual: colores de las aristas, etiquetas, resaltado (`near`/`sel`/`on`/`foco`),
la sombra al arrastrar y el lienzo punteado; y quitar el `z-index: 5` literal (línea 45).

## Ficheros a crear o modificar

- `front/src/app/shared/ui/componentes/diagrama/diagrama.scss` (76 líneas hoy; **ampliar sin romper lo estructural**: la geometría, `translate(-50%,-50%)`, `pointer-events: none`, etc. se queda).

## Contrato

Clases que pone la plantilla (`diagrama.html`, `diagrama.ts`) y que **hoy no tienen regla**: `c-diagrama--foco`, `__arista--both|--on|--dir-fwd|--dir-rev`, `__caja--near|--sel`, `__etiqueta--both|--on|--dir-fwd|--dir-rev`,
`__etiqueta-fwd|-sep|-back`, `__multiplicidad--on`, y `arista.cls` (clase libre que pone quien usa el diagrama).

- **Tokens de diseño en `.c-diagrama`** (primeras líneas, con el patrón de estructura de la fase): `--diagrama-arista-color` (= `pizarra-6`, `C:120` `#a3a9b8`), `--diagrama-arista-color-activa` (= `principal-4`),
  `--diagrama-arista-grosor` / `-activa` (`C:121`: 1.6 → `border-width-medio`; `C:125`: 2.4 → `border-width-grueso`), `--diagrama-etiqueta-fondo` (= `pizarra-9`, `C:122` `var(--bg)`), `--diagrama-etiqueta-color` (= `pizarra-5`),
  `--diagrama-multiplicidad-color` (= `pizarra-4`, `C:132`), `--diagrama-opacidad-apagada` (= `opacity-apagado`, `C:123`: .25), `--diagrama-opacidad-aristas-apagadas` (= `opacity-fantasma`, `C:124`: .12),
  `--diagrama-sombra-seleccion` / `-arrastre` (= `box-shadow-3` / `box-shadow-4`, `C:127`, `C:135`), `--diagrama-anillo-seleccion` (= `border-width-grueso` `principal-4`), `--diagrama-z-index-arrastre`
  (= `var(--mlt-sys-z-index-arrastre)`), `--diagrama-transicion` (= `--mlt-sys-transicion-normal`).
- **Aristas**: `color: var(--diagrama-arista-color)` en `__arista` (el `path` ya tiene `stroke: currentColor` y las flechas `fill: currentColor`); `stroke-width` del token; `--on` → color y grosor activos
  (`C:125`); `transition` de stroke y opacidad (`C:121`).
- **Etiquetas** (`__etiqueta`, `C:122`, `C:129-131`): fondo `etiqueta-fondo`, `padding-0`/`padding-2`, `border-radius-4`, `font-size-3`, color `etiqueta-color`; `--on`: color `principal-4` y `font-weight-semibold` (`C:126`);
  `__etiqueta-fwd`/`-back`/`-sep` en `pizarra-6`; con `--dir-fwd` se ocultan `__etiqueta-back` y el separador, con `--dir-rev` `__etiqueta-fwd` y el separador (`C:130-131`: son `display: none`, único uso de `display`
  aquí). **Multiplicidades** (`C:132-133`): monoespaciada, `font-size-3`, `font-weight-bold`, `--multiplicidad-color`; `--on` en `principal-4`.
- **Resaltado**: `.c-diagrama--foco` (hay una caja o arista resaltada): `__caja:not(__caja--near)` con `opacity-apagado`, `__arista:not(--on)`, `__etiqueta:not(--on)` y `__multiplicidad:not(--on)` con
  `opacity-fantasma` (`C:123-124`, `C:133`); las transiciones con `--diagrama-transicion`. `__caja--sel` (`C:127`): `box-shadow` = anillo `anillo-seleccion` + `sombra-seleccion`.
  `--arrastrando .__caja--arrastrando` (`C:135`): `box-shadow-arrastre` y `z-index` del token (sustituye al `5` literal).
  **Con etiquetas solo al resaltar** (`C:128`, `.hs-labels-hover`): lo decide el componente que usa el diagrama; aquí solo que `__etiqueta` y `__multiplicidad` tengan `transition: opacity` para aparecer.
- **Lienzo punteado** = `.canvas` (`A:66`): `background-image: radial-gradient(circle, <pizarra-7> 1px, transparent 1px)` con `background-size` de `margin-8` (18 → 20) y fondo `pizarra-9`, `border-radius-6`, borde fino
  `pizarra-8`. Va en `.c-diagrama`; los números del gradiente salen de tokens de diseño comentados (`--diagrama-lienzo-punto`, `-tamano`).
- **`arista.cls`**: no tiene estilo propio (es un gancho de quien usa el diagrama); documentarlo en la cabecera si alguna feature lo usa (`grep -rn "cls:" features`).
- Sigue siendo `ViewEncapsulation` por defecto: `.c-diagrama__arista path` etc. se alcanzan porque están en su plantilla.

## Referencia del prototipo

`C:116-136`, `A:66`. Capturas: `A-explorador_datos.png`, `A-explorador_pantallas-Transferencias.png`, `drag-datos-1.png`, `drag-pantallas.png`.

## Criterios de aceptación

- Aristas grises finas; al pasar el ratón por una caja, esta y sus vecinas siguen visibles, el resto se apaga y sus aristas/etiquetas quedan casi invisibles; las aristas activas son indigo y más gruesas.
- Una caja seleccionada lleva un anillo indigo; al arrastrar proyecta sombra y queda sobre las demás.
- El lienzo es punteado. La colocación (cálculo, SVG) no cambia: `diagrama-layout` y sus tests intactos.
- Sin `z-index`/`px` literales fuera de tokens de diseño comentados; `.scss` < 4 kB.

## Tests esperados

Ninguno nuevo. `diagrama.spec.ts` y `diagrama-layout.spec.ts` siguen en verde.

## Fuera de alcance de la tarea

El cálculo de rutas; el contenido de las cajas (`diagrama-entidades`, `diagrama-pantallas`, `diagrama-estados`: tareas 19, 20 y 23); la lógica de resaltado.
