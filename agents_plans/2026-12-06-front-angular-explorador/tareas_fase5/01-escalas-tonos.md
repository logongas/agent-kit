---
description: Tarea 01 de la Fase 5 - cambio sobre styles/s01_utilities, s03_base y los usos existentes - las escalas de espacio y de letra no lineales (pasos finos al principio, cada vez más separados) con la migración de sus usos, las escalas que faltan (z-index, transición, opacidad, tamaño de icono, letter-spacing, anchos de layout), los tokens de tono y los mixins u.tonos-tokens y u.tonos-estado.
---

# 01 · Escalas de sistema (espacio y letra nuevos), tonos y mixins

## Objetivo

Que el resto de la fase use tokens `--mlt-sys-*` y no números. (1) Se **redefinen las escalas de espacio y de letra** para que no vayan de 4 en 4 / de 2 en 2 sino con pasos finos al principio y cada vez más separados
(decisión del usuario: entre 6 px y 8 px de padding hay diferencia, entre 40 y 42 no); (2) se añaden las escalas que **no existen** (el resto ya está y no cambia: color, font-weight, line-height, border-radius,
border-width, box-shadow, width) y (3) los **tonos**, para que `aviso`, `chip`, `contador`, `etiqueta-seccion`, `llamada`, `punto` y `tarjeta` no copien cada uno un `@each` de seis tonos.

## Ficheros a crear o modificar

- Las plantillas (`*.html` de `front/src/app/**`) que usan `l-flex--gap-N` / `l-columns--gap-N` / `g--margin-*-N` / `g--padding-*-N` / `g--font-size-N` (hoy solo `l-flex--gap-1/2/3`: 44, 22 y 5 usos) y los seis `.scss` de componente que
  leen `var(--mlt-sys-margin|padding|font-size-N)` (`vista-partida`, `dos-paneles`, `rejilla`, `pagina`, `boton-flotante`, `dialogo`): **solo el número del índice**, para que se vean igual (tabla de migración abajo).

- `front/src/styles/s01_utilities/_variables.scss` (nuevas escalas y el mapa `$tonos`).
- `front/src/styles/s01_utilities/_mixins.scss` (hoy solo un comentario; el mixin `tonos-tokens` y `tonos-estado`).
- `front/src/styles/s03_base/_system-tokens.scss` (genera los nuevos `--mlt-sys-*` con bucles).
- No hay que tocar `_index.scss` (ya hacen `@forward` de `variables`, `functions` y `mixins`; comprobar que `mixins` se reexporta).

## Contrato

**Escalas redefinidas** (`_variables.scss`: `$margins`, `$paddings`, `$font-sizes`; los bucles de `_system-tokens.scss`, `_l-flex.scss`, `_g-espaciado.scss` y `_g-tipografia.scss` ya las recorren con `list.length`, así que los tokens y clases se generan solos; comprobar que ninguno tiene el
rango escrito a mano):

| Escala | Índices | Valores (px) |
|---|---|---|
| `margin` y `padding` (`--mlt-sys-margin-N`, `--mlt-sys-padding-N`; también `gap`) | 0 – 13 | `0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64` |
| `font-size` (`--mlt-sys-font-size-N`) | 1 – 11 | `10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32` |

Comentar en `_variables.scss` el criterio: «los pasos son finos al principio (donde 2 px se nota) y cada vez más grandes (donde no)».

**Migración de usos** (que nada cambie de aspecto con la migración; las demás tareas afinan después). Mapa índice viejo → índice nuevo, **igual para margin, padding y `gap-N`**:

| viejo (px) | 0 (0) | 1 (4) | 2 (8) | 3 (12) | 4 (16) | 5 (20) | 6 (24) | 7 (28) | 8 (32) | 9 (36) | 10 (40) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **nuevo** (px) | 0 (0) | 2 (4) | 4 (8) | 6 (12) | 7 (16) | 8 (20) | 9 (24) | 10 (32) | 10 (32) | 11 (40) | 11 (40) |

y para `font-size`: viejo `1,2,3,4,5,6,7,8,9,10,11` (10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30 px) → nuevo `1,3,5,6,7,8,8,9,9,10,11` (10, 12, 14, 16, 18, 20, 20, 24, 24, 28, 32 px). Aplicarlo a **todos** los usos del repo
(`grep -rnE 'gap-[0-9]|mlt-sys-(margin|padding|font-size)-[0-9]|g--(margin|padding|font-size)' front/src`), también en los `.spec.ts` si comprueban esas clases (actualizarlos sin debilitarlos). Los ficheros de la wiki
(`agents_wiki/`) **no** se tocan (la Fase 6).

**Escalas nuevas** (nombre de variable SASS a elección, **nombre del token fijo**; las claves son las que usan las demás tareas):

| Token | Valor |
|---|---|
| `--mlt-sys-z-index-arrastre` / `-fijo` / `-robot` | `5` / `900` / `1100` (el overlay de Material es 1000: el botón fijo queda bajo el fondo del diálogo y el robot sobre él) |
| `--mlt-sys-transicion-rapida` / `-normal` | `120ms ease` / `200ms ease` |
| `--mlt-sys-opacity-fantasma` / `-apagado` / `-fuera` / `-deshabilitado` | `.12` / `.25` / `.55` / `.45` |
| `--mlt-sys-icon-size-1` … `-5` | `14px` `16px` `18px` `20px` `24px` |
| `--mlt-sys-letter-spacing-normal` / `-medio` / `-ancho` | `0` / `.03em` / `.05em` |
| `--mlt-sys-ancho-menu` `-lista` `-pagina` `-popover` `-caja-diagrama` `-caja-diagrama-ancha` `-rejilla-estrecha` `-rejilla-normal` `-rejilla-ancha` | `232px` `240px` `1100px` `360px` `210px` `320px` `180px` `260px` `360px` |

**Tonos**: mapa `$tonos` en `_variables.scss` (tono → rol → token de color) y, en `_system-tokens.scss`, los 30 tokens `--mlt-sys-tono-<tono>-<rol>` con los roles `texto` (legible sobre `fondo`), `fondo` (tinte
suave), `borde`, `fuerte` (color sólido: relleno de un chip invertido, un punto, una barra lateral) y `sobre-fuerte` (texto sobre `fuerte`). Valores de partida (el implementador los ajusta solo si el contraste
de `texto` sobre `fondo` o de `sobre-fuerte` sobre `fuerte` queda por debajo de 4.5:1; los apunta en su informe):

| Tono | texto | fondo | borde | fuerte | sobre-fuerte |
|---|---|---|---|---|---|
| `neutro` | pizarra-4 | pizarra-9 | pizarra-8 | pizarra-5 | blanco-9 |
| `acento` | principal-4 | principal-9 | principal-7 | principal-4 | blanco-9 |
| `peligro` | peligroso-3 | peligroso-9 | peligroso-8 | peligroso-4 | blanco-9 |
| `exito` | correcto-2 | correcto-9 | correcto-8 | correcto-3 | blanco-9 |
| `aviso` | aviso-3 | aviso-9 | aviso-6 | aviso-4 | blanco-9 |
| `oscuro` | blanco-9 | pizarra-2 | pizarra-2 | pizarra-2 | blanco-9 |

**Mixins** (en `u`):

- `@mixin tonos-tokens($bloque)`: dentro del elemento raíz del bloque emite, para cada tono y rol, el **token de diseño** `--#{$bloque}-tono-#{$tono}-#{$rol}: var(--mlt-sys-tono-#{$tono}-#{$rol});`.
- `@mixin tonos-estado($bloque)`: dentro del bloque emite los modificadores `&--#{$tono}` que fijan solo el **estado privado**
  `--#{$bloque}-privateState-{texto,fondo,borde,fuerte,sobre-fuerte}: var(--#{$bloque}-tono-#{$tono}-#{$rol});`.
- Ejemplo de uso en un componente (para que las tareas lo copien):
  ```scss
  .c-chip {
    @include u.tonos-tokens('chip');
    --chip-privateState-texto: var(--chip-tono-neutro-texto); // …los cinco, valores por defecto = neutro
    color: var(--chip-privateState-texto);
    background: var(--chip-privateState-fondo);
    @include u.tonos-estado('chip');
  }
  ```
  El mixin `tonos-estado` debe producir selectores `&--neutro`, `&--acento`, `&--peligro`, `&--exito`, `&--aviso`, `&--oscuro` (los valores de `Tono` de `shared/ui/tono.ts`).

## Referencia del prototipo

Colores y tonos: `C:3-8` (variables `--accent`, `--alert`, `--c-ref`), `C:22-25` (`prio`), `C:166-174` (verde y ámbar de `hs-rev`), `A:225-227`. Equivalencias en la tabla de redondeo de `tareas.md`.

## Criterios de aceptación

- `cd front && npx ng build --configuration development` compila y en el CSS final aparecen todos los tokens de las tablas (comprobable con `grep -o '\-\-mlt-sys-tono-[a-z]*-[a-z-]*' front/dist/.../styles*.css | sort -u | wc -l` = 30).
- Los tokens que **no** se redefinen no cambian de nombre ni de valor (`--mlt-sys-border-radius-N`, `--mlt-sys-width-N`, colores, etc.); los de espacio y letra tienen los valores de la tabla y **la app se ve igual que antes** (mismas medidas en px tras la migración; comparar un par de páginas antes y después).
- `grep -rn 'gap-[0-9]' front/src/app --include=*.html` solo da índices de la escala nueva (`gap-2`, `gap-4`, `gap-6`…).
- `u.tonos-tokens` y `u.tonos-estado` se pueden usar desde un `.scss` de componente con `@use '…/styles/s01_utilities/index' as u;` sin otro import.
- Los valores de las escalas salen de listas/mapas de `_variables.scss` y se generan con bucles (como el resto de `_system-tokens.scss`); ningún token escrito a mano en `_system-tokens.scss`.
- Un comentario en `_variables.scss` explica cada escala nueva en una línea.

## Tests esperados

Ninguno nuevo (es SASS). `ng build` y los tests existentes siguen en verde.

## Fuera de alcance de la tarea

Estilar componentes (las demás tareas eligen el token más cercano de la escala nueva); las clases `g--*` nuevas (no se crean); el reset y la tipografía (tarea 02); los overrides de Material (03); cambiar los breakpoints; unificar `_dialog.scss` con la wiki (tarea 03).
