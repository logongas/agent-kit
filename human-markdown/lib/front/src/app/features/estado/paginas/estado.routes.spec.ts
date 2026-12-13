import { UrlMatchResult, UrlSegment } from '@angular/router';

import { EstadoPagina } from './estado-pagina/estado-pagina';
import { routes } from './estado.routes';

const segmentos = (...paths: string[]) => paths.map((p) => new UrlSegment(p, {}));

describe('estado.routes', () => {
  it('exporta una única ruta con el título «Estados»', () => {
    expect(routes).toHaveLength(1);
    expect(routes[0].title).toBe('Estados');
  });

  it('carga la página EstadoPagina de forma diferida', async () => {
    expect(await (routes[0].loadComponent as () => Promise<unknown>)()).toBe(EstadoPagina);
  });

  describe('matcher', () => {
    const casar = (...paths: string[]) => (routes[0].matcher as (s: UrlSegment[]) => UrlMatchResult | null)(segmentos(...paths));

    it('acepta la URL vacía', () => {
      expect(casar()).not.toBeNull();
    });

    it('acepta un segmento y lo expone como parámetro entidad', () => {
      expect(casar('Cuenta')!.posParams!['entidad'].path).toBe('Cuenta');
    });

    it('rechaza más de un segmento', () => {
      expect(casar('Cuenta', 'x')).toBeNull();
    });
  });
});
