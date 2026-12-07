import { ProgresoPagina } from './progreso-pagina/progreso-pagina';
import { routes } from './progreso.routes';

describe('progreso.routes', () => {
  it('exporta una ruta con título', () => {
    expect(routes.length).toBe(1);
    expect(routes[0].title).toBe('Progreso');
  });

  it('la ruta es la raíz de la vista (sin segmento)', () => {
    expect(routes[0].path).toBe('');
  });

  it('carga ProgresoPagina', async () => {
    const componente = await (routes[0].loadComponent as () => Promise<unknown>)();
    expect(componente).toBe(ProgresoPagina);
  });
});
