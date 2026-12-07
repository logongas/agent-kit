---
description: Tarea 03 de la Fase 2 - crea core/spec/enlaces.ts, el único sitio que traduce un id de referencia o el nombre de una pieza a su ruta del front (R a /requisitos, VAL a /reglas, CU y ESC a /casos, P a /pantallas, S y Q a /pendiente, entidades, estados, actores), con tests.
---

# 03 · Enlaces: de un id a su ruta

## Objetivo

Las referencias (`R-01`, `VAL-04`…), los chips de operación y las fichas llevan a otra vista. La traducción «id → ruta» debe estar en
**un solo sitio** de `core/spec/` (puro, sin Angular) para que el popover, los chips y las páginas de la Fase 3 no la repitan. Las rutas
son las de `tareas.md` (iguales a las del prototipo). Devuelven **arrays de segmentos** para `routerLink` y para el input `enlace` de
`mlt-chip` (`string | unknown[]`).

## Ficheros a crear

- `front/src/app/core/spec/enlaces.ts`
- `front/src/app/core/spec/enlaces.spec.ts` (lo escribe el paso de tests)

## Contrato

```ts
/** Ruta de una referencia a la pieza de la spec que nombra; `null` si el tipo no se conoce. */
export function rutaDeReferencia(id: string): string[] | null;
//  R-01 → ['/requisitos', 'R-01']        VAL|RN|RES|CC|RUI-nn → ['/reglas', id]
//  CU-nn → ['/casos', id]                ESC-nn → ['/casos', id]      (la página abre su caso en «Escenarios»)
//  P-nn → ['/pantallas', id]             S-nn | Q-nn → ['/pendiente', id]

export const rutaDeEntidad = (nombre: string): string[] => ['/entidades', nombre];
export const rutaDeEstados = (entidad: string): string[] => ['/estados', entidad];
export const rutaDeActor = (nombre: string): string[] => ['/actores', nombre];
export const rutaDePantalla = (id: string): string[] => ['/pantallas', id];
export const rutaDeCaso = (id: string, pestana?: 'flujo' | 'escenarios'): string[]; // ['/casos', id] o ['/casos', id, 'escenarios']
/** Un diagrama: `/diagramas-entidades` o `/diagramas-pantallas`, con el nombre o el id del elemento. */
export const rutaDeDiagrama = (tipo: 'entidades' | 'pantallas', segmento?: string): string[];
/** Ruta de una vista del menú por su `IdVista` de `core/revision/claves-vista.ts`: `['/', vista]`. */
export const rutaDeVista = (vista: IdVista): string[];
```

Usar `tipoRef` de `referencias.ts` para sacar el tipo. No codificar con `encodeURIComponent` (lo hace `routerLink`). Importar `IdVista`
de `../revision/claves-vista` (dentro de `core` un tema puede usar otro si no hay ciclos; `claves-vista` importa de `spec`, y
`enlaces` solo importa el **tipo**: usar `import type`).

## Referencia del prototipo

`hs-core.js`: el `href` de cada tipo de referencia en `installRefPopover`/`onOpen`; `A-explorador.html`: `hrefEntidad` y `accLink`
(`#entidades/<enc>`), `OPEN`/`route()` (rutas de cada vista).

## Criterios de aceptación

- Todas las funciones existen con esas firmas y no importan nada de Angular.
- `rutaDeReferencia` devuelve `null` para un id desconocido (`'XX-01'`, `''`).

## Tests esperados

(Los escribe el paso de tests.) `enlaces.spec.ts`: una prueba por tipo de referencia (`R`, `VAL`, `RN`, `RES`, `CC`, `RUI`, `CU`,
`ESC`, `P`, `S`, `Q`), el `null` de un id desconocido, `rutaDeCaso` con y sin pestaña, `rutaDeDiagrama` con y sin segmento y
`rutaDeVista`.

## Fuera de alcance de la tarea

Registrar rutas en `app.routes.ts`, el destacado `flash`, y cualquier componente.
