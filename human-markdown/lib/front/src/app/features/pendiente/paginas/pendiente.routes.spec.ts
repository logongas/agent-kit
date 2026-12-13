import { UrlMatchResult, UrlSegment } from '@angular/router';

import { PendientePagina } from './pendiente-pagina/pendiente-pagina';
import { routes } from './pendiente.routes';

const segmentos = (...paths: string[]) => paths.map((p) => new UrlSegment(p, {}));

describe('pendiente.routes', () => {
  it('exporta una única ruta con el título «Pendiente de decidir»', () => {
    expect(routes).toHaveLength(1);
    expect(routes[0].title).toBe('Pendiente de decidir');
  });

  it('carga la página PendientePagina de forma diferida', async () => {
    expect(await (routes[0].loadComponent as () => Promise<unknown>)()).toBe(PendientePagina);
  });

  describe('matcher', () => {
    const casar = (...paths: string[]) => (routes[0].matcher as (s: UrlSegment[]) => UrlMatchResult | null)(segmentos(...paths));

    it('acepta la URL vacía', () => {
      expect(casar()).not.toBeNull();
    });

    it('acepta un segmento y lo expone como parámetro id', () => {
      expect(casar('S-02')!.posParams!['id'].path).toBe('S-02');
    });

    it('rechaza más de un segmento', () => {
      expect(casar('S-02', 'x')).toBeNull();
    });
  });
});
