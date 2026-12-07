---
description: Tarea 03 de la Fase 4 - core/navegacion/detalle-en-url.ts con detalleEnUrl, helper que liga el elemento de un parámetro de consulta con un diálogo (lo abre, cambia su contenido sin cerrarlo, lo cierra si el parámetro desaparece o la página se destruye, y navega para quitar el parámetro solo cuando la persona lo cierra).
---

# 03 · `detalleEnUrl`

## Objetivo

El patrón «URL con `?entidad=` ↔ diálogo abierto» lo necesitan las dos páginas de diagrama (tareas 11 y 12), así que se escribe **una vez** como función de `core/navegacion` (ADR-08 y las
reglas de la fase: un patrón repetido no se copia). Es la dueña del ciclo de vida del diálogo; la página solo le dice qué elemento hay en la URL, cómo abrir el diálogo y cómo quitar el parámetro.

## Ficheros a crear

- `front/src/app/core/navegacion/detalle-en-url.ts` y su `.spec.ts`.

## Contrato

```ts
import { Signal } from '@angular/core';
import { Observable } from 'rxjs';

/** Lo mínimo que se necesita de un diálogo abierto (cabe un `MatDialogRef`). */
export interface DetalleAbierto {
  close(): void;
  afterClosed(): Observable<unknown>;
}

export interface OpcionesDetalleEnUrl<T> {
  /** El elemento de la URL ya resuelto: `null` si no hay parámetro o no existe en la spec. */
  elemento: Signal<T | null>;
  /** Abre el diálogo pasándole la señal (el diálogo la lee y cambia de contenido solo). */
  abrir: (elemento: Signal<T | null>) => DetalleAbierto;
  /** Quita el parámetro de la URL; se llama solo cuando la persona cierra el diálogo y la URL aún trae elemento. */
  cerrar: () => void;
}

/** Debe llamarse en un contexto de inyección (constructor de una página). Crea el `effect` y el `onDestroy`. */
export function detalleEnUrl<T>(opciones: OpcionesDetalleEnUrl<T>): void;
```

Comportamiento (con `effect` y `untracked` para no reabrir por cambios internos; `DestroyRef` de `inject`):

1. `elemento()` pasa de `null` a un valor y no hay diálogo → `abrir(elemento)` y guardar la referencia; suscribirse a `afterClosed()` (una vez).
2. `elemento()` cambia de un valor a otro con el diálogo abierto → **no hace nada** (el diálogo lee la señal y se actualiza solo).
3. `elemento()` pasa a `null` con el diálogo abierto → `close()`; al llegar `afterClosed`, `elemento()` ya es `null` → no se llama a `cerrar` (la URL ya está limpia).
4. La persona cierra el diálogo (×, Esc, fondo) → llega `afterClosed` con `elemento()` aún con valor → se llama a `cerrar()`. Se olvida la referencia (se podrá volver a abrir).
5. La página se destruye (`DestroyRef.onDestroy`) con el diálogo abierto → `close()` y **no** se llama a `cerrar` (hay que marcar un indicador «destruido» antes de cerrar: la navegación que destruyó la página ya hizo su trabajo).
6. Si `abrir` ya se llamó y `afterClosed` aún no llegó, un nuevo valor no abre un segundo diálogo.

## Referencia

`core/navegacion/flash.service.ts` (cómo se usa un `effect` con `untracked` y se limpia al destruir) y `agents_wiki/front/dialogo/examples/uso.ts`.

## Criterios de aceptación

- Los seis comportamientos de arriba, cada uno con un test.
- Sin dependencias de `shared/` ni de `features/`; no importa `MatDialog` (solo la interfaz estructural `DetalleAbierto`).

## Tests esperados

(Los escribe el paso de tests.) Con `TestBed.runInInjectionContext` y un falso `DetalleAbierto` (un `Subject` para `afterClosed`; `close` que lo emite): abrir, cambiar de A a B sin reabrir, pasar a `null` cierra y no llama a `cerrar`, cierre
manual llama a `cerrar` una vez, destruir el contexto (`TestBed.resetTestingModule()` o un `DestroyRef` propio) cierra y no llama a `cerrar`, y nunca dos diálogos a la vez. `await` a `fixture.whenStable()`/`TestBed.tick()` para los `effect`.

## Fuera de alcance de la tarea

Los servicios de diálogo (06 y 07) y las páginas (11 y 12).
