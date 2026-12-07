---
description: Tarea 07 de la Fase 5 - shared/ui/componentes - estilo de las tres insignias genéricas (chip, contador, punto) con los seis tonos, formas, tamaños y estados del prototipo.
---

# 07 · Insignias: chip, contador y punto

## Objetivo

`mlt-chip`, `mlt-contador` y `mlt-punto` son el mismo patrón visual (etiqueta o marca pequeña con tono) y cubren los chips `R-01`, `VAL-04`, las prioridades, los contadores `3/12`, los puntos de estado y
las chips de entidad del prototipo. Se estilan con los mismos tonos (`u.tonos-*`).

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`: crear `chip/chip.scss`, `contador/contador.scss`, `punto/punto.scss` y añadir `styleUrl` al `.ts` de cada uno.

## Contrato

Clases ya en las plantillas (no cambian):

- **`chip`** (`chip.ts:31-39`, sobre `<a>`, `<button>` o `<span>`): `c-chip`, `--{tono}`, `--mono`, `--pildora`, `--pequeno`, `--invertido`, `--tachado`, `__icono` (`mat-icon` del `iconoFinal`).
  - Base = `.ref` (`C:18`): `font-size-3`, `font-weight-semibold`, `line-height` 1, `padding` 4/8 → `padding-2` / `padding-4` (3/6 redondeado), `border-radius-4`, `border-width-fino`, color/fondo/borde del tono,
    `white-space: nowrap`, `vertical-align` de línea, `text-decoration: none`.
  - `--mono`: monoespaciada (`C:18`). `--pildora`: `border-radius-8` y `text-transform: uppercase` con `letter-spacing-medio` (`C:22` `.prio`; pero el uppercase solo si lo pide `mlt-colocacion-automatica`: **no**; solo
    `border-radius-8`). `--pequeno`: `font-size-1` y `padding-0`/`padding-2` (`C:114`, el chip de una miniatura). `--invertido`: fondo `fuerte`, texto `sobre-fuerte` (`A:235` el chip del item activo se invierte;
    `A:106` la chip de entidad oscura = tono `oscuro`). `--tachado`: `text-decoration: line-through` (`C:25` `.prio-fuera-de-alcance`).
  - **Pulsable / enlace** (`<a>` y `<button>`): `cursor: pointer`; `:hover` sube 1 px y refuerza el fondo (`C:19`; como estado privado: `transform: translateY(...)` es geometría, el desplazamiento va en un token);
    `:focus-visible` con el contorno global. `__icono`: `font-size` y `width/height` de `--mlt-sys-icon-size-1`, margen izquierdo `margin-2` (`A:108` la flecha «→» con `opacity` reducida).
- **`contador`** (`contador.ts:18-23`): `c-contador`, `--{tono}`, `--circulo`, `--invertido`. Base = `.hs-rev-n` (`C:173-174`): `font-size-3`, mono, `font-weight-semibold`, `padding` 4/8, `border-radius-8`, color `texto`
  sobre `fondo`; el tono `exito` es el «done» verde sólido (`C:174`: usar `--invertido` + `exito`, o que el tono `exito` sea sólido: decidir con lo que ya hace `mlt-revision-progreso`, que pasa `exito`/`neutro`
  según estén todos hechos: **`exito` debe verse verde sólido con texto blanco** y `neutro` gris suave). `--circulo` = `.cut-n` (`A:188`): círculo de `width-6`/`height` (≈ 19 px → 20) centrado, `padding: 0`.
- **`punto`** (`punto.ts:17-23`): `c-punto`, `--{tono}`, `--pequeno`, `--halo`, `--cuadrado`. Base = círculo en `fuerte` de ancho y alto iguales (`A:14` `.status::before`, `A:65` el punto de regla de 7 px →
  `--pequeno` = `width-3` (8 px; `A:65` el punto de regla, 7 px) y el normal = `width-4` (12 px)); `--halo`: `box-shadow` de anillo con `border-width-grueso` en `fondo` del tono (`A:14`);
  `--cuadrado`: `border-radius-2` (`A:40` leyenda de 10 px, radio 3).
  El punto de inicio/fin de un diagrama de estados (`A:226-227`, 22 y 26 px) lo estila `diagrama-estados` (tarea 23) con sus propios tokens de tamaño; aquí solo el punto genérico.
- Los tres: `u.tonos-tokens('<bloque>')`, estado privado `--<bloque>-privateState-{texto,fondo,borde,fuerte,sobre-fuerte}` y `u.tonos-estado('<bloque>')`.

## Referencia del prototipo

`C:17-25` (`.ref`, `.prio`), `C:114` (`.wf-mini .ref`), `C:166-174` (`.hs-rev-n`), `A:14`, `A:18-19`, `A:40`, `A:65`, `A:106-108`, `A:188`, `A:225-227`.

## Criterios de aceptación

- `mlt-chip` en los seis tonos, con `mono`, `pildora`, `pequeno`, `invertido`, `tachado` y `iconoFinal` se ve distinto en cada variante y legible; un chip `enlace`/`pulsable` reacciona al ratón y al teclado.
- `mlt-contador` con `exito` es verde sólido y con `neutro` gris suave; con `forma="circulo"` es un círculo.
- `mlt-punto` en sus formas y tamaños; con `halo` lleva un anillo.
- Un solo `@include u.tonos-tokens/estado` por componente (nada de `@each` copiado).
- Cada `.scss` < 4 kB; sin `px`/hex fuera de tokens.

## Tests esperados

Ninguno nuevo. Los de `chip`, `contador` y `punto` siguen en verde.

## Fuera de alcance de la tarea

Los componentes que los envuelven (`mlt-ref`, `mlt-chip-tipo`, `mlt-revision-progreso`: tareas 15 y 17); `mlt-etiqueta-seccion` y `mlt-check` (08).
