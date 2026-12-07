---
description: Tarea 20 de la Fase 5 - features pantalla y diagrama-pantalla - estilo de tarjeta-pantalla, ficha-pantalla, accion-pantalla, alternativa y diagrama-pantallas (todo lo de una pantalla salvo el boceto).
---

# 20 · Pantalla: tarjeta, ficha, acción y alternativa

## Objetivo

La tarjeta miniatura de una pantalla (diagramas y árbol de casos), la ficha de pantalla (datos, boceto, pendiente, «Qué puedes hacer aquí» con sus acciones y alternativas) y el contenedor del diagrama de pantallas.

## Ficheros a crear o modificar

Crear (y añadir `styleUrl` al `.ts` de cada uno):

- `front/src/app/features/pantalla/componentes/tarjeta-pantalla/tarjeta-pantalla.scss`
- `front/src/app/features/pantalla/componentes/ficha-pantalla/ficha-pantalla.scss`
- `front/src/app/features/pantalla/componentes/accion-pantalla/accion-pantalla.scss`
- `front/src/app/features/pantalla/componentes/alternativa/alternativa.scss`
- `front/src/app/features/diagrama-pantalla/componentes/diagrama-pantallas/diagrama-pantallas.scss`

## Contrato

- **`mlt-tarjeta-pantalla`** (`c-tarjeta-pantalla` sobre `mlt-tarjeta [pulsable]`; `__cabecera` (`l-extremo`: izquierda chip `P-nn` acento mono + `__nombre`, derecha `mlt-revision-progreso`); `mlt-wireframe [mini]`): es `.scr`
  (`A:81-84`): `width: var(--mlt-sys-ancho-caja-diagrama)` (210 px) y, si el boceto es de sistema (`.wf-sistema`), `var(--mlt-sys-ancho-caja-diagrama-ancha)` (320 px; `A:82`: `:has(.wf-sistema)` — usar `:has()` o una
  clase `--sistema` si la plantilla ya la tiene; comprobar `tarjeta-pantalla.html`: si no, añadirla), `padding-4`, `border-radius-6`, borde `border-width-fino` `pizarra-7`, `box-shadow-2` (los tokens `--tarjeta-*`
  redefinidos desde aquí); `:hover` borde `principal-4`... (`A:83`: `var(--c-P)` es gris → `pizarra-5`). `__nombre` (`A:84`): `font-size-3`, `font-weight-bold`, `margin-bottom: margin-2`. **Arreglo pendiente de la Fase 3**:
  el chip `P-nn` va **delante** del nombre (ya lo coloca la plantilla; solo comprobar).
- **`mlt-ficha-pantalla`** (`__cabecera` (`l-flex`), `__datos`, `__boceto`, `__pendiente`, `__acciones`; `mlt-dos-paneles` con datos+boceto a la izquierda y acciones a la derecha; chips de entidad `mlt-chip tono=oscuro enlace
  iconoFinal="arrow_forward"`): es la ficha `.scr-dlg-*` (`A:86-119`): mismo patrón que la ficha de entidad (tarea 19): `__datos` fondo `pizarra-9`, `padding-8`/`padding-9`, `border-radius-6`; `__acciones` sin fondo;
  `__boceto` (`A:99-100`): `margin-top: margin-7`; `__pendiente`: `mlt-nota`/texto con el chip; los chips de entidad (`A:106-108` `.ent-chip`) son `mlt-chip` `oscuro` con la flecha (`iconoFinal`), con `margin: 0 margin-2 margin-2 0`.
- **`mlt-accion-pantalla`** (`c-accion-pantalla` sobre `mlt-tarjeta`; `__cabecera` (`l-extremo`: texto + `mlt-ref` derecha), `__reglas` (`l-flex col g1`); `mlt-operacion [conEntidad] [sinId]`, `mlt-regla-fila`, `mlt-alternativa`): es
  `.acc`/`.acc-h` (`A:109-112`): `__cabecera` `font-size-6`, `font-weight-semibold`, `line-height-normal`; separación entre acciones con borde inferior fino `pizarra-8` y `padding` 12/14 → `padding-6`/`padding-7`
  (la tarjeta ya hace de caja: **sin duplicar borde**: si la tarjeta lo trae, el separador va solo entre acciones); `__reglas` (`A:114` `.acc-rule`): `margin-left: margin-6`.
- **`mlt-alternativa`** (`c-alternativa` con `l-flex col g1`, `__condicion` (`l-flex wrap ai-c g1` con `mlt-contador «Si» pildora`, texto y ref), `__resultado`; `mlt-llamada cita`): es `.scr-alt` (`A:113-119`): `margin: margin-4 0 0 margin-6`,
  `font-size-5`; el contador «Si» (`.n` redondo gris `A:116`) es `mlt-contador` `neutro`; `__resultado` (`A:117`): `margin-left: margin-10`; el mensaje en `mlt-llamada cita` ya lleva las `«»` y la barra (tarea 06).
- **`mlt-diagrama-pantallas`** (`c-diagrama-pantallas` con `l-flex col g2`; `mlt-aviso`, `mlt-diagrama`, `mlt-tarjeta-pantalla [progreso]`): contenedor sin aspecto propio. Si no hace falta ninguna regla, **no se crea** el `.scss`.

## Referencia del prototipo

`A:81-119`. Capturas: `A-explorador_pantallas-P-03.png`, `A-explorador_pantallas-P-05.png`, `A-explorador_pantallas-Transferencias.png`, `drag-pantallas.png`.

## Criterios de aceptación

- Una caja de pantalla en el diagrama es una tarjeta de 210 px (320 px las de sistema) con el chip `P-nn`, el nombre, su progreso y la miniatura del boceto; pasar el ratón la resalta.
- La ficha de una pantalla enseña datos y boceto en un panel gris a la izquierda y «Qué puedes hacer aquí» a la derecha, con cada acción separada y sus alternativas numeradas bajo ella.
- Los chips de entidad son oscuros con flecha.
- Sin `px`/hex fuera de tokens; cada `.scss` < 4 kB.

## Tests esperados

Ninguno nuevo (si se añade una clase `--sistema` a `tarjeta-pantalla.html`, su spec sigue verde). Los specs de los cinco componentes y de `dialogo-pantalla` siguen en verde.

## Fuera de alcance de la tarea

El boceto (21); `mlt-operacion` y `mlt-regla-fila` (19, 18); `mlt-tarjeta` (09); `mlt-diagrama` (13).
