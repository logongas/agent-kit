---
description: Tarea 06 de la Fase 3 - features/referencia/componentes/chip-tipo (mlt-chip-tipo), el chip de un tipo de referencia sin interacción, y mlt-ref pasa a usar su tonoDeTipo.
---

# 06 · `mlt-chip-tipo`

## Objetivo

En las listas de la izquierda (Pantallas, Casos de uso, Reglas) y en la descripción de «Reglas y validaciones» el prototipo pinta un chip de tipo (`P-03`,
`CU-04`, `VAL`…) que **no** es interactivo. Dentro de un `<a>` no cabe un `mlt-ref` (botón con popover). Es un patrón repetido: un componente con el tono por
tipo, que hoy está dentro de `mlt-ref`.

## Ficheros a crear o modificar

- Crear `front/src/app/features/referencia/componentes/chip-tipo/chip-tipo.{ts,html,spec.ts}`.
- Modificar `front/src/app/features/referencia/componentes/ref/ref.ts` (y `ref.html` si hace falta) para que use `tonoDeTipo`.

## Contrato

```ts
// chip-tipo.ts (class ChipTipo, selector mlt-chip-tipo)
export function tonoDeTipo(tipo: string): Tono;          // 'RN' → 'acento'; 'VAL' → 'peligro'; el resto → 'neutro'  (idéntico a lo que hace Ref hoy)
readonly tipo = input.required<string>();                // R, VAL, RN, RES, CC, RUI, CU, ESC, P, S, Q
// contenido proyectado: lo que se escribe en el chip; por defecto, el propio tipo (<ng-content>{{ tipo() }}</ng-content>)
```

- Pinta un `mlt-chip` **no pulsable y sin enlace** con `[tono]="tonoDeTipo(tipo())"` y **las mismas propiedades visuales que usa `ref.html`** (`mono`, `forma`,
  `tamano`: leerlo y copiarlo) para que ambos se vean igual. Clase BEM `c-chip-tipo`. `titulo` = `NOMBRES_TIPO[tipo]`.
- Uso: `<mlt-chip-tipo tipo="P">P-03</mlt-chip-tipo>`, `<mlt-chip-tipo tipo="VAL" />`.
- `mlt-ref`: `tono` pasa a `computed(() => tonoDeTipo(this.tipo()))` importando de `../chip-tipo/chip-tipo`; **su API y su comportamiento no cambian** (los tests de
  `ref.spec.ts` siguen en verde). Cuidado con ciclos de imports (`ref → chip-tipo` está bien; `chip-tipo` no importa de `ref`).

## Referencia del prototipo

`<span class="ref ref-P">` / `ref-CU` / `ref-VAL` en los `title` de `splitView` y en la descripción de Reglas (≈ líneas 867, 923, 930).

## Criterios de aceptación

- `tonoDeTipo('VAL')` es `peligro`, `'RN'` `acento` y el resto `neutro`.
- `<mlt-chip-tipo tipo="P">P-03</mlt-chip-tipo>` pinta `P-03`; sin contenido pinta el tipo.
- El chip no es un enlace ni un botón.

## Tests esperados

`chip-tipo.spec.ts` (`tonoDeTipo`, se crea con `setInput('tipo', …)`, contenido por defecto y proyectado, `provideRouter([])`) y que `ref.spec.ts` no cambia.

## Fuera de alcance de la tarea

Usarlo en las páginas (tareas 16, 18 y 19).
