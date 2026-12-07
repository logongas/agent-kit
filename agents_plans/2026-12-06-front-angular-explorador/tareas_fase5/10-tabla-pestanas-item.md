---
description: Tarea 10 de la Fase 5 - shared/ui/componentes - estilo de tabla, pestanas y vista-partida-item, y cambio sobre vista-partida-item para que su contenido proyectado (el chip P-nn) salga antes del título como en el prototipo.
---

# 10 · Tabla, pestañas e ítem de la vista partida

## Objetivo

Los tres componentes que dan forma a casi todas las páginas de lista: la tabla de campos, las pestañas Flujo/Escenarios y el elemento clicable de la lista de la izquierda.

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`:

- Crear `tabla/tabla.scss`, `pestanas/pestanas.scss`, `vista-partida-item/vista-partida-item.scss` y añadir `styleUrl` al `.ts` de cada uno.
- **Cambio sobre la Fase 3**: `vista-partida-item/vista-partida-item.html` (hoy `[progreso]`, título, **contenido por defecto**, sub): el contenido por defecto (el chip `P-nn` / `R-nn` / `VAL-nn`) pasa a ir
  **antes del título**, como en el prototipo (`A:235`: `.split-item .ref` va delante y con `margin-right`). La API (inputs, ranura `[progreso]`) no cambia. Actualizar su `.spec.ts` si comprueba el orden, sin debilitarlo.

## Contrato

- **`mlt-tabla`** (`table[mat-table].c-tabla`, `c-tabla__celda`, `--numerica`, `--destacada`, `c-tabla__fila`, `--pulsable`, `mat-card.c-tabla__tarjeta` cuando `conTarjeta`; filas `mat-header-row`/`mat-row`): es `.ftable`
  (`A:68-72`).
  - Cabecera (`th`): `font-size-3`, `font-weight-bold`, mayúsculas, `letter-spacing-ancho`, `pizarra-5`, `text-align: left`, borde inferior `border-width-fino` `pizarra-8`, `padding-2`/`padding-4` (la altura de Material
    sale de `mat.table-overrides`, tarea 03; aquí solo lo que no tiene token).
  - Celdas (`td`): `padding-4`, borde inferior fino `pizarra-8`, `vertical-align: top`, `font-size-5`. `--destacada` = `td:first-child` (`A:71`): monoespaciada, `font-weight-semibold`. `--numerica`: `text-align: right` y
    `font-variant-numeric: tabular-nums`.
  - `--pulsable`: `cursor: pointer`, `:hover` con fondo `pizarra-9`, `:focus-visible` con contorno global.
  - `c-tabla__tarjeta` (el `mat-card` cuando `conTarjeta`): sin padding extra de Material (el contenido ya lleva el suyo); `overflow-x: auto` para que la tabla no desborde.
- **`mlt-pestanas`** (`nav[mat-tab-nav-bar].c-pestanas`, `a[mat-tab-link]`, `small.c-pestanas__contador`, `mat-tab-nav-panel.c-pestanas__panel`): es `.cu-tabs`/`.cu-tab` (`A:191-195`). Lo grueso lo da
  `mat.tabs-overrides` (tarea 03: indicador `principal-4`, divisor fino, peso bold, activa `principal-4`, inactiva `pizarra-5`). Aquí: `__contador` (`small`): `font-weight-medium`, `margin-left: margin-2`,
  `font-size-3`; `__panel`: `padding-top: padding-6` (`A:198`: 14 → 12). Nada de `.mdc-*`.
- **`mlt-vista-partida-item`** (`a.c-vista-partida-item` + `--activo`; `__titulo`, `__sub`; ranura `[progreso]`, contenido por defecto): es `.split-item` (`A:231-236`):
  - `a` en bloque: `display: block` (un enlace, no flex de layout), `padding-6` vertical y `padding-7` horizontal (10/14 del prototipo), `border-radius-5`, borde fino `pizarra-8`, fondo `blanco-9`,
    color `pizarra-1`, `text-decoration: none`, `font-weight-bold`; `:hover`: borde `principal-4`; `:focus-visible` contorno global.
  - `--activo`: fondo y borde `principal-4`, texto `blanco-9` (`A:233`); el chip proyectado se invierte en blanco (`A:235`) pidiéndolo quien lo proyecta con `[invertido]` (aquí no se toca el chip; si no se puede, se deja tal cual y se anota).
  - El contador de progreso `[progreso]` se coloca a la derecha en la misma línea que el título (`A:137`: `float: right`): la ranura va primero en el DOM; usar **`order`** + `display: flex; flex-wrap: wrap` en el `a`
    (este `display: flex` es de colocación interna del propio componente: comentarlo) o un `grid`. El título puede ocupar el espacio con `flex: 1`.
  - `__sub` = `small` (`A:236`): `display: block`, `font-size-3`, `font-weight-normal`, `pizarra-5`, `margin-top: margin-2`; en `--activo`, `blanco-9` con `opacity: var(--mlt-sys-opacity-fuera)` (el `rgba(255,255,255,.8)` del prototipo).
  - Hay que respetar que el componente solo existe dentro de `mlt-vista-partida` (que ya le da el ancho y la separación; tarea 05).

## Referencia del prototipo

`A:68-75`, `A:137`, `A:191-195`, `A:229-239`. Capturas: `A-explorador_datos-Cuenta.png` (tabla de campos), `A-explorador_casos-CU-04.png` (pestañas), `A-explorador_pantallas.png` (lista con chip delante).

## Criterios de aceptación

- La tabla de campos tiene cabecera en mayúsculas gris, filas con línea fina y primera columna monoespaciada; la fila pulsable reacciona.
- Las pestañas se ven como las del prototipo (activa indigo con raya inferior; contador pequeño).
- El ítem activo es indigo con texto blanco; el chip `P-nn` sale **antes** del título; el contador de progreso queda a la derecha.
- Sin `px`/hex fuera de tokens; cada `.scss` < 4 kB.

## Tests esperados

`vista-partida-item.spec.ts` se actualiza si el orden de los nodos importa (sigue comprobando título, sub, `[progreso]`, `aria-current` y `data-ask`). Los de `tabla` y `pestanas` siguen en verde.

## Fuera de alcance de la tarea

`mlt-vista-partida` (tarea 05); `mat.table-overrides` y `mat.tabs-overrides` (03); las páginas que usan estos componentes.
