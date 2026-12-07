---
description: Tarea 27 de la Fase 2 - features/caso-uso/componentes/caso-pane (mlt-caso-pane), el panel de un caso de uso con su cabecera, las pestañas Flujo y Escenarios (la pestaña es un model enlazable a la URL), el árbol y los escenarios.
---

# 27 · `mlt-caso-pane`

## Objetivo

Port de `casoPane(c)`: la cabecera del caso de uso con sus dos pestañas. La pestaña «recordada entre casos» se resuelve con un `model` que la página (Fase 3) enlaza con la URL
(`/casos/CU-04/escenarios`).

## Ficheros a crear

- `front/src/app/features/caso-uso/componentes/caso-pane/caso-pane.{ts,html,spec.ts}`

## Contrato

```ts
// mlt-caso-pane (class CasoPane) — inyecta SpecService
readonly caso = input.required<CasoUso>();
readonly pestana = model<'flujo' | 'escenarios'>('flujo');
```

Raíz con `[attr.id]="caso().id"` y `[attr.data-ask]` `«caso de uso <id> · <nombre>»`. Se pinta dentro de `mlt-tarjeta`.

- Cabecera (`l-extremo`/`l-flex`): `mlt-revision-check [clave]="id"`, `mlt-ref [id]`, el nombre (`mlt-titulo [nivel]="2"`) y, a la derecha, un `mlt-ref` por cada `requisitos`.
- `mlt-pestanas [pestanas]` = `[{ id: 'flujo', titulo: 'Flujo' }, { id: 'escenarios', titulo: 'Escenarios', contador: <nº de escenarios> }]` con `[(activa)]="pestana"`
  (`mlt-pestanas` tiene `activa` como `model.required<string>`: adaptar el tipo con un `computed`/`linkedSignal` o un handler que acepte el `string` y lo limite a los dos valores).
- **Flujo** (cuando `pestana() === 'flujo'`): fila `mlt-revision-check [clave]="'flujo:' + id"` + «Dibujo revisado» + «· Actor: <actor>» (`mlt-nota`) y `mlt-caso-arbol [caso]`.
- **Escenarios** (`data-ask` `«escenarios de <id>»`): un `mlt-escenario [escenario]` por cada `spec.m.escenariosDe(id)`; sin ellos, `mlt-nota` «Este caso de uso todavía no tiene escenarios.».
- El árbol se mantiene en el DOM al cambiar de pestaña (con `[hidden]`) o se vuelve a crear: **crearlo solo cuando la pestaña es Flujo** vale (el árbol recalcula sus flechas al verse
  gracias al `ResizeObserver` de la tarea 25).

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `casoPane(c)`, `cuTab`, `show(k)` (≈ líneas 675-706); CSS `.cu-head`, `.cu-tabs`, `.cu-tab`, `.rev-h`. Capturas `A-explorador_casos-CU-04.png`,
`A-explorador_casos-CU-04-escenarios.png`.

## Criterios de aceptación

- Cambiar de pestaña actualiza `pestana` (el `model` sale a quien lo enlaza); con `pestana` = `escenarios` se ven los escenarios y no el árbol.
- El contador de «Escenarios» es el número de escenarios del caso.
- Reutiliza `mlt-pestanas`, `mlt-tarjeta`, `mlt-revision-check`, `mlt-ref`.

## Tests esperados

(Los escribe el paso de tests; `SpecService` falso con `Especificacion` mínimo; `RevisionService` falso; `provideRouter([])`.) Se crea; pestañas con el contador; con `pestana` `flujo` está el árbol; con `escenarios`
están los `mlt-escenario` (y la nota si no hay); pulsar la pestaña cambia el `model`; `id` y `data-ask`.

## Fuera de alcance de la tarea

La lista de casos de uso y la lectura de la pestaña desde la URL (página, Fase 3); el `flash` del escenario; estilos.
