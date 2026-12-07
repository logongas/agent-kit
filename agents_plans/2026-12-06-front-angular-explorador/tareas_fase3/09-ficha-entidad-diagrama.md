---
description: Tarea 09 de la Fase 3 - cambio sobre features/entidad/componentes/ficha-entidad - el input enDiagrama pasa a diagrama (nombre del diagrama de origen) y las relaciones enlazan a /diagramas-entidades/<diagrama>?entidad=<destino>.
---

# 09 · `mlt-ficha-entidad` enlaza dentro del diagrama

## Objetivo

Cambio sobre la Fase 2. Con `enDiagrama` verdadero, las relaciones de la ficha enlazaban a `/diagramas-entidades/<destino>` (un solo segmento, el modelo del
prototipo). La decisión de la fase es que el detalle va por queryParam sobre el diagrama: `/diagramas-entidades/<diagrama>?entidad=<destino>`. La ficha necesita saber
**en qué diagrama está**.

## Ficheros a modificar

- `front/src/app/features/entidad/componentes/ficha-entidad/filas-campos.ts`
- `front/src/app/features/entidad/componentes/ficha-entidad/ficha-entidad.ts`
- `front/src/app/features/entidad/componentes/ficha-entidad/ficha-entidad.html`
- `front/src/app/features/entidad/componentes/ficha-entidad/filas-campos.spec.ts` y `ficha-entidad.spec.ts` (**actualizar a la nueva API sin debilitarlos**; ≈ líneas 131-138 y 154)

## Contrato

```ts
// ficha-entidad.ts: sustituye  readonly enDiagrama = input(false);
/** Nombre del diagrama desde el que se abre la ficha; `null` si no se abre desde un diagrama. */
readonly diagrama = input<string | null>(null);

// filas-campos.ts
export function filasDeCampos(m: Especificacion, e: Entidad, diagrama: string | null): FilaCampo[];
// FilaCampo gana:  tipoParametros?: Params;   (queryParams del enlace del tipo)
```

- Relación con `diagrama` no nulo: `tipoEnlace = rutaDeDiagrama('entidades', diagrama)` y `tipoParametros = parametrosDeDetalle('entidades', r.destino)` (tarea 04).
  Con `diagrama === null`: `tipoEnlace = rutaDeEntidad(r.destino)` y sin parámetros (como hoy).
- El campo de estado sigue enlazando a `rutaDeEstados(e.nombre)` en ambos casos.
- En `ficha-entidad.html`, el `mlt-chip` del tipo pasa `[parametros]="fila.tipoParametros"` (tarea 03).
- Al abrir `/diagramas-entidades/<diagrama>?entidad=<destino>` y no estar el destino en ese diagrama, la página (tarea 15) elige el primero que lo tenga (`diagramaActivo`).

## Referencia del prototipo

`hrefEntidad(destino)` en `entidadDetalle` (≈ línea 1057): si el hash actual empieza por `#diagramas-entidades` el enlace va al diagrama, y si no a `#entidades/<destino>`.

## Criterios de aceptación

- Con `diagrama="Cuentas"` el chip de una relación a `Titular` tiene `href="/diagramas-entidades/Cuentas?entidad=Titular"`.
- Sin `diagrama` enlaza a `/entidades/Titular`.
- Nadie más usa `enDiagrama` (`grep` sin resultados).

## Tests esperados

Actualizar `filas-campos.spec.ts` y `ficha-entidad.spec.ts` (mismos casos, con el nuevo contrato: ruta con el nombre del diagrama + parámetros).

## Fuera de alcance de la tarea

Abrir el diálogo (Fase 4); `mlt-diagrama-entidades`.
