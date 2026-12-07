---
description: Tarea 11 de la Fase 2 - shared/common/colocacion-automatica, el botón «↺ Colocación automática» que aparece cuando un diagrama tiene posiciones personalizadas y las olvida.
---

# 11 · `mlt-colocacion-automatica`

## Objetivo

Tres vistas (diagramas de entidades, de pantallas y estados) tienen el botón «↺ Colocación automática» en la cabecera del panel,
oculto mientras el diagrama no esté personalizado. Es un componente de `shared/common` porque conoce `core/vista` (`PosicionesService`) y
lo ponen las páginas en la cabecera de su panel, junto al check y el título.

## Ficheros a crear

- `front/src/app/shared/common/colocacion-automatica/colocacion-automatica.{ts,html,spec.ts}`

## Contrato

```ts
// mlt-colocacion-automatica (class ColocacionAutomatica)  — inyecta PosicionesService (tarea 05)
readonly clave = input.required<string>();      // la clave `vista[/segmento]` del diagrama (la misma que usa el diagrama)
```

- Host con `[hidden]="!posiciones.personalizada(clave())"` (como `mlt-revision-check`).
- Un `mlt-chip [pulsable]="true" [forma]="'pildora'"` con el texto «↺ Colocación automática» y `titulo` «Olvida lo que has movido y vuelve a la
  colocación automática». Al pulsarlo: `posiciones.automatica(clave())`.
- Clase BEM `c-colocacion-automatica`.

## Referencia del prototipo

`A-explorador.html`: `button.pill` «↺ Colocación automática» en `diagramView` y en `RENDER_GRAPH.estados` (se muestra con `G.custom`; pulsarlo
guarda `'{}'`).

## Criterios de aceptación

- Oculto cuando `personalizada(clave)` es `false`; visible cuando es `true`; al pulsar llama a `automatica` con la clave.
- No usa `localStorage` directamente.

## Tests esperados

(Los escribe el paso de tests; con un `PosicionesService` falso con señales.) Se crea con `setInput('clave', …)`; `hidden` según `personalizada`;
el clic llama a `automatica` con la clave; `provideRouter([])`.

## Fuera de alcance de la tarea

Conectar el diagrama con las posiciones (tareas 12, 14 y 24); colocarlo en una cabecera (Fase 3).
