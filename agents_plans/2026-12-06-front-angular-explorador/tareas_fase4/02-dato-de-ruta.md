---
description: Tarea 02 de la Fase 4 - core/navegacion/datos-ruta.ts con datoDeRuta, que recorre la ruta activa de raíz a hoja y devuelve el valor definido más profundo de data, para leer data.robot en main-layout.
---

# 02 · `datoDeRuta`

## Objetivo

`app.routes.ts` pone `data: { robot: false }` en la ruta padre `progreso` (que carga sus hijas con `loadChildren`); las hijas solo llevan `title`. `main-layout` necesita saber si
la **ruta activa** lo desactiva, sin depender de cómo Angular herede `data` entre padres e hijas.

## Ficheros a crear

- `front/src/app/core/navegacion/datos-ruta.ts` (TS puro, sin inyección) y su `.spec.ts`.

## Contrato

```ts
import { ActivatedRouteSnapshot } from '@angular/router';

/**
 * El valor de `data[clave]` más profundo de la ruta activa: se baja desde la raíz por `firstChild` y gana el último valor distinto de `undefined`
 * (una hija sin `data[clave]` no anula el de su padre). `undefined` si ninguna ruta lo define.
 */
export function datoDeRuta(raiz: ActivatedRouteSnapshot, clave: string): unknown;
```

Se llama con `router.routerState.snapshot.root`. No usa `paramsInheritanceStrategy`.

## Referencia

`front/src/app/app.routes.ts` (`data: { robot: false }` en `progreso`) y `app.routes.spec.ts:37-44`. Precedente de funciones puras en `core/navegacion/matchers.ts`.

## Criterios de aceptación

- Raíz sin `data[clave]` → `undefined`.
- Padre con `robot: false` e hija sin `data` → `false`.
- Padre con `true` e hija con `false` → `false` (gana la más profunda); hija con `true` bajo padre con `false` → `true`.
- Solo sigue el primer hijo (`firstChild`); no mira `children` de otras ramas.

## Tests esperados

(Los escribe el paso de tests.) Construir `ActivatedRouteSnapshot`s a mano con un objeto mínimo (`{ data, firstChild }` con un cast) para cubrir los cuatro casos de arriba. Si se prefiere, con `Router.navigateByUrl` y `provideRouter`
de rutas falsas: lo más simple que sea fiable.

## Fuera de alcance de la tarea

Leer la ruta cuando cambia y pintar el robot (tarea 13).
