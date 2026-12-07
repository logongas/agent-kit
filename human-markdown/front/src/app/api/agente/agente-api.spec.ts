import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AgenteApi } from './agente-api';

describe('AgenteApi', () => {
  let api: AgenteApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(AgenteApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('hace un GET a /api/Agente sin cuerpo y devuelve el panel', async () => {
    const promesa = api.leer();
    const req = http.expectOne('/api/Agente');
    expect(req.request.method).toBe('GET');
    expect(req.request.body).toBeNull();
    req.flush({ panel: 'w11:p2' });
    expect(await promesa).toEqual({ panel: 'w11:p2' });
  });

  it('un error del back se propaga como HttpErrorResponse', async () => {
    const promesa = api.leer();
    http
      .expectOne('/api/Agente')
      .flush({ mensajes: ['no autorizado'] }, { status: 401, statusText: 'Unauthorized' });
    const error = await promesa.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(401);
  });
});
