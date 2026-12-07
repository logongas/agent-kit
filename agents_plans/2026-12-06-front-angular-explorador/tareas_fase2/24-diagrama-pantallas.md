---
description: Tarea 24 de la Fase 2 - features/diagrama-pantalla/componentes/diagrama-pantallas (mlt-diagrama-pantallas), el diagrama de pantallas sobre mlt-diagrama con una tarjeta-pantalla por caja, flechas por cada botón o enlace con destino (ida y vuelta fusionada) y posiciones guardadas.
---

# 24 · `mlt-diagrama-pantallas`

## Objetivo

Port del render de la vista `diagramas-pantallas`: cada caja es una pantalla (miniatura) y cada flecha, un botón o enlace que lleva a otra pantalla.

## Ficheros a crear

- `front/src/app/features/diagrama-pantalla/componentes/diagrama-pantallas/diagrama-pantallas.{ts,html,spec.ts}`
- `front/src/app/features/diagrama-pantalla/componentes/diagrama-pantallas/aristas-pantallas.ts` (+ `.spec.ts`): función pura.

## Contrato

```ts
// mlt-diagrama-pantallas (class DiagramaPantallas) — inyecta SpecService y PosicionesService
readonly diagrama = input.required<DiagramaVista>();          // de core/spec/modelo.ts (tarea 02)
readonly pantallaPulsada = output<string>();                  // id de la pantalla pulsada (navegar y abrir el diálogo es de las Fases 3 y 4)
resaltar(id: string | null): void;
```

- `clave` de posiciones: `completo ? 'diagramas-pantallas' : 'diagramas-pantallas/' + nombre`; enlazada con `PosicionesService` igual que en la tarea 12.
- Si `faltan.length`: `mlt-aviso` «⚠️ No existe en la spec: …».
- `mlt-diagrama` con `[nodos]` (`items`), `[aristas]`, `[directional]="true"`, `[backBelow]="true"`, `[colGap]="120"`, `[rowGap]="30"`, `[roots]` = el primer item del
  diagrama que exista (`[items[0]]`), `[draggable]="true"`, `ask` `«diagrama «<nombre>»»`; `(nodoPulsado)` → `pantallaPulsada`.
- Plantilla `#caja` (`let-id`): `mlt-tarjeta-pantalla [pantalla]="m.pantalla(id)" [progreso]="true"` (sin `enlace`: pulsar la caja lo gestiona `mlt-diagrama` con `nodoPulsado`).

### `aristas-pantallas.ts` (puro)

```ts
export function aristasDePantallas(pantallas: Pantalla[], items: string[]): AristaDiagrama[];
```
Por cada `Pantalla` de `items` y cada `affs` con `destino` que también está en `items`: arista `{ from: p.id, to: a.destino, label: a.nombre }`. **Fusión de ida y vuelta**: si ya hay una
arista `x` con `x.from === to && x.to === from && !x.both`, se marca `x.both = true` y `x.labelBack = label` en vez de añadir otra (flecha de dos puntas y dos etiquetas; ej. «Transferir / Cancelar»
entre P-02 y P-04). Sin duplicados exactos. (En el prototipo la etiqueta iba escapada; aquí no se escapa nada.)

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): vista `diagramas-pantallas` en `RENDER` (≈ líneas 873-899) y `diagramView`; `screenCard`. Capturas `A-explorador_pantallas-Transferencias.png`.

## Criterios de aceptación

- Una caja por pantalla existente; aristas por cada affordance con destino, con ida y vuelta fusionada.
- La raíz es la primera pantalla; las posiciones se guardan con `PosicionesService`.
- `pantallaPulsada` emite el id; no navega.

## Tests esperados

(Los escribe el paso de tests; `SpecService` y `PosicionesService` falsos; `RevisionService` falso; `provideRouter([])`.)
- `aristas-pantallas.spec.ts`: una arista; ida y vuelta fusionada con `both`/`labelBack`; destino fuera de `items` ignorado; affordance sin destino ignorada.
- `diagrama-pantallas.spec.ts`: se crea; una caja por pantalla; aviso de `faltan`; clave de posiciones del completo y de uno declarado; `nodoPulsado` → `pantallaPulsada`.

## Fuera de alcance de la tarea

El diálogo de la ficha (Fase 4); la lista de diagramas y la cabecera (página); estilos.
