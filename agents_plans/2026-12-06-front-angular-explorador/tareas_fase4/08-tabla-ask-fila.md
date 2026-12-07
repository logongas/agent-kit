---
description: Tarea 08 de la Fase 4 - cambio sobre mlt-tabla (Fase 1) y mlt-ficha-entidad (Fase 2) - un input askFila que pone data-ask a cada fila de la tabla, usado por la ficha de entidad para etiquetar cada campo («campo saldo») para el robot.
---

# 08 · `mlt-tabla` con `askFila` y `mlt-ficha-entidad` etiqueta sus campos

## Objetivo

El prototipo etiquetaba cada fila de la tabla de campos (`campo saldo`, `.ftable tr`) para el robot; hoy `mlt-tabla` no pone ningún `data-ask` por fila, así que pedir un cambio sobre un campo solo da `entidad Cuenta`. Cambio sobre **código anterior**: la API actual
de `mlt-tabla` se mantiene y se añade un input.

## Ficheros a modificar

- `front/src/app/shared/ui/componentes/tabla/tabla.ts` y `tabla.html` (y su `tabla.spec.ts`, ampliado por el paso de tests sin debilitar los actuales).
- `front/src/app/features/entidad/componentes/ficha-entidad/ficha-entidad.ts` y `ficha-entidad.html` (y su `ficha-entidad.spec.ts`).

## Contrato

```ts
// tabla.ts — nuevo, junto a `claseFila`
/** Devuelve el `data-ask` de una fila (la pieza para el robot) o `null`/`undefined` si no lleva. */
readonly askFila = input<(fila: T) => string | null | undefined>();
protected askDe(fila: T): string | null { return this.askFila()?.(fila) ?? null; }
```

```html
<!-- tabla.html: en el <tr mat-row>, junto a [class]="claseDe(fila)" -->
[attr.data-ask]="askDe(fila)"
```

`mlt-ficha-entidad`: `protected readonly askFila = (fila: FilaCampo) => \`campo ${fila.nombre}\`;` y en la plantilla `<mlt-tabla … [askFila]="askFila">` (`FilaCampo` es el tipo de `filasDeCampos()`; las relaciones también son filas con el nombre del destino en minúscula: salen como `campo movimientos`, igual que el prototipo).

## Referencia del prototipo

`hs-core.js` línea 1019 (`ASK_SEL` incluye `.ftable tr:has(td)`) y `askLabel` (`campo ${…}` para `.ftable tr`).

## Criterios de aceptación

- Sin `askFila`, `mlt-tabla` no pone `data-ask` (los usos actuales no cambian).
- Con `askFila`, cada fila lleva `data-ask` con el valor devuelto; `null` no pone el atributo.
- Cada fila de `mlt-ficha-entidad` lleva `campo <nombre>`; el contexto desde una celda queda `vista «…» › entidad Cuenta › campo saldo`.

## Tests esperados

(Los escribe el paso de tests.) `tabla.spec.ts`: con `askFila` y tres filas los `tr` llevan el atributo; con `null` no; sin el input no hay `data-ask`. `ficha-entidad.spec.ts`: las filas llevan `campo <nombre>` (campos y relaciones).

## Fuera de alcance de la tarea

Otras tablas de la app; el robot (tareas 04 y 10).
