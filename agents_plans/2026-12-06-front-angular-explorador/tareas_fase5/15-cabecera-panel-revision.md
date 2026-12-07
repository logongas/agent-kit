---
description: Tarea 15 de la Fase 5 - shared/common - estilo de cabecera-panel (título del panel con check de revisado), colocacion-automatica (el botón ↺), revision-check y revision-progreso (hosts pequeños sobre mlt-check y mlt-contador).
---

# 15 · Cabecera de panel y componentes de revisado

## Objetivo

Los cuatro componentes pequeños de `shared/common` que no son el marco: la cabecera de cada panel, el botón «↺ Colocación automática» y los dos de «revisado» (que ya son composición de `mlt-check` y `mlt-contador`).

## Ficheros a crear o modificar

En `front/src/app/shared/common/`: crear `cabecera-panel/cabecera-panel.scss`, `colocacion-automatica/colocacion-automatica.scss`, `revision-check/revision-check.scss`, `revision-progreso/revision-progreso.scss` y
añadir `styleUrl` al `.ts` de cada uno.

## Contrato

- **`mlt-cabecera-panel`** (`div.c-cabecera-panel.l-extremo`; izquierda con `mlt-revision-check` + `mlt-titulo [nivel]=2`; derecha, el contenido proyectado): es `.split-pane-h` (`A:238`) y `.rev-h` (`A:134`):
  `margin-bottom: margin-4`, la cabecera alinea en vertical (ya lo hace `l-extremo`: `align-items: center`), el título crece. Solo tokens de diseño `--cabecera-panel-margen` y poco más; **no** redefinir el `font-size` de
  `mlt-titulo` salvo para el panel (`A:238`: `h3 { font-size: 17px }` → `font-size-7`): se hace redefiniendo el token `--titulo-…` de la tarea 09 **si existe**; si no, se deja el del título y se anota.
- **`mlt-colocacion-automatica`** (host `c-colocacion-automatica` con `[hidden]`; `mlt-chip [pulsable] forma="pildora"` con el texto «↺ Colocación automática»): es `.rev-bar-btn` (`A:136`). El chip ya trae su aspecto
  (tarea 07); aquí solo `display: inline-block` del host y `margin-left` si hace falta. **`[hidden]` debe ocultarlo** (el reset de la tarea 02 lo garantiza).
- **`mlt-revision-check`** (host `c-revision-check`, `[hidden]` si no existe): `display: inline-flex; align-items: center; gap` (`C:172` `.hs-rev-w`: `display: inline-flex; align-items: center; gap: 5px`, **es un layout de
  alineación del host y se permite** porque hay dos hijos que no colocan `l-*` desde fuera: comentarlo), `flex: none`, `gap: margin-2`. `mlt-check` y `mlt-revision-progreso` hijos ya traen su estilo.
- **`mlt-revision-progreso`** (host sin clase, `[hidden]` si `!total`; pinta un `mlt-contador`): `display: inline-block; flex: none`. Si hace falta una clase de host (`c-revision-progreso`), añadirla con `host: { class }` y
  documentarlo. El tono (`exito` si `hecho`, `neutro` si no) lo da el contador (tarea 07).

## Referencia del prototipo

`A:134`, `A:136`, `A:238`, `C:172-174`.

## Criterios de aceptación

- La cabecera de un panel muestra check + título a la izquierda y los extras proyectados a la derecha, centrados en vertical.
- El botón de colocación automática se ve como una píldora y desaparece cuando no hay posiciones personalizadas.
- El check de revisado y su contador quedan alineados en la misma línea.
- Sin `px`/hex fuera de tokens; cada `.scss` < 4 kB.

## Tests esperados

Ninguno nuevo. Los specs de los cuatro siguen en verde.

## Fuera de alcance de la tarea

`mlt-check`, `mlt-contador`, `mlt-chip` (07 y 08); el marco (14).
