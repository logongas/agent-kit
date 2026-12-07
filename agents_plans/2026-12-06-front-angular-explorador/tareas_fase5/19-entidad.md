---
description: Tarea 19 de la Fase 5 - features entidad y diagrama-entidad - estilo de ficha-entidad (cabecera, campos, relaciones, reglas, operaciones), operacion (la caja de una acción con sus VAL/RN) y diagrama-entidades (la caja de entidad del diagrama).
---

# 19 · Entidad: ficha, operación y diagrama

## Objetivo

La ficha de una entidad (en `/entidades` y en su diálogo de detalle), la tarjeta de cada operación y la caja de entidad que se dibuja dentro del diagrama.

## Ficheros a crear o modificar

Crear (y añadir `styleUrl` al `.ts` de cada uno):

- `front/src/app/features/entidad/componentes/ficha-entidad/ficha-entidad.scss`
- `front/src/app/features/entidad/componentes/operacion/operacion.scss`
- `front/src/app/features/diagrama-entidad/componentes/diagrama-entidades/diagrama-entidades.scss`

## Contrato

- **`mlt-diagrama-entidades`** (`c-diagrama-entidades` con `l-flex col g2`; `__entidad`, `__cabecera` (`l-extremo` con `<b>` y el progreso), `__campos` (`ul`), `__campo` (`li` con `l-extremo`), `__campo--calculado`; el campo
  lleva un `mlt-punto acento pequeno` si tiene regla y el tipo con `g--font-monospace`): es `.ent` (`A:58-65`).
  - `__entidad`: `width: var(--mlt-sys-ancho-caja-diagrama)` (210 px), fondo `blanco-9`, borde `border-width-fino` (1.5) `pizarra-7`, `border-radius-6`, `box-shadow-2`, `overflow: hidden`, `cursor: pointer`;
    `:hover` borde `principal-4` (`A:59`). `mlt-diagrama` pone el resaltado (`near`/`sel`) en la caja contenedora (tarea 13).
  - `__cabecera` (`A:60`): fondo `pizarra-2`, texto `blanco-9`, `padding-4`/`padding-6`, `font-weight-bold`; el contador de progreso dentro (`A:138`): `mlt-revision-progreso` sobre fondo oscuro: redefinir el token
    `--contador-tono-neutro-fondo`/`-texto` desde aquí (`pizarra-3` / `blanco-9`).
  - `__campos` (`A:61`): `list-style: none`, `margin: 0`, `padding: padding-2 0`, monoespaciada, `font-size-3`. `__campo` (`A:62`): `padding: padding-0 padding-6`, `gap`. El nombre (`b`): `white-space: nowrap`, `flex: none`;
    el tipo (`span`): `pizarra-5`, `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`. `__campo--calculado b` (`A:64`): `font-style: italic; color: pizarra-5`.
- **`mlt-ficha-entidad`** (`__cabecera` (`l-flex`), `__datos`, `__acciones`, `__fila--relacion` (viene de `claseFila`, dentro de `mlt-tabla`: **sin estilo**: el prototipo no distingue las filas de relación, `rel-row`
  sin regla; el gancho se queda); `mlt-dos-paneles` con `izquierda` = datos y `derecha` = operaciones): es la ficha `.det`/`.scr-dlg-*` (`A:91-105`, `A:150-153`):
  - `__datos` (columna izquierda, `A:96`): fondo `pizarra-9`, `border-radius-6`, `padding` de `padding-8`/`padding-9` (la ficha se ve en un panel gris claro a la izquierda y blanco a la derecha); `__acciones` (derecha):
    sin fondo, `padding-8`. Dentro del diálogo, `padding` mayor lo da `mlt-dialogo`; no duplicar.
  - `__cabecera` (`A:91`): `margin-bottom: margin-7`, el título en `font-size-8`.
  - La tabla de campos (`mlt-tabla [conTarjeta]="false"`) ya la estila la tarea 10; la columna «Tipo» con chips (`mlt-chip mono`) enlaza a estados: sin más.
- **`mlt-operacion`** (`c-operacion` sobre un `mlt-tarjeta`, `--no` (no permitida, `discontinua`), `__titulo` (`b`), `__cabecera` (`l-extremo`), `__actor`; `mlt-grupo-reglas` `val`/`rn`, `mlt-chip mono` «Puede enviar:»): es
  `.ab` (`A:121-131`): tarjeta con `padding-6`/`padding-7`, `margin: margin-6 0`, `border-radius-6`; `__titulo` `font-size-6` (`A:124`: 15 → 16), `font-weight-bold`; `__actor` (`A:125` `.who`): `font-size-3`, `pizarra-5`;
    los requisitos a la derecha (`A:126` `.reqs`) ya los coloca `l-extremo`; «Puede enviar:» (`A:127-128`): `font-size-3`, `pizarra-5` con los `code` en `mlt-chip mono` (fondo `pizarra-9`, `border-radius-3`);
    `--no` (`A:122-123`): `padding-4`/`padding-7`, `font-size-5`, color `pizarra-5`, fondo `transparent`, borde discontinuo (la tarjeta `discontinua` ya lo da: tarea 09), el título en `pizarra-1` con `margin-right: margin-2`.
    Redefine los tokens `--tarjeta-*` desde aquí si hace falta (nunca estado privado ni `::ng-deep`).

## Referencia del prototipo

`A:58-65` (caja de entidad), `A:68-78` (tabla y relaciones), `A:91-105` (ficha), `A:121-147` (`.ab`, `.rr`). Capturas: `A-explorador_datos-Cuenta.png`, `A-explorador_datos.png`, `A-explorador_datos-Transferencia.png`.

## Criterios de aceptación

- En el diagrama de entidades cada caja tiene cabecera oscura con el nombre y el progreso, campos monoespaciados a dos extremos (nombre · tipo), los calculados en cursiva y un punto indigo si tienen regla; pasar el ratón la resalta.
- La ficha de una entidad muestra su cabecera, la tabla de campos en un panel gris claro y las operaciones en tarjetas con su actor, sus VAL (rojo) y RN (indigo).
- Las operaciones «no se permite» se ven discontinuas y atenuadas.
- Sin `px`/hex fuera de tokens; cada `.scss` < 4 kB.

## Tests esperados

Ninguno nuevo. Los specs de `ficha-entidad`, `operacion`, `diagrama-entidades` y `dialogo-entidad` siguen en verde.

## Fuera de alcance de la tarea

`mlt-tarjeta`, `mlt-tabla` y `mlt-diagrama` (09, 10, 13); el diálogo de entidad en sí (`dialogo-entidad`: usa `mlt-dialogo` ya estilado); las páginas.
