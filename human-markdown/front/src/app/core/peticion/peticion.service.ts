import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';

import { AgenteApi } from '../../api/agente/agente-api';
import { Agente } from '../../api/agente/agente.model';
import { PeticionApi } from '../../api/peticion/peticion-api';
import { PeticionEnviada } from '../../api/peticion/peticion.model';
import { construirMensaje } from './peticion';

/** Envía al agente las peticiones de cambio y sabe a qué panel de herdr van (lo fija el back al arrancar). */
@Injectable({ providedIn: 'root' })
export class PeticionService {
  private readonly api = inject(PeticionApi);
  private readonly agenteApi = inject(AgenteApi);
  private readonly router = inject(Router);

  private readonly _agente = signal<Agente | null>(null);

  /** El panel de herdr del agente destino, el último que dijo el back; vacío mientras no se haya leído. */
  readonly panel = computed(() => this._agente()?.panel ?? '');

  /** Lee del back el agente destino y lo deja en `panel`. Si falla, el error se propaga y `panel` no cambia. */
  async cargarAgente(): Promise<Agente> {
    const agente = await this.agenteApi.leer();
    this._agente.set(agente);
    return agente;
  }

  /** El texto que le llegará al agente (también para la vista previa). */
  mensaje(contexto: string[], texto: string): string {
    return construirMensaje({ titulo: document.title, url: this.router.url, contexto, texto });
  }

  /** Envía la petición. Si falla, el error se propaga. */
  enviar(contexto: string[], texto: string): Promise<PeticionEnviada> {
    return this.api.enviar({ mensaje: this.mensaje(contexto, texto) });
  }
}
