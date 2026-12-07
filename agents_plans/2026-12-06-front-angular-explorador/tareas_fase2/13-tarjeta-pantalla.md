---
description: Tarea 13 de la Fase 2 - features/pantalla/componentes/tarjeta-pantalla (mlt-tarjeta-pantalla), la tarjeta con el id, el nombre y el boceto en miniatura de una pantalla que usan el diagrama de pantallas y el árbol del caso de uso.
---

# 13 · `mlt-tarjeta-pantalla`

## Objetivo

Port de `screenCard(id, tab)` de `A-explorador.html`: la «cajita» de una pantalla (chip con su id, nombre y boceto en miniatura) que se repite en
el diagrama de pantallas, en el árbol de casos y en la ficha. Variantes: con pestaña, con progreso de revisado y clicable.

## Ficheros a crear

- `front/src/app/features/pantalla/componentes/tarjeta-pantalla/tarjeta-pantalla.{ts,html,spec.ts}`

## Contrato

```ts
readonly pantalla = input.required<Pantalla>();
readonly pestana = input<string | null>(null);      // si se da, el boceto de esa pestaña (vistasDePestanas) y « › pestaña» en el nombre
readonly progreso = input(false);                   // muestra mlt-revision-progreso de [pantalla.id] a la derecha del título
readonly enlace = input<string | unknown[]>();      // si se da, la tarjeta es pulsable y navega con el Router
```

- `mlt-tarjeta [pulsable]="!!enlace()" [ask]` con `ask` = `«pantalla <id> · <nombre>»` + (` › pestaña <tab>` si hay pestaña). Al pulsar:
  `Router.navigate`/`navigateByUrl` al `enlace` (**no** si el clic viene de un `a`/`mlt-ref`).
- Cabecera (`l-extremo`/`l-flex`): `mlt-ref [id]` o `mlt-chip` con el id (tono `acento`), el `nombre` (+ ` › pestaña`) y, con `progreso`, el `mlt-revision-progreso`.
- Boceto: `mlt-wireframe [pantalla]="vista()" [mini]="true"` solo si la vista tiene filas (`vista().filas.length`); `vista()` = `vistasDePestanas(pantalla)`
  elegida por `pestana`, o la propia pantalla si no existe esa pestaña.
- Si no hay boceto, solo la cabecera.

## Referencia del prototipo

`A-explorador.html`: `screenCard(id, tab)` (≈ línea 538) y la clase `.scr` / `.scr-h` (hs-core.css); su uso en el diagrama de pantallas, el árbol
(`cut-mid`) y la ficha. Capturas `A-explorador_pantallas-Transferencias.png`, `A-explorador_casos-CU-04.png`.

## Criterios de aceptación

- Reutiliza `mlt-tarjeta`, `mlt-wireframe` (07) y `mlt-revision-progreso`; no copia HTML de ninguno.
- Con `pestana` reconocida enseña el boceto de esa pestaña; con una desconocida, el boceto base.
- No es pulsable sin `enlace`.

## Tests esperados

(Los escribe el paso de tests; `provideRouter([])`, `RevisionService` falso.) Se crea con `setInput('pantalla', …)`; pantalla sin boceto solo con
cabecera; con `pestana`; `ask` con y sin pestaña; `progreso`; clic con `enlace` navega (espiar `Router.navigateByUrl`) y sin `enlace` no.

## Fuera de alcance de la tarea

El diagrama (24), el árbol (25); estilos (el ancho 210/320 px es de la Fase 5).
