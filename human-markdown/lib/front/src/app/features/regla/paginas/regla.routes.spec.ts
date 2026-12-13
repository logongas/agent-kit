import { UrlMatchResult, UrlSegment } from '@angular/router';

import { ReglaPagina } from './regla-pagina/regla-pagina';
import { routes } from './regla.routes';

const segmentos = (...paths: string[]) => paths.map((p) => new UrlSegment(p, {}));

describe('regla.routes', () => {
  it('exporta una única ruta con el título «Reglas y validaciones»', () => {
    expect(routes).toHaveLength(1);
    expect(routes[0].title).toBe('Reglas y validaciones');
  });

  it('carga la página ReglaPagina de forma diferida', async () => {
    expect(await (routes[0].loadComponent as () => Promise<unknown>)()).toBe(ReglaPagina);
  });

  describe('matcher', () => {
    const casar = (...paths: string[]) => (routes[0].matcher as (s: UrlSegment[]) => UrlMatchResult | null)(segmentos(...paths));

    it('acepta la URL vacía', () => {
      expect(casar()).not.toBeNull();
    });

    it('acepta un segmento y lo expone como parámetro id', () => {
      expect(casar('VAL-04')!.posParams!['id'].path).toBe('VAL-04');
    });

    it('rechaza más de un segmento', () => {
      expect(casar('VAL', 'x')).toBeNull();
    });
  });
});
