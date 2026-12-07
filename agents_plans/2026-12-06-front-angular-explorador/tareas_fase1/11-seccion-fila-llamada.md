---
description: Tarea 11 de la Fase 1 - mlt-etiqueta-seccion (cabecera de sección en mayúsculas pequeñas), mlt-fila-dato (etiqueta y valor en rejilla) y mlt-llamada (bloque con borde de color y comillas o prefijo).
---

# 11 · `mlt-etiqueta-seccion`, `mlt-fila-dato` y `mlt-llamada`

## Objetivo

Tres piezas de texto estructurado que el prototipo repite con muchas variantes y que no tienen equivalente en Material.

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`: `etiqueta-seccion/`, `fila-dato/` y `llamada/`, cada una con `.ts`, `.html` y `.spec.ts`.
Sin `.scss`. Usan `Tono` de `shared/ui/tono.ts`.

## Contrato

**`mlt-etiqueta-seccion`** (`EtiquetaSeccion`): la cabecera de sección en mayúsculas pequeñas (unas 9 variantes en el prototipo: `.sec-t`,
`.ab-k` y sus `.val`/`.rn`, `h3` de tarjeta, `.alt-k`, `.esc-t`, `.pop-k`, `.wt span`).

- Inputs: `tono = input<Tono>('neutro')`, `nota = input<string>()` (texto pequeño detrás, el `<small>` de `ruleGroup`),
  `icono = input<string>()`, `como = input<'h3' | 'h4' | 'p'>('h3')` (qué etiqueta HTML pinta). Contenido proyectado.
- BEM `c-etiqueta-seccion`, `c-etiqueta-seccion--<tono>`, `__nota`.

**`mlt-fila-dato`** (`FilaDato`): etiqueta + valor en rejilla (`.rr` con `rr-k`, `.wt`, `.req`, `.who`).

- Inputs: `etiqueta = input.required<string>()`, `anchoEtiqueta = input<'estrecho' | 'normal' | 'ancho'>('normal')`,
  `mono = input(false)`. Contenido proyectado = el valor. Ranura opcional `<ng-content select="[extra]" />` al final (chips de
  cobertura, check…).
- BEM `c-fila-dato`, `__etiqueta`, `__valor`, `c-fila-dato--<ancho>`, `c-fila-dato--mono`.

**`mlt-llamada`** (`Llamada`): bloque con borde izquierdo de color y fondo suave.

- Inputs: `tono = input<Tono>('neutro')`, `cita = input(false)` (rodea el texto de comillas «»), `prefijo = input<string>()` («Si no:»,
  «p. ej.»), `mono = input(false)`, `discontinua = input(false)`. Contenido proyectado. `role="note"`.
- BEM `c-llamada`, `c-llamada--<tono>`, `c-llamada--cita`, `c-llamada--mono`, `c-llamada--discontinua`, `__prefijo`.
- Usos que cubre: `.rr .msg` («Si no: «…»», rojo), `.scr-alt .msg` (gris, «…»), `.rr .eg` («p. ej.», mono), `.acc-rule`, `.cut-lbl`.
  Las comillas y el prefijo se pintan con elementos reales en la plantilla (no con `::before`) para que se vean aunque no haya CSS.

## Referencia del prototipo

`src/A-explorador.html` (líneas aproximadas; buscar por clase): `.sec-t`, `.ab-k`, `.alt-k`, `.esc-t`, `ruleGroup` (~422);
`.rr`/`.rr-k`, `.wt`, `.req`, `.who`; `.msg`, `.eg`, `.acc-rule`, `.cut-lbl`. `ruleRow` (~411-421) muestra cómo se combinan.

## Criterios de aceptación

- `mlt-etiqueta-seccion` pinta la etiqueta HTML pedida con `como`, y la `nota` solo si existe.
- `mlt-fila-dato` pinta etiqueta y valor; `[extra]` aparece al final.
- `mlt-llamada` con `cita` rodea el contenido de «»; con `prefijo` lo antepone; la clase de tono sale del input.
- Solo imports de Angular y `../../tono`.

## Tests esperados

- «Se crea» de los tres (`setInput`).
- `como` (`h3`/`h4`/`p`) y `nota`; `anchoEtiqueta` y proyección de `[extra]`; `cita` y `prefijo`.

## Fuera de alcance de la tarea

El CSS (mayúsculas, `letter-spacing`, ancho de 74/88 px, colores), y `RuleRow`/`RuleGroup`, que usarán estas piezas en la Fase 2.
