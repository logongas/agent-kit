import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { apiUrl } from '../api';
import { PeticionEnviada, PeticionNueva } from './peticion.model';

@Injectable({ providedIn: 'root' })
export class PeticionApi {
  private readonly http = inject(HttpClient);

  /** Envía una petición de cambio al agente. Si falla, el error (HttpErrorResponse) se propaga: mostrarlo con `mensajesError()`. */
  enviar(peticion: PeticionNueva): Promise<PeticionEnviada> {
    return firstValueFrom(this.http.post<PeticionEnviada>(apiUrl('Peticion'), peticion));
  }
}
