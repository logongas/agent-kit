import { Route } from '@angular/router';

import { routes } from './app.routes';
import { OPCIONES_MENU } from './shared/common/menu-lateral/opciones-menu';

describe('app.routes', () => {
  const layout = routes.find((r) => r.path === '' && r.children)!;
  const hijos = layout.children!;
  const deVista = (id: string): Route | undefined => hijos.find((r) => r.path === id);

  it('la raíz carga MainLayout con las vistas como hijas', () => {
    expect(layout).toBeDefined();
    expect(typeof layout.loadComponent).toBe('function');
    expect(hijos.length).toBeGreaterThan(0);
  });

  it('la raíz redirige a progreso', () => {
    const raiz = hijos.find((r) => r.path === '' && r.redirectTo);
    expect(raiz).toMatchObject({ pathMatch: 'full', redirectTo: 'progreso' });
  });

  it('lo desconocido redirige a progreso', () => {
    expect(routes.find((r) => r.path === '**')).toMatchObject({ redirectTo: 'progreso' });
  });

  it.each(OPCIONES_MENU.map((o) => o.id))('«%s» tiene su path entre los hijos de MainLayout y carga sus rutas', (id) => {
    const ruta = deVista(id);
    expect(ruta, `falta la ruta de ${id}`).toBeDefined();
    expect(typeof ruta!.loadChildren).toBe('function');
  });

  it('no hay hijos de más: cada ruta de vista (salvo la raíz) está en el menú', () => {
    const paths = hijos.filter((r) => r.loadChildren).map((r) => r.path);
    expect(paths.sort()).toEqual(OPCIONES_MENU.map((o) => o.id).sort());
  });

  it('progreso lleva data.robot === false', () => {
    expect(deVista('progreso')!.data?.['robot']).toBe(false);
  });

  it('el resto de las vistas no lleva data.robot', () => {
    for (const o of OPCIONES_MENU.filter((x) => x.id !== 'progreso')) {
      expect(deVista(o.id)!.data?.['robot'], o.id).toBeUndefined();
    }
  });

  it.each(OPCIONES_MENU.map((o) => o.id))('«%s»: loadChildren resuelve a un array no vacío con title en todas sus rutas', async (id) => {
    const cargadas = await (deVista(id)!.loadChildren as () => Promise<Route[]>)();
    expect(Array.isArray(cargadas)).toBe(true);
    expect(cargadas.length).toBeGreaterThan(0);
    for (const r of cargadas) {
      expect(typeof r.title, `${id}: una ruta sin title`).toBe('string');
      expect((r.title as string).length).toBeGreaterThan(0);
    }
  });
});
