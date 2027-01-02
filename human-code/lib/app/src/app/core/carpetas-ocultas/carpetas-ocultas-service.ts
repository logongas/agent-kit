import { DOCUMENT, inject, Injectable, signal } from '@angular/core';

import type { Id } from '../../../../../grafo/index.ts';

/** Una sola para todas las páginas que se abran en este navegador, sean de la rama o del proyecto que sean. */
export const CLAVE = 'human-code.carpetas-ocultas';

/**
 * Las carpetas que se han marcado para que no salgan nunca, recordadas en el navegador. Puede haber algunas que esta
 * página no tiene: son de otra rama o de otro proyecto, y se conservan. Si no se puede leer o guardar, solo no se recuerdan.
 */
@Injectable({ providedIn: 'root' })
export class CarpetasOcultasService {
  private readonly ventana = inject(DOCUMENT).defaultView;
  private readonly lista = signal(this.leer());
  readonly ids = this.lista.asReadonly();

  cambiar(id: Id, oculta: boolean): void {
    this.lista.update((ids) => conCambio(ids, id, oculta));
    // Sobre lo guardado ahora, y no sobre la lista de esta página: otra abierta a la vez puede haberlo cambiado
    this.guardar(conCambio(this.leer(), id, oculta));
  }

  private leer(): readonly Id[] {
    try {
      const guardado: unknown = JSON.parse(this.ventana?.localStorage.getItem(CLAVE) ?? '[]');
      return Array.isArray(guardado) ? guardado.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  }

  private guardar(ids: readonly Id[]): void {
    try {
      this.ventana?.localStorage.setItem(CLAVE, JSON.stringify(ids));
    } catch {
      // El navegador no deja: valen hasta que se cierre la página
    }
  }
}

function conCambio(ids: readonly Id[], id: Id, oculta: boolean): readonly Id[] {
  const otras = ids.filter((otra) => otra !== id);
  return oculta ? [...otras, id] : otras;
}
