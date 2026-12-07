---
description: Tarea 09 de la Fase 1 - mlt-chip (etiqueta pequeña con tono, clicable o enlace), mlt-contador (píldora con número) y mlt-punto (punto de estado), los átomos de los que cuelgan referencias, progresos y leyendas.
---

# 09 · `mlt-chip`, `mlt-contador` y `mlt-punto`

## Objetivo

Los tres átomos visuales pequeños que el prototipo repite con distintos colores. Son genéricos (no saben nada de reglas ni
entidades) y cambian **solo de variante**: `mlt-ref` (tarea 08) es un `mlt-chip` con el mapa tipo → tono; el progreso de revisado
(tarea 16) es un `mlt-contador`; el chip de entidad, el enlace «Entidad › Acción» y el tipo de campo son `mlt-chip` con otras opciones.

ADR-01 (`agents_wiki/front/ADR.md`): `mat-chip` es de 32 px con semántica de selección y no sirve para etiquetas dentro de un texto;
`mat-badge` va pegado a un icono. Por eso son HTML propio.

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`:

- `chip/chip.ts` / `.html` / `.spec.ts`
- `contador/contador.ts` / `.html` / `.spec.ts`
- `punto/punto.ts` / `.html` / `.spec.ts`

Sin `.scss`. Usan `Tono` de `shared/ui/tono.ts` (`'neutro' | 'acento' | 'peligro' | 'exito' | 'aviso' | 'oscuro'`; lo crea el
orquestador antes del grupo A).

## Contrato

**`mlt-chip`** (`Chip`):

- Inputs: `tono = input<Tono>('neutro')`, `mono = input(false)`, `forma = input<'rectangulo' | 'pildora'>('rectangulo')`,
  `tamano = input<'normal' | 'pequeno'>('normal')`, `invertido = input(false)` (sobre fondo oscuro o activo), `tachado = input(false)`,
  `iconoFinal = input<string>()` (p. ej. `arrow_forward` del chip de entidad), `titulo = input<string>()`,
  `enlace = input<string | unknown[]>()`, `pulsable = input(false)`, `ask = input<string>()`.
- Contenido proyectado. Plantilla con `@if`: si hay `enlace` → `<a [routerLink]>`; si no y `pulsable` → `<button type="button">`; si
  no → `<span>`. En los tres: `[attr.title]`, `[attr.data-ask]`, `<mat-icon>` final opcional y clases `c-chip`, `c-chip--<tono>`,
  `c-chip--mono`, `c-chip--pildora`, `c-chip--pequeno`, `c-chip--invertido`, `c-chip--tachado`.
- No define `output`: el `click` nativo sube al host y quien lo usa lo escucha con `(click)`.
- Usos del prototipo que cubre: `.ref`/`.ref-*`, `.prio`/`.prio-*`, `.type` y `a.type-ent`, `.acc-link`, `.ent-chip`, `.pg-cambio`.

**`mlt-contador`** (`Contador`):

- Inputs: `valor = input.required<string | number>()` («3/12», 2), `tono = input<Tono>('neutro')`,
  `forma = input<'pildora' | 'circulo'>('pildora')`, `invertido = input(false)`, `titulo = input<string>()`.
- Clases `c-contador`, `c-contador--<tono>`, `c-contador--circulo`, `c-contador--invertido`.
- Usos que cubre: `.hs-rev-n` (con `exito` cuando está completo), `nav a .n` y `.n.warn` (`aviso`), `.cut-n` (`peligro`/`neutro`
  en círculo), `.scr-alt .n`.

**`mlt-punto`** (`Punto`):

- Inputs: `tono = input<Tono>('neutro')`, `tamano = input<'normal' | 'pequeno'>('normal')`, `halo = input(false)`,
  `forma = input<'circulo' | 'cuadrado'>('circulo')`, `titulo = input<string>()`. Decorativo (`aria-hidden`) salvo que haya `titulo`.
- Clases `c-punto`, `c-punto--<tono>`, etc. Usos: estado de la cabecera, punto de «tiene regla» de un campo, leyenda de
  la barra de progreso.

## Referencia del prototipo

Líneas aproximadas (los análisis no coinciden entre sí): buscar por nombre de clase en `src/A-explorador.html` y `src/hs-core.css`.

- Chips: `.ref`, `.ref-*`, `.prio`, `.type`, `a.type-ent`, `.acc-link` (+ helper `accLink`), `.ent-chip`, `.pg-cambio`; en `hs-core.css`
  `.ref` (hacia 18-25) con colores por tipo y `:hover`.
- Contadores: `.hs-rev-n` (`hs-core.css` ~173-174, `.done` en verde), `nav a .n` y `.n.warn`, `.cut-n`.
- Puntos: `.status::before`, `.ent li .rn`, `.pg-key span::before`.
- Recolorear por contexto (`.split-item.on .ref`, `.ent-h .hs-rev-n`, `nav a .hs-rev-n`) → aquí es el input `invertido`.

## Criterios de aceptación

- `mlt-chip` pinta `<a>` con `enlace`, `<button>` con `pulsable` y `<span>` en los demás casos; un `(click)` en el host funciona en los
  tres.
- Las clases de tono, forma, tamaño y modificadores salen de los inputs.
- `mlt-contador` con `valor=2` y `tono='aviso'` lleva `c-contador--aviso`; `mlt-punto` sin `titulo` tiene `aria-hidden="true"`.
- Solo imports de Angular, `RouterLink`, `MatIcon` y `../../tono`.

## Tests esperados

- «Se crea» de los tres (`setInput`).
- `mlt-chip`: `<a>` frente a `<button>` frente a `<span>` (`provideRouter([])`); clases por tono y modificadores; `iconoFinal`;
  `click` en el host desde el `<button>`.
- `mlt-contador`: texto y clases. `mlt-punto`: `aria-hidden` y clases.

## Fuera de alcance de la tarea

Colores, tamaños y bordes (Fase 5), el mapa tipo → tono de las referencias (tarea 08) y el popover.
