---
description: Tarea 07 de la Fase 3 - shared/common/cabecera-panel (mlt-cabecera-panel), la cabecera del panel derecho de una vista partida con check de revisión, título y acciones a la derecha.
---

# 07 · `mlt-cabecera-panel`

## Objetivo

Port de `div.split-pane-h` del prototipo: en el panel de Requisitos, Reglas, Diagramas de entidades, Diagramas de pantallas y Estados hay una fila con (check de
revisión) + título a la izquierda y, a la derecha, lo que cada vista añada («N imprescindibles sin cubrir», «↺ Colocación automática»). Cinco usos: componente
genérico. Va en `shared/common` porque usa `mlt-revision-check` (que conoce `core/`).

## Ficheros a crear

- `front/src/app/shared/common/cabecera-panel/cabecera-panel.{ts,html,spec.ts}`

## Contrato

```ts
// mlt-cabecera-panel (class CabeceraPanel)
readonly titulo = input.required<string>();
readonly clave = input<string>();                       // clave de revisión del check; sin ella no hay check
readonly sinTotal = input(false, { transform: booleanAttribute });   // se pasa tal cual a mlt-revision-check
readonly ask = input<string>();                         // data-ask del host
// contenido proyectado por defecto → a la derecha (acciones, avisos…)
```

Plantilla (clase raíz `c-cabecera-panel l-extremo`):

- `l-extremo__area-izquierda` con `l-flex l-flex--align-items-center l-flex--gap-2`: `@if (clave(); as c) { <mlt-revision-check [clave]="c" [sinTotal]="sinTotal()" /> }` y
  `<mlt-titulo [nivel]="2" [titulo]="titulo()" />`.
- `l-extremo__area-derecha` con `<ng-content />`.
- `[attr.data-ask]="ask()"` en el host (`host: { '[attr.data-ask]': 'ask()' }`). Sin `.scss`; ni colores ni `px`.
- Los nombres exactos de las clases de layout (`l-flex--gap-*`, `l-extremo__area-*`) salen de `agents_wiki/front/sistema-diseno/layout.md` y de
  `diagrama-entidades.html` (que ya los usa).

## Referencia del prototipo

`div.split-pane-h` en `diagramView` (≈ línea 490: `revCheck(diagKey, {sinTotal:true})`, `<h3>nombre</h3>`, botón «↺ Colocación automática»), en `requisitos` (≈ 831-834),
`reglas` (≈ 935) y `RENDER_GRAPH.estados` (≈ 959-961). CSS `.split-pane-h`.

## Criterios de aceptación

- Con `clave` pinta el check (`mlt-revision-check`); sin ella no hay ningún `mlt-revision-check`.
- El contenido proyectado sale en el área derecha.
- `data-ask` en el host cuando se pasa `ask`.

## Tests esperados

`cabecera-panel.spec.ts`: se crea con `titulo`; con/sin `clave` (RevisionService falso como en `revision-check.spec.ts`); proyecta contenido; `provideRouter([])` si hace falta.

## Fuera de alcance de la tarea

Ponerlo en las páginas (tareas 12, 15, 17, 19 y 20).
