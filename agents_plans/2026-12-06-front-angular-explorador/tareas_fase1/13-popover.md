---
description: Tarea 13 de la Fase 1 - mlt-popover, un panel flotante genérico anclado a un elemento sobre cdk/overlay, que usará el popover de referencias de la Fase 2.
---

# 13 · `mlt-popover`

## Objetivo

Un panel flotante anclado a un elemento (se cierra con Escape, clic fuera o scroll), sin saber qué lleva dentro. El `ref-popover` de
la Fase 2 proyectará dentro la ficha de la referencia.

## Ficheros a crear o modificar

`front/src/app/shared/ui/componentes/popover/popover.ts` / `.html` / `.spec.ts`. Sin `.scss`.

## Contrato

Selector `mlt-popover`, clase `Popover`. Se apoya en `@angular/cdk/overlay` (`CdkConnectedOverlay` / `OverlayModule`) para posicionar
y recolocar (ADR-01: no se programa el posicionamiento a mano como `installRefPopover`).

- Inputs: `ancla = input.required<HTMLElement | null>()`, `posicion = input<'abajo' | 'arriba'>('abajo')` (con recolocación
  automática si no cabe), `titulo = input<string>()` (`aria-label` del panel).
- `abierto = model(false)`.
- Contenido: `<ng-content />` dentro del `ng-template` del overlay, de modo que solo se pinta abierto.
- Cierra (`abierto.set(false)`) con Escape, con clic fuera del panel y del ancla, y al hacer scroll de la página.
- El panel lleva `role="dialog"` (no modal) y `c-popover`; foco no atrapado.

## Referencia del prototipo

`hs-core.js` `installRefPopover` (~952-983): `div.hs-pop` en `body`, bajo el ancla y volcado arriba si no cabe; Escape, scroll y clic
fuera lo cierran. CSS `hs-core.css` (~28-38, `.hs-pop`, `.pop-h`, `.pop-k`, `.pop-go`: el interior es de la Fase 2).

## Criterios de aceptación

- Con `abierto=true` el contenido aparece en el overlay; con `false`, no.
- Escape y el clic fuera ponen `abierto` a `false`.
- No hay `document.createElement` ni posicionamiento manual.
- Solo imports de Angular y `@angular/cdk`.

## Tests esperados

- «Se crea» (`setInput('ancla', elemento)`).
- Abrir y cerrar con `abierto`; Escape y clic fuera lo cierran (el overlay vive en `OverlayContainer`; consultarlo desde el test).
  Si jsdom limita el posicionamiento, basta con comprobar apertura y cierre.

## Fuera de alcance de la tarea

La ficha de cada tipo de referencia (`ref-popover`, Fase 2), el servicio con `import()` perezoso y la estética.
