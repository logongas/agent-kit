---
description: Tarea 05 de la Fase 3 - core/vista/claves-posiciones (clavePosicionesDiagrama y clavePosicionesEstados) que usan los tres diagramas en vez de su fórmula propia, y clavesDeDiagrama en core/revision/claves-vista para el progreso de la lista de diagramas.
---

# 05 · Claves de los diagramas: posiciones y progreso

## Objetivo

La clave con la que `PosicionesService` guarda las posiciones (`diagramas-entidades[/<nombre>]`, `diagramas-pantallas[/<nombre>]`, `estados/<entidad>`)
estaba escrita en un `computed` `protected` dentro de cada diagrama. Las páginas necesitan **la misma clave** para `mlt-colocacion-automatica`: se saca a un
helper y los tres diagramas lo usan (cambio sobre la Fase 2, sin duplicar la fórmula ni rodearla).

## Ficheros a crear o modificar

- Crear `front/src/app/core/vista/claves-posiciones.ts` (y `claves-posiciones.spec.ts`, lo escribe el paso de tests).
- Modificar `front/src/app/features/diagrama-entidad/componentes/diagrama-entidades/diagrama-entidades.ts`.
- Modificar `front/src/app/features/diagrama-pantalla/componentes/diagrama-pantallas/diagrama-pantallas.ts`.
- Modificar `front/src/app/features/estado/componentes/diagrama-estados/diagrama-estados.ts`.
- Modificar `front/src/app/core/revision/claves-vista.ts` (y ampliar `claves-vista.spec.ts` sin debilitarlo): añadir `clavesDeDiagrama`.
- Sus `.spec.ts` solo si dejan de compilar; **no se debilita ninguno**.

## Contrato

```ts
/** Clave de posiciones de un diagrama de entidades o de pantallas: `diagramas-<tipo>` si es el completo, `diagramas-<tipo>/<nombre>` si no. */
export const clavePosicionesDiagrama = (tipo: 'entidades' | 'pantallas', diagrama: { nombre: string; completo?: boolean }): string;

/** Clave de posiciones del diagrama de estados de una entidad: `estados/<entidad>`. */
export const clavePosicionesEstados = (entidad: string): string;
```

- Los tres componentes reemplazan su `clave = computed(...)` por una llamada a estos helpers; el valor resultante **no cambia** (el `localStorage` ya guardado
  sigue valiendo: `hs-layout:<proyecto>/<modulo>/<clave>`).
- Aclarar en el JSDoc que **no es** la clave de revisión (`claveDiagrama` de `core/revision/claves-vista.ts`, que es `diagrama:<tipo>[/<nombre>]`).

Además, en `core/revision/claves-vista.ts` (ya exporta `claveDiagrama`):

```ts
/** Claves que cuentan en el progreso de un diagrama de la lista: la del propio diagrama y la de cada elemento que enseña (`entidad:<nombre>` o el id de la pantalla). */
export const clavesDeDiagrama = (tipo: 'entidades' | 'pantallas', d: { nombre: string; completo?: boolean; items: readonly string[] }): string[];
// entidades → [claveDiagrama(tipo, d), ...d.items.map((n) => `entidad:${n}`)];  pantallas → [claveDiagrama(tipo, d), ...d.items]
```

## Referencia del prototipo

`layoutKey(view)` (`A-explorador.html` ≈ línea 356) y `layoutKey('estados/' + st.entidad)` en `RENDER_GRAPH.estados`; `diagramView` (≈ línea 477-490) calcula el progreso de cada diagrama con `revProgress([diagKey, ...items])`.

## Criterios de aceptación

- Los tres diagramas siguen guardando y leyendo con la misma clave que antes (sus tests actuales pasan sin cambios).
- No queda ninguna otra fórmula de clave de posiciones en `features/`.

## Tests esperados

`claves-posiciones.spec.ts`: completo/no completo en ambos tipos y la de estados. En `claves-vista.spec.ts`: `clavesDeDiagrama` en ambos tipos, con diagrama completo y no completo.

## Fuera de alcance de la tarea

Usar los helpers en las páginas (tareas 15, 17 y 20).
