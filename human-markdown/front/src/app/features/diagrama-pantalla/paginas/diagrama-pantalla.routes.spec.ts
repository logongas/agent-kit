import { UrlSegment } from '@angular/router';

import { DiagramaPantallaPagina } from './diagrama-pantalla-pagina/diagrama-pantalla-pagina';
import { routes } from './diagrama-pantalla.routes';

describe('diagrama-pantalla.routes', () => {
  const ruta = routes[0];
  const segmentos = (...paths: string[]) => paths.map((p) => new UrlSegment(p, {}));

  it('exporta una sola ruta con el título «Diagramas de pantallas»', () => {
    expect(routes.length).toBe(1);
    expect(ruta.title).toBe('Diagramas de pantallas');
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

  it('el matcher acepta un segmento y lo entrega como «diagrama»', () => {
    const [segmento] = segmentos('X-01');
    const r = ruta.matcher!([segmento], null!, ruta);
    expect(r!.consumed).toEqual([segmento]);
    expect(r!.posParams!['diagrama']).toBe(segmento);
  });

  it('el matcher no acepta dos segmentos', () => {
    expect(ruta.matcher!(segmentos('a', 'b'), null!, ruta)).toBeNull();
  });

  it('carga DiagramaPantallaPagina', async () => {
    const componente = await (ruta.loadComponent as () => Promise<unknown>)();
    expect(componente).toBe(DiagramaPantallaPagina);
  });
});
