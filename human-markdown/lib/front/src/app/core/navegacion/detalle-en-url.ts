import { DestroyRef, effect, inject, Signal, untracked } from '@angular/core';
import { Observable, take } from 'rxjs';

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

/**
 * Liga el elemento de un parámetro de consulta con un diálogo: lo abre cuando aparece, lo deja abierto (cambia solo de contenido)
 * si el elemento cambia, lo cierra si el parámetro desaparece o la página se destruye, y solo llama a `cerrar` cuando la persona lo cierra.
 * Debe llamarse en un contexto de inyección (constructor de una página).
 */
export function detalleEnUrl<T>(opciones: OpcionesDetalleEnUrl<T>): void {
  const { elemento, abrir, cerrar } = opciones;

  let dialogo: DetalleAbierto | null = null;
  let cerradoPorUrl = false;
  let destruido = false;

  const abrirDialogo = (): void => {
    const ref = abrir(elemento);
    dialogo = ref;
    cerradoPorUrl = false;

    ref
      .afterClosed()
      .pipe(take(1))
      .subscribe(() => {
        if (dialogo !== ref) return;
        const loCerroLaUrl = cerradoPorUrl;
        dialogo = null;
        cerradoPorUrl = false;
        if (destruido) return;

        if (loCerroLaUrl) {
          // La URL volvió a traer un elemento mientras el diálogo se cerraba: se abre de nuevo
          if (elemento() !== null) abrirDialogo();
        } else if (elemento() !== null) {
          // La persona lo cerró y la URL aún lleva el parámetro
          cerrar();
        }
      });
  };

  effect(() => {
    const actual = elemento();
    untracked(() => {
      if (destruido) return;
      if (actual !== null) {
        if (dialogo === null) abrirDialogo();
      } else if (dialogo !== null && !cerradoPorUrl) {
        cerradoPorUrl = true;
        dialogo.close();
      }
    });
  });

  inject(DestroyRef).onDestroy(() => {
    destruido = true;
    const abierto = dialogo;
    dialogo = null;
    abierto?.close();
  });
}
