import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { SpecApi } from './spec-api';

describe('SpecApi', () => {
  let api: SpecApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(SpecApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('version', () => {
    it('hace un GET a /api/spec/version sin cuerpo y devuelve la versión', async () => {
      const promesa = api.version();
      const req = http.expectOne('/api/spec/version');
      expect(req.request.method).toBe('GET');
      expect(req.request.body).toBeNull();
      req.flush({ version: '1765000000000-72000' });
      expect(await promesa).toEqual({ version: '1765000000000-72000' });
    });

    it('un error del back se propaga como HttpErrorResponse', async () => {
      const promesa = api.version();
      http
        .expectOne('/api/spec/version')
        .flush({ mensajes: ['sin spec'] }, { status: 503, statusText: 'Service Unavailable' });
      const error = await promesa.catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HttpErrorResponse);
      expect((error as HttpErrorResponse).status).toBe(503);
    });

    it('un error de red también se propaga', async () => {
      const promesa = api.version();
      http.expectOne('/api/spec/version').error(new ProgressEvent('error'));
      expect(await promesa.catch((e: unknown) => e)).toBeInstanceOf(HttpErrorResponse);
    });
  });

  describe('getSpec', () => {
    it('pide GET /api/spec.json', async () => {
      const recurso = TestBed.runInInjectionContext(() => api.getSpec());
      TestBed.tick();
      const req = http.expectOne('/api/spec.json');
      expect(req.request.method).toBe('GET');
      req.flush({ formato: 'human-spec/spec@1' });
      await Promise.resolve();
      TestBed.tick();
      expect(recurso.hasValue()).toBe(true);
    });
  });
});
