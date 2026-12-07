---
description: Tarea 04 de la Fase 3 - core/spec/enlaces (parametrosDeDetalle y rutaDeDiagrama con el nombre del diagrama) y core/spec/seleccion (elegir y diagramaActivo), la lógica pura de qué elemento está activo según la URL.
---

# 04 · Enlaces del detalle y selección del elemento activo

## Objetivo

Dos piezas puras de `core/spec` que usan varias páginas:

1. La URL del detalle de una entidad o pantalla desde un diagrama (`?entidad=` / `?pantalla=`), decidida en esta fase.
2. Elegir el elemento activo a partir del parámetro de la ruta (el primero si falta o no existe) y el diagrama activo.

## Ficheros a crear o modificar

- Modificar `front/src/app/core/spec/enlaces.ts` (y ampliar `enlaces.spec.ts` sin debilitarlo).
- Crear `front/src/app/core/spec/seleccion.ts` (y `seleccion.spec.ts`, lo escribe el paso de tests).

## Contrato

`enlaces.ts` (se mantienen todas las funciones y sus firmas; solo cambia la doc de `rutaDeDiagrama` y se añade una función):

```ts
import { Params } from '@angular/router';
export type TipoDiagrama = 'entidades' | 'pantallas';

/** Un diagrama: `/diagramas-entidades` o `/diagramas-pantallas`, con el nombre del diagrama (no el de un elemento). */
export const rutaDeDiagrama = (tipo: TipoDiagrama, diagrama?: string): string[];   // mismo resultado que hoy

/** Parámetros de consulta que abren el detalle de un elemento en un diagrama: `{ entidad }` o `{ pantalla }`. */
export const parametrosDeDetalle = (tipo: TipoDiagrama, elemento: string): Params;
```

`seleccion.ts` (TS puro, el `Especificacion` entra como argumento):

```ts
/** El elemento de la lista cuya clave es `clave`, o el primero si no hay clave o no existe; `undefined` si la lista está vacía. */
export function elegir<T>(items: readonly T[], clave: string | null | undefined, claveDe: (item: T) => string): T | undefined;

/**
 * El diagrama que enseña la página: el llamado `nombre`; si hay `elemento` y no sale en él, el primer diagrama (declarados antes que el completo)
 * que lo tiene; sin `nombre`, el primero. `m.diagramasDe(tipo)` siempre trae al menos el diagrama completo (el último).
 */
export function diagramaActivo(m: Especificacion, tipo: TipoDiagrama, nombre?: string | null, elemento?: string | null): DiagramaVista;
```

- `rutaDeDiagrama` y `parametrosDeDetalle` no codifican nada: el router lo hace.
- `diagramaActivo`: con `nombre` y `elemento` y el elemento **sí** en ese diagrama → ese diagrama. Con `elemento` que no está en el diagrama nombrado → el primero que lo contenga. Un `elemento` que no está en ninguno → el nombrado o el primero. `nombre` desconocido → el primero (o el que contenga el elemento).

## Referencia del prototipo

`showIn(view, id)` (≈ línea 1023): si el diagrama actual no tiene el elemento, elige el primero que lo tiene. `diagramasDe` (≈ 465-470) y `diagramView.select` (≈ 498).

## Criterios de aceptación

- `parametrosDeDetalle('entidades','Cuenta')` → `{ entidad: 'Cuenta' }`; `('pantallas','P-03')` → `{ pantalla: 'P-03' }`.
- `elegir` devuelve el primero con clave vacía, desconocida o `undefined`, y `undefined` con la lista vacía.
- `diagramaActivo` cubre los cinco casos del contrato.

## Tests esperados

`enlaces.spec.ts` (ampliar: `parametrosDeDetalle`) y `seleccion.spec.ts` (todos los casos de `elegir` y `diagramaActivo`, con un `Especificacion` mínimo con dos
diagramas declarados y el completo).

## Fuera de alcance de la tarea

El enlace de las relaciones de la ficha (tarea 09); las páginas.
