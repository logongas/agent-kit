---
description: Tarea 17 de la Fase 2 - features/progreso/componentes/progreso-total (mlt-progreso-total), el resumen de toda la spec con las piezas que faltan, la barra de progreso y el botón «Exportar spec.json».
---

# 17 · `mlt-progreso-total`

## Objetivo

La cabecera de la vista Progreso: cuántas piezas quedan por revisar de cuántas, la barra y el botón que descarga el `spec.json` con lo que la
persona ha hecho.

## Ficheros a crear

- `front/src/app/features/progreso/componentes/progreso-total/progreso-total.{ts,html,spec.ts}`

## Contrato

```ts
// mlt-progreso-total (class ProgresoTotal) — inyecta ProgresoService (tarea 04) y ExportarService (tarea 05)
```

Sin inputs (lee `ProgresoService.total()`). Plantilla (`l-extremo`/`l-flex` para colocar):

- Número de piezas que **faltan** (`total().falta`) en grande y el texto «de N piezas por revisar» (`mlt-texto`/`mlt-nota`).
- `mlt-progreso-barra [valor]="total().ok" [total]="total().total" [alto]="'grande'"` (degradado rojo→verde; **sin** barra de tres tramos ni leyenda).
- Si `total().cambio > 0`: `mlt-chip [tono]="'aviso'"` «⚠ N cambiadas» (`cuantos`), título «Las revisaste, pero han cambiado desde entonces».
- Botón `<button matButton type="button">` «Exportar spec.json» con `title` «Descarga spec.json con lo que has hecho aquí (revisado, posiciones de los
  diagramas y pendientes) para guardarlo en lugar del que hay junto a spec.md», que llama a `exportar.descargar()`.

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `progresoHead(s, sub)`, `pgBar`, `.pg-total`, `exportarSpecJson` (≈ líneas 748-800).

## Criterios de aceptación

- El número es `falta` (= cambiadas + sin revisar), no `ok`.
- Pulsar el botón llama a `ExportarService.descargar()` una vez.
- No hay leyenda de tres colores ni barra de dos segmentos.

## Tests esperados

(Los escribe el paso de tests; `ProgresoService` y `ExportarService` falsos.) Se crea; muestra `falta` y el total; con `cambio` enseña el aviso y sin él no;
la barra recibe `ok` y `total`; el clic llama a `descargar`.

## Fuera de alcance de la tarea

El título `h1` de la vista y su descripción (página, Fase 3); los grupos (16); la lógica de exportar (05).
