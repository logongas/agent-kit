import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { apiUrl } from '../api';
import { Agente } from './agente.model';

@Injectable({ providedIn: 'root' })
export class AgenteApi {
  private readonly http = inject(HttpClient);

  /** El agente destino de las peticiones (solo lectura). Si falla, el error se propaga. */
  leer(): Promise<Agente> {
    return firstValueFrom(this.http.get<Agente>(apiUrl('Agente')));
  }
}
