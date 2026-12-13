import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { apiUrl } from '../../api/api';
import { CABECERA_TOKEN, tokenInterceptor } from './token.interceptor';
import { META_TOKEN } from './token.service';

describe('tokenInterceptor', () => {
  let http: HttpClient;
  let controller: HttpTestingController;
  let documento: Document;

  function ponerMeta(contenido: string | null): void {
    const meta = documento.createElement('meta');
    meta.setAttribute('name', META_TOKEN);
    if (contenido !== null) meta.setAttribute('content', contenido);
    documento.head.appendChild(meta);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([tokenInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
    documento = TestBed.inject(DOCUMENT);
  });

  afterEach(() => {
    controller.verify();
    documento.querySelectorAll(`meta[name="${META_TOKEN}"]`).forEach((m) => m.remove());
  });

  it('con meta, una llamada a /api/... lleva la cabecera X-HM-Token con el token', () => {
    ponerMeta('abc123');
    http.get(apiUrl('spec.json')).subscribe();
    const req = controller.expectOne('/api/spec.json');
    expect(req.request.headers.get('X-HM-Token')).toBe('abc123');
    expect(CABECERA_TOKEN).toBe('X-HM-Token');
    req.flush({});
  });

  it('con meta, un POST a /api/Peticion también lleva la cabecera', () => {
    ponerMeta('abc123');
    http.post(apiUrl('Peticion'), { mensaje: 'hola' }).subscribe();
    const req = controller.expectOne('/api/Peticion');
    expect(req.request.headers.get('X-HM-Token')).toBe('abc123');
    req.flush({});
  });

  it('con meta, una llamada a otra URL no lleva la cabecera', () => {
    ponerMeta('abc123');
    http.get('https://fonts.googleapis.com/css2').subscribe();
    http.get('/assets/datos.json').subscribe();
    http.get('/apix/spec.json').subscribe();
    for (const req of controller.match(() => true)) {
      expect(req.request.headers.has('X-HM-Token')).toBe(false);
      req.flush({});
    }
  });

  it('sin meta no añade la cabecera y la llamada no falla', () => {
    let respuesta: unknown;
    http.get(apiUrl('spec.json')).subscribe((r) => (respuesta = r));
    const req = controller.expectOne('/api/spec.json');
    expect(req.request.headers.has('X-HM-Token')).toBe(false);
    req.flush({ ok: true });
    expect(respuesta).toEqual({ ok: true });
  });

  it('con un meta sin contenido o vacío no añade la cabecera', () => {
    ponerMeta('');
    ponerMeta(null);
    http.get(apiUrl('spec.json')).subscribe();
    const req = controller.expectOne('/api/spec.json');
    expect(req.request.headers.has('X-HM-Token')).toBe(false);
    req.flush({});
  });
});
