import { ContextoPagina } from './contexto-pagina/contexto-pagina';
import { routes } from './contexto.routes';

describe('contexto.routes', () => {
  it('exporta una ruta con título', () => {
    expect(routes.length).toBe(1);
    expect(routes[0].title).toBe('Contexto');
  });

  it('la ruta es la raíz de la vista (sin segmento)', () => {
    expect(routes[0].path).toBe('');
  });

  it('carga ContextoPagina', async () => {
    const componente = await (routes[0].loadComponent as () => Promise<unknown>)();
    expect(componente).toBe(ContextoPagina);
  });
});
