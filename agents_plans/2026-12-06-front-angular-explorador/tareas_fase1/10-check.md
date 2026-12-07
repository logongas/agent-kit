---
description: Tarea 10 de la Fase 1 - mlt-check, el check de tres estados (sin marcar, ok, ha cambiado) genérico, que usará mlt-revision-check.
---

# 10 · `mlt-check`

## Objetivo

El check pequeño de «revisado» como componente genérico de `shared/ui`: no sabe de revisiones ni de huellas, solo pinta un estado y
avisa cuando se pulsa. La lógica de revisado (servicio, huellas, `localStorage`) sigue en `core/revision`; `mlt-revision-check`
(tarea 16) lo usará por debajo.

## Ficheros a crear o modificar

`front/src/app/shared/ui/componentes/check/check.ts` / `.html` / `.spec.ts`. Sin `.scss`.

## Contrato

Selector `mlt-check`, clase `Check`. Exporta `type EstadoCheck = 'no' | 'ok' | 'cambio'`.

- Inputs: `estado = input<EstadoCheck>('no')`, `titulo = input<string>()` (tooltip y `aria-label`), `deshabilitado = input(false)`,
  `automatico = input(false)` (marcado por el sistema, no pulsable), `ask = input<string>()`.
- Output: `alternado = output<MouseEvent>()`: se emite al pulsar (no si `deshabilitado` o `automatico`). **No** hace `preventDefault`
  ni `stopPropagation`: lo decide quien lo usa.
- Plantilla: `<span class="c-check"><button type="button" role="checkbox" [attr.aria-checked]="…" …>` con `aria-checked`
  `true` (ok), `false` (no) y `mixed` (cambio); dentro `@switch (estado())`: `✓` para `ok`, `!` para `cambio`, nada para `no`.
  `<ng-content />` después del botón (para el contador «7/9» al lado). Clases `c-check`, `c-check__boton`,
  `c-check__boton--ok`, `c-check__boton--cambio`, `c-check--automatico`.

## Referencia del prototipo

`hs-core.js` `revCheck` (hacia 541-548): `button.hs-rev.ok/cambio/no`, wrapper `.hs-rev-w` con el progreso al lado; `.auto` en el
check automático de la vista Pendiente; CSS `hs-core.css` (~166-174): `.hs-rev::before` con «✓» y «!». Los textos de las
tooltips los pone `mlt-revision-check` (ya existe).

## Criterios de aceptación

- Un clic emite `alternado` con el evento; con `deshabilitado` o `automatico` no emite.
- `aria-checked` refleja el estado (`true`/`false`/`mixed`); el símbolo cambia con el estado.
- El contenido proyectado sale al lado del botón.
- Sin imports fuera de Angular.

## Tests esperados

- «Se crea» (`setInput('estado', 'ok')`).
- Los tres estados (símbolo, `aria-checked`, clase), `alternado`, `deshabilitado`/`automatico`, contenido proyectado (host de test).

## Fuera de alcance de la tarea

La lógica de revisado, el tooltip con la fecha y el estilo (verde de `ok`, ámbar de `cambio`).
