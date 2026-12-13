import { DOCUMENT, inject, Injectable } from '@angular/core';

/** Fotogramas que se espera a que aparezca el elemento antes de rendirse. */
const FOTOGRAMAS_MAXIMOS = 20;

/** Milisegundos tras los que se quita la clase si no llega `animationend`. */
const RED_DE_SEGURIDAD_MS = 1500;

/** Destacado temporal de un elemento al llegar por URL: scroll hasta él y la clase global `g--flash`. */
@Injectable({ providedIn: 'root' })
export class FlashService {
  private readonly document = inject(DOCUMENT);

  /** Cancela la espera o el destacado en curso (solo hay uno a la vez). */
  private cancelar: (() => void) | null = null;

  /** Hace scroll hasta el elemento con ese `id` y lo destaca un instante. No hace nada sin `id` o si el elemento no aparece. */
  destacar(id: string | null | undefined): void {
    this.cancelar?.();
    this.cancelar = null;
    if (!id) return;

    const ventana = this.document.defaultView;
    if (!ventana) return;

    let vigente = true;
    let fotograma = 0;
    let pendiente: number | null = null;
    let limpiarElemento: (() => void) | null = null;

    this.cancelar = () => {
      vigente = false;
      if (pendiente !== null) ventana.cancelAnimationFrame(pendiente);
      limpiarElemento?.();
    };

    const intentar = (): void => {
      pendiente = null;
      if (!vigente) return;

      const el = this.document.getElementById(id);
      if (el) {
        limpiarElemento = this.resaltar(el, ventana);
        return;
      }
      if (++fotograma >= FOTOGRAMAS_MAXIMOS) return;
      pendiente = ventana.requestAnimationFrame(intentar);
    };

    intentar();
  }

  /** Scroll y animación sobre el elemento; devuelve la función que quita la clase y los oyentes. */
  private resaltar(el: HTMLElement, ventana: Window): () => void {
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    const quitar = (): void => {
      el.classList.remove('g--flash');
      el.removeEventListener('animationend', alTerminar);
      ventana.clearTimeout(temporizador);
    };
    // `animationend` burbuja: solo cuenta el de la propia animación del elemento
    const alTerminar = (e: Event): void => {
      if (e.target === el) quitar();
    };

    el.classList.remove('g--flash');
    void el.offsetWidth; // reflow: reinicia la animación si ya estaba puesta
    el.classList.add('g--flash');
    el.addEventListener('animationend', alTerminar);
    const temporizador = ventana.setTimeout(quitar, RED_DE_SEGURIDAD_MS);

    return quitar;
  }
}
