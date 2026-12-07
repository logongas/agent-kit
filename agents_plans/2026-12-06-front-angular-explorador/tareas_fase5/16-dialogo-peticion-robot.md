---
description: Tarea 16 de la Fase 5 - shared/common - estilo del diálogo de petición (dónde, texto, vista previa, pie con botones) y del robot (z-index del sistema y aspecto del aviso de enviado), con los botones de texto pasados a outlined.
---

# 16 · Diálogo de petición y robot

## Objetivo

Que pedir un cambio a Claude se vea como en el prototipo (`.hs-ask-*`): cabecera con el robot, «Sobre qué» como cadena de chips, texto, vista previa plegable y botones Cancelar/Enviar; y que el robot (botón sobre la pieza y botón
fijo) y su aviso de «Enviado» tengan el aspecto del sistema.

## Ficheros a crear o modificar

En `front/src/app/shared/common/`:

- Crear `dialogo-peticion/dialogo-peticion.scss` y añadir `styleUrl` a `dialogo-peticion.ts`.
- Modificar `robot/robot.scss` (hoy 11 líneas: `--robot-sobre-z-index: 1100` literal) y, si hace falta, `robot/robot.ts` (`MatSnackBar.open(..., { duration: 3200, panelClass })`) para el estilo del aviso.
- **Cambio sobre la Fase 4**: `dialogo-peticion/dialogo-peticion.html`: el botón «Cancelar» pasa de `matButton` (texto) a `matButton="outlined"` (el prototipo lo pinta con borde, `C:159`); «Enviar» sigue `matButton="filled"`.
  Actualizar su `.spec.ts` solo si comprueba el atributo.

## Contrato

- **`dialogo-peticion`** (diálogo sin selector; `data-sin-robot`; dentro de `mlt-dialogo`): estructura de `dialogo-peticion.html` (`l-flex` con `col` y gaps, `mlt-etiqueta-seccion`, `mlt-chip` con `›` en un `span`,
  `mlt-campo-edicion` x2, `mlt-tarjeta [plegable] [plegada]` con `pre.c-dialogo-peticion__vista-previa`, `mlt-mensajes`, pie `l-flex--justify-content-flex-end`).
  - `__vista-previa` (`C:156` `.hs-ask-preview`): `white-space: pre-wrap`, fondo `pizarra-9`, borde fino `pizarra-8`, `border-radius-5`, `padding-6`, `font-family` monoespaciada, `font-size-3`, `line-height-normal`,
    `margin: 0`, `overflow: auto`, `max-height` de un token de diseño (`--dialogo-peticion-alto-vista-previa` literal comentado, p. ej. 240px «medida del prototipo»).
  - La cadena «Sobre qué» (`C:150-152`): ya son `mlt-chip`; el separador `›` (`span[aria-hidden]` sin clase: **añadirle** `class="c-dialogo-peticion__separador"`) en `pizarra-5`.
  - El campo del panel (`C:149` `.hs-ask-pane`: ancho 120 px, mono 13 px): `mlt-campo-edicion` del panel con ancho fijo `--mlt-sys-ancho-…` no existe → token de diseño literal comentado
    `--dialogo-peticion-ancho-panel: 120px` en el contenedor del campo (añadir un `div` o clase al `mlt-campo-edicion` si hace falta).
  - El ancho del diálogo lo fija su servicio (560 px, `maxWidth` 94vw): **no se toca**.
  - Pie: los botones ya salen de `mat.button-overrides`; separación con `l-flex--gap-6`.
- **`robot`** (host `c-robot` + `data-sin-robot`, `c-robot__sobre` con `[style.left.px]`/`[style.top.px]`; dos `mlt-boton-flotante`): `robot.scss` sigue **solo posicional**: `--robot-sobre-z-index: var(--mlt-sys-z-index-robot)`.
  El aspecto de los botones es de `mlt-boton-flotante` (tarea 12). El **aviso de «Enviado»** (`MatSnackBar`, `C:162-163` `.hs-ask-toast`: oscuro, blanco, radio 10, 13.5 px) sale de `mat.snack-bar-overrides` (tarea 03):
  no hace falta `panelClass` salvo que se necesite centrarlo abajo (`horizontalPosition: 'center'`, `verticalPosition: 'bottom'` en `robot.ts`: **ya son los valores por defecto de Material**; comprobarlo).

## Referencia del prototipo

`C:139-163`. Capturas: no hay del diálogo; comparar con `A-explorador.html` abriendo el robot (`A-explorador.html` real, `C:144-163`).

## Criterios de aceptación

- El diálogo de petición se ve ordenado: título, «Sobre qué» con chips encadenados, textarea, «Vista previa» plegable con la caja mono, pie con Cancelar (borde) y Enviar (relleno indigo).
- El robot sigue funcionando (aparece sobre la pieza, el fijo abre el diálogo); el aviso «🤖 Enviado a …» sale oscuro abajo y se va a los 3,2 s.
- `robot.scss` no tiene `px` ni números; `.scss` < 4 kB.

## Tests esperados

`dialogo-peticion.spec.ts` se actualiza solo si comprueba el atributo de Cancelar. `robot.spec.ts` y el de `robot-objetivo.ts` siguen en verde.

## Fuera de alcance de la tarea

El botón flotante (12); `mat.snack-bar-overrides` (03); la lógica del robot y su contexto (`robot-objetivo.ts`); `POST /api/Peticion`.
