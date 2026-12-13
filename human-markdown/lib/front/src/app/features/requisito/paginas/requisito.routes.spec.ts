import { UrlSegment } from '@angular/router';

import { RequisitoPagina } from './requisito-pagina/requisito-pagina';
import { routes } from './requisito.routes';

describe('requisito.routes', () => {
  const ruta = routes[0];
  const segmentos = (...paths: string[]) => paths.map((p) => new UrlSegment(p, {}));

  it('exporta una sola ruta con el título «Requisitos»', () => {
    expect(routes.length).toBe(1);
    expect(ruta.title).toBe('Requisitos');
  });

  it('usa un matcher y no un path', () => {
    expect(typeof ruta.matcher).toBe('function');
    expect(ruta.path).toBeUndefined();
  });

  it('el matcher acepta la vista sin segmento', () => {
    const r = ruta.matcher!(segmentos(), null!, ruta);
    expect(r).not.toBeNull();
    expect(r!.consumed).toEqual([]);
  });

  it('el matcher acepta un segmento y lo entrega como «id»', () => {
    const [segmento] = segmentos('X-01');
    const r = ruta.matcher!([segmento], null!, ruta);
    expect(r!.consumed).toEqual([segmento]);
    expect(r!.posParams!['id']).toBe(segmento);
  });

  it('el matcher no acepta dos segmentos', () => {
    expect(ruta.matcher!(segmentos('a', 'b'), null!, ruta)).toBeNull();
  });

  it('carga RequisitoPagina', async () => {
    const componente = await (ruta.loadComponent as () => Promise<unknown>)();
    expect(componente).toBe(RequisitoPagina);
  });
});
