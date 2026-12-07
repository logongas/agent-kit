import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { apiUrl } from '../api';
import { CambiosVista, VistaGuardada } from './vista.model';

@Injectable({ providedIn: 'root' })
export class VistaApi {
  private readonly http = inject(HttpClient);

  /**
   * Guarda lo que ha hecho la persona (revisado, pendientes, posiciones) en el spec.json. Devuelve la versión
   * resultante, para que el front no se recargue por su propia escritura. Si falla, el error (HttpErrorResponse)
   * se propaga: mostrarlo con `mensajesError()`.
   */
  guardar(cambios: CambiosVista): Promise<VistaGuardada> {
    return firstValueFrom(this.http.patch<VistaGuardada>(apiUrl('vista'), cambios));
  }
}
