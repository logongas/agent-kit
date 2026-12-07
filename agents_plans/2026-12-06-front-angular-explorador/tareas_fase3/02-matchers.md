---
description: Tarea 02 de la Fase 3 - core/navegacion/matchers, los UrlMatcher que aceptan un segmento opcional (y el caso de uso con pestaña) para que una sola Route sirva a /vista y a /vista/:id y la página se reutilice.
---

# 02 · Matchers de ruta con segmentos opcionales

## Objetivo

Angular destruye y vuelve a crear el componente cuando se pasa de un `Route` a otro. Si `/requisitos` y `/requisitos/:id` fueran dos rutas, cada
clic en la lista recrearía la página (se perdería la pestaña recordada, el scroll de la lista…). Con **un `matcher`** que acepta cero o un segmento
hay un solo `Route` y la página se reutiliza: solo cambia el `input()`.

## Ficheros a crear

- `front/src/app/core/navegacion/matchers.ts` (y `matchers.spec.ts`, lo escribe el paso de tests).

## Contrato

```ts
import { UrlMatcher } from '@angular/router';

/** Acepta `''` y `'<valor>'`: el segmento (decodificado por el router) llega como el parámetro `nombre`. Con más segmentos no hay coincidencia. */
export function matcherParametro(nombre: string): UrlMatcher;

/** Acepta `''`, `'<id>'` y `'<id>/flujo'` o `'<id>/escenarios'`: parámetros `id` y `pestana`. Cualquier otra cosa, no hay coincidencia. */
export const matcherCaso: UrlMatcher;
```

- Devuelven `{ consumed, posParams }` con `UrlSegment`s (`posParams: { [nombre]: segmento }`). Sin segmentos: `{ consumed: [] }` (sin `posParams`).
- Con `withComponentInputBinding` los `posParams` llegan al componente como `input()` con el mismo nombre; un parámetro ausente llega como `undefined`.
- `matcherCaso`: el primer segmento es el `id`; el segundo solo vale `flujo` o `escenarios` (el resto no coincide: `/casos/CU-04/otra` da 404 y cae al `**`).

## Referencia del prototipo

`route()` y `OPEN.casos` (≈ líneas 357-370 y 1130-1140): el hash se parte en `[vista, ...resto]`; `casos` admite `CU-04`, `CU-04/escenarios` y `CU-04/flujo`.

## Criterios de aceptación

- `/x`, `/x/a` coinciden con `matcherParametro('id')`; `/x/a/b` no.
- **Pasar de `/x/a` a `/x/b` reutiliza el mismo componente** (misma instancia) y le cambia el input (comprobado con `RouterTestingHarness`).
- Un nombre con espacios o tildes (`/diagramas-entidades/Diagrama%20completo`) llega decodificado.

## Tests esperados

`matchers.spec.ts`: tests puros de ambos matchers (con `UrlSegment` construidos a mano) y un test de integración con `RouterTestingHarness` y un
componente de prueba que cuenta cuántas veces se construye (una sola al navegar `/x/a` → `/x/b` → `/x`).

## Fuera de alcance de la tarea

Registrar las rutas de cada feature (las tareas de cada página y la 22).
