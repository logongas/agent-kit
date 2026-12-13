import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { mensajesError } from '../api';
import { VistaApi } from './vista-api';
import { CambiosVista } from './vista.model';

describe('VistaApi', () => {
  let api: VistaApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(VistaApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('hace un PATCH a /api/vista con los cambios como cuerpo y devuelve la versión', async () => {
    const cambios: CambiosVista = {
      revisado: { 'R-01': { huella: 'a1b2c3d4' }, 'entidad:Cuenta': null },
      pendiente: {
        'S-01': { huella: 'a1b2c3d4', decision: 'corregido', texto: 'Otro' },
        'Q-02': null,
      },
      posiciones: { 'diagramas-entidades': { Cuenta: { x: 120, y: 40 } }, 'estados/Cuenta': null },
    };
    const promesa = api.guardar(cambios);
    const req = http.expectOne('/api/vista');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual(cambios);
    req.flush({ version: 'v2' });
    expect(await promesa).toEqual({ version: 'v2' });
  });

  it('manda tal cual un cuerpo con solo uno de los mapas', async () => {
    const promesa = api.guardar({ revisado: { 'R-01': null } });
    const req = http.expectOne('/api/vista');
    expect(req.request.body).toEqual({ revisado: { 'R-01': null } });
    req.flush({ version: 'v3' });
    expect(await promesa).toEqual({ version: 'v3' });
  });

  it('un 400 se propaga como HttpErrorResponse con un mensaje por campo', async () => {
    const promesa = api.guardar({ revisado: { 'R-01': { huella: 'mal' } } });
    http
      .expectOne('/api/vista')
      .flush(
        { mensajes: ['revisado.R-01.huella: no es una huella'] },
        { status: 400, statusText: 'Bad Request' },
      );
    const error = await promesa.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(400);
    expect(mensajesError(error)).toEqual(['revisado.R-01.huella: no es una huella']);
  });

  it('un error de red también se propaga', async () => {
    const promesa = api.guardar({ revisado: {} });
    http.expectOne('/api/vista').error(new ProgressEvent('error'));
    expect(await promesa.catch((e: unknown) => e)).toBeInstanceOf(HttpErrorResponse);
  });
});
