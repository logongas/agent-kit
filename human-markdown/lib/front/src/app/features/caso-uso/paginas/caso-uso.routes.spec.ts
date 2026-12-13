import { UrlMatchResult, UrlSegment } from '@angular/router';

import { CasoUsoPagina } from './caso-uso-pagina/caso-uso-pagina';
import { routes } from './caso-uso.routes';

const segmentos = (...paths: string[]) => paths.map((p) => new UrlSegment(p, {}));

describe('caso-uso.routes', () => {
  it('exporta una única ruta con el título «Casos de uso»', () => {
    expect(routes).toHaveLength(1);
    expect(routes[0].title).toBe('Casos de uso');
  });

  it('carga la página CasoUsoPagina de forma diferida', async () => {
    const componente = await (routes[0].loadComponent as () => Promise<unknown>)();
    expect(componente).toBe(CasoUsoPagina);
  });

  describe('matcher', () => {
    const casar = (...paths: string[]) => (routes[0].matcher as (s: UrlSegment[]) => UrlMatchResult | null)(segmentos(...paths));

    it('acepta la URL vacía', () => {
      expect(casar()).not.toBeNull();
    });

    it('acepta un id y lo expone como parámetro id', () => {
      expect(casar('CU-04')!.posParams!['id'].path).toBe('CU-04');
    });

    it('acepta id y pestaña', () => {
      const r = casar('CU-04', 'escenarios')!;
      expect(r.posParams!['id'].path).toBe('CU-04');
      expect(r.posParams!['pestana'].path).toBe('escenarios');
    });

    it('rechaza una pestaña desconocida y más de dos segmentos', () => {
      expect(casar('CU-04', 'otra')).toBeNull();
      expect(casar('CU-04', 'flujo', 'x')).toBeNull();
    });
  });
});
