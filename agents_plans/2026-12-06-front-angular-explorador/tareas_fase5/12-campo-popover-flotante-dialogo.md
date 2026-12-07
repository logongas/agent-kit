---
description: Tarea 12 de la Fase 5 - shared/ui/componentes - estilo de campo-edicion (mat-form-field outline), popover, boton-flotante y dialogo, y cambio sobre campo-edicion para usar appearance outline.
---

# 12 · Campo de edición, popover, botón flotante y diálogo

## Objetivo

Los componentes de interacción de `shared/ui`: el campo de texto/área, el globo emergente de las referencias, el botón redondo del robot y el marco de los diálogos.

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`:

- Crear `campo-edicion/campo-edicion.scss` y `popover/popover.scss` (y `styleUrl` en su `.ts`).
- **Modificar** `boton-flotante/boton-flotante.scss` (hoy solo `.c-boton-flotante--fija`: posición fija y `z-index: 900` literal) y `dialogo/dialogo.scss` (ya cumple el patrón; ajustar la cabecera).
- **Cambio sobre la Fase 1**: `campo-edicion/campo-edicion.html`: `<mat-form-field class="c-campo-edicion" appearance="outline">` (hoy sin `appearance` = relleno). Es el aspecto del prototipo (campo con borde fino). Los tokens
  de Material del campo salen de `mat.form-field-overrides` (tarea 03). Actualizar su `.spec.ts` solo si comprueba `appearance`.

## Contrato

- **`mlt-campo-edicion`** (`mat-form-field.c-campo-edicion`, `textarea.c-campo-edicion__area`, `input.c-campo-edicion__texto`, `mat-label`): `display: block; width: 100%`; el área con `resize: vertical`, `font` heredado,
  `font-size-5`, `line-height-normal`. Sin números: el padding interno de `mat-form-field` es de Material.
- **`mlt-popover`** (`div.c-popover[role=dialog]` dentro de `cdkConnectedOverlay`; input `posicion` abajo|arriba, `titulo`): es `.hs-pop` (`C:28-38`). `width` `var(--popover-ancho)` = `--mlt-sys-ancho-popover`; `max-width: 90vw`
  (`vw` es una unidad de viewport: permitida, comentarla); `max-height: 70vh; overflow: auto`; fondo `blanco-9`; borde fino `pizarra-8`; `border-radius-6`; `box-shadow-4`; `padding-7`; `font-size-5`; `line-height-normal`;
  `color: pizarra-1`; **`z-index` no hace falta** (el overlay del CDK ya está en 1000 y `usePopover: false`). Animación de entrada con `--mlt-sys-transicion-rapida` (opacidad + 4 px de desplazamiento → `margin-2`).
  Es el contenedor del overlay (fuera del host): su `.scss` funciona porque `div.c-popover` es de su propia plantilla. Los títulos (`titulo`) en `font-weight-bold`, `font-size-6` (`C:34`).
- **`mlt-boton-flotante`** (`button.c-boton-flotante` + `--fija`, `--pequeno`, `--activo`; `mat-icon` o contenido proyectado, p. ej. el emoji 🤖): es `.hs-ask-btn` / `.hs-ask-fab` (`C:139-143`).
  - Base: círculo de ancho y alto iguales (`border-radius: 50%`), `padding: 0`, `border: 0`, fondo `principal-4`, texto `blanco-9`, `box-shadow-3`, `cursor: pointer`,
    `font-size-5`; el contenido centrado (`display: inline-grid; place-items: center`, comentarlo como centrado del glifo).
  - **Tamaño**: por defecto `width-11` (40 px; el fab de 48 px del prototipo) y `--pequeno` `width-8` (28 px; el botón de 26 px sobre una pieza): `--boton-flotante-privateState-tamano` por modificador.
  - `:hover`: escala 1.15 como **token de diseño** (`--boton-flotante-escala-hover: 1.15`, «medida del prototipo»), con `transition: transform var(--mlt-sys-transicion-rapida)`. `:focus-visible` contorno global.
    `--activo`: fondo `principal-3`. `disabled`: `opacity-deshabilitado`, `cursor: default`.
  - `--fija` (ya existe: `position: fixed`, `right`/`bottom` = `margin-9`): el `z-index` literal 900 pasa a `var(--mlt-sys-z-index-fijo)` (un token de diseño `--boton-flotante-fija-z-index` que apunta a él).
- **`mlt-dialogo`** (`dialogo.scss`, `ViewEncapsulation.None`, host `c-dialogo`): ya tiene `padding`, `gap`, `__cabecera`, `__titulo`, `__contenido`. Ajustar a `.scr-dlg-h` (`A:91-93`): `__cabecera` con borde inferior
  `border-width-fino` `pizarra-8` y `padding-bottom: padding-6`; `__titulo` ya tiene `font-size-8`, `font-weight-bold` y color. El botón de cerrar es un `matIconButton` (estilado por `mat.icon-button-overrides`,
  tarea 03): redondo `border-radius-8` con fondo `pizarra-9` en `:hover`. **No** cambiar la estructura del marco (es copia de la plantilla de la wiki: solo añadir tokens y propiedades).

## Referencia del prototipo

`C:28-38`, `C:139-143`, `C:149`, `C:153-154`, `A:91-93`, `A:253`. Capturas: `A-explorador_pendiente.png` (campo), `A-explorador_pantallas-P-03.png` (diálogo).

## Criterios de aceptación

- El campo muestra borde fino gris y, al enfocarlo, borde indigo; el área es redimensionable en vertical.
- El popover tiene sombra, borde y radio; con `posicion="arriba"` se coloca arriba.
- El robot es un círculo indigo con el emoji centrado; el fijo (40 px) en la esquina inferior derecha y bajo el diálogo; al pasar el ratón crece.
- El marco del diálogo tiene la cabecera con línea inferior y el botón × redondo.
- Sin `px`/hex fuera de tokens de diseño comentados; cada `.scss` < 4 kB.

## Tests esperados

`campo-edicion.spec.ts` se actualiza solo si comprueba `appearance`. El resto de specs (`popover`, `boton-flotante`, `dialogo`) siguen en verde.

## Fuera de alcance de la tarea

El diálogo de petición y el robot (tarea 16); `mat.form-field-overrides` y `mat.icon-button-overrides` (03); la posición dinámica del robot (`[style.left.px]`, `robot.html`).
