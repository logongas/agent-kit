import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { apiUrl } from '../api';
import { SpecJson, SpecVersion } from './spec.model';

@Injectable({ providedIn: 'root' })
export class SpecApi {
  private readonly http = inject(HttpClient);

  /** La especificación completa (spec.json) con la «vista» de la persona. */
  getSpec() {
    return httpResource<SpecJson | null>(() => apiUrl('spec.json'));
  }

  /** La versión actual del spec.json, para saber si hay que volver a leerlo (polling). Si falla, el error se propaga. */
  version(): Promise<SpecVersion> {
    return firstValueFrom(this.http.get<SpecVersion>(apiUrl('spec', 'version')));
  }
}
