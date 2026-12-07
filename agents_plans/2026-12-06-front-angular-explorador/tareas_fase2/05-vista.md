---
description: Tarea 05 de la Fase 2 - crea core/vista con PosicionesService (posiciones de los diagramas en localStorage con vista.posiciones como base y {} como colocación automática) y ExportarService (une revisado, posiciones y pendiente y descarga spec.json), con tests.
---

# 05 · `core/vista`: posiciones y exportar `spec.json`

## Objetivo

`mlt-diagrama` (Fase 1) no toca `localStorage`: recibe `posicionesGuardadas` y emite `posicionesCambiadas`. Aquí está quien guarda y lee
las posiciones (`PosicionesService`) y quien junta **lo que ha hecho la persona** (revisado + posiciones + pendiente) para descargarlo
como `spec.json` (`ExportarService`). La carpeta `core/vista/` existe vacía.

## Ficheros a crear

- `front/src/app/core/vista/posiciones.service.ts`
- `front/src/app/core/vista/exportar.ts` (puro: `construirSpecJson`) y `front/src/app/core/vista/exportar.service.ts`
- `.spec.ts` de los tres (los escribe el paso de tests).

## Contrato

### `PosicionesService` (`providedIn: 'root'`; inyecta `SpecService`)

La **clave** de un diagrama es el texto `vista[/segmento]` **sin** proyecto ni módulo: `diagramas-entidades` (el completo),
`diagramas-entidades/Cuentas`, `diagramas-pantallas/Transferencias`, `estados/Retencion`. Es la misma clave de `vista.posiciones` del JSON.
En `localStorage` va como `hs-layout:<proyecto>/<modulo>/<clave>` y su valor es `{ idNodo: { x, y } }` (redondeado).

```ts
type Posiciones = Record<string, SpecPosicion>;                       // SpecPosicion = { x, y } de api/spec/spec.model.ts
posiciones(clave: string): Posiciones | null;   // LEE UNA SEÑAL, así que es reactivo
guardar(clave: string, posiciones: Posiciones): void;   // localStorage + señal
automatica(clave: string): void;                // guarda `{}` (NO borra la clave: que no vuelva a ganar lo de spec.json)
personalizada(clave: string): boolean;          // reactivo: hay al menos una posición efectiva
vigentes(): Record<string, Posiciones>;         // para exportar (ver abajo)
```

Precedencia de lectura (igual que el prototipo): 1) `localStorage` si la clave existe (aunque sea `{}`), 2) `m.vista.posiciones[clave]`,
3) `null` (colocación automática). `{}` equivale a automática (`personalizada` = false). El estado interno es una señal
(`linkedSignal` sobre `SpecService.modelo`, como `PendienteService`) con las claves ya leídas/guardadas, para que `posiciones()` y
`personalizada()` sean reactivos. Si `localStorage` falla (JSON roto, sin acceso) se ignora y se sigue con lo del JSON.

`vigentes()`: parte de `m.vista.posiciones` y le aplica todo lo que haya en `localStorage` con prefijo
`hs-layout:<proyecto>/<modulo>/`: un objeto con claves **reemplaza**, un `{}` **borra** esa clave. Devuelve las claves ordenadas.

### `exportar.ts` (puro)

```ts
export function construirSpecJson(
  base: SpecJson,
  vista: { posiciones: Record<string, Posiciones>; revisado: Record<string, SpecMarca>; pendiente: Record<string, DecisionPendiente> },
): SpecJson;   // { ...base, vista: { posiciones, revisado, pendiente } }, sin mutar `base`
export const textoSpecJson = (json: SpecJson): string => JSON.stringify(json, null, 2) + '\n';
```

### `ExportarService` (`providedIn: 'root'`; inyecta `SpecService`, `RevisionService`, `PendienteService`, `PosicionesService`)

- `json(): SpecJson`: `construirSpecJson(spec.m.json, { posiciones: posiciones.vigentes(), revisado: revision.marcasVigentes(), pendiente: pendiente.vigentes() })`.
- `descargar(): void`: crea un `Blob` (`application/json`) con `textoSpecJson(json())`, un `<a download="spec.json">` temporal, lo pulsa
  y revoca la URL tras 1 s.

## Referencia del prototipo

`hs-core.js`: lectura de posiciones y `save()` en `layeredGraph` (≈ líneas 685-690 y 865), `posKey`, `installRevision`;
`A-explorador.html`: `layoutKey`, `diagKey`, botón «↺ Colocación automática» (guarda `'{}'`), `exportarSpecJson` (≈ líneas 756-771).

## Criterios de aceptación

- `posiciones()` y `personalizada()` leen una señal: cambian al llamar a `guardar` y `automatica` sin recargar.
- `automatica(clave)` deja `posiciones(clave)` = `{}` y `personalizada(clave)` = false **aunque** `vista.posiciones` del JSON tenga esa clave.
- `vigentes()` no incluye una clave puesta en `{}`.
- `descargar()` no se ejecuta en los tests salvo con `URL.createObjectURL` y `document` simulados.

## Tests esperados

(Los escribe el paso de tests.)
- `posiciones.service.spec.ts` con un `SpecService` falso (`modelo` signal de un `Especificacion` con `vista.posiciones`) y `localStorage`
  limpio en cada test: precedencia de lectura, `guardar` (redondea), `automatica`, `personalizada`, `vigentes` (reemplaza, borra con `{}`,
  ordena).
- `exportar.spec.ts`: `construirSpecJson` no muta la base, mete las tres secciones, `textoSpecJson` termina en `\n`.
- `exportar.service.spec.ts`: `json()` con servicios falsos; `descargar()` con `URL.createObjectURL`/`revokeObjectURL` espiados.

## Fuera de alcance de la tarea

El botón de colocación automática (tarea 11), conectar los diagramas con el servicio (12, 14, 24), el botón «Exportar spec.json» (17).
Migrar claves antiguas del prototipo.
