import { type ComponentFixture, TestBed } from '@angular/core/testing';

import ejemplo from '../../../../../../../../example/grafo.json';
import type { Grafo } from '../../../../../../../grafo/index.ts';
import { provideIconos } from '../../../../core/iconos/iconos';
import type { CambioArbol } from '../../../../shared/ui/componentes/arbol-checks/arbol-checks';
import type { NodoArbol } from '../../../../shared/ui/componentes/arbol-checks/filas';
import { arbolDeCarpetas } from './arbol-de-carpetas';
import { PanelCarpetas } from './panel-carpetas';

const EJEMPLO = ejemplo as unknown as Grafo;

describe('arbolDeCarpetas', () => {
  const todas = (nodos: readonly NodoArbol[]): NodoArbol[] =>
    nodos.flatMap((nodo) => [nodo, ...todas(nodo.hijas)]);

  it('tiene todas las carpetas del grafo, con su nombre, y ningún fichero', () => {
    const carpetas = EJEMPLO.nodos.filter(({ clase }) => clase === 'carpeta');
    const nombres = new Map(todas(arbolDeCarpetas(EJEMPLO)).map(({ id, nombre }) => [id, nombre]));
    expect(nombres).toEqual(new Map(carpetas.map(({ id, nombre }) => [id, nombre])));
    expect(nombres.size).toBe(46);
  });

  it('cada una va dentro de la suya, por orden de id aunque el grafo venga en otro', () => {
    const arbol = arbolDeCarpetas({ ...EJEMPLO, nodos: [...EJEMPLO.nodos].reverse() });
    expect(arbol.map(({ id }) => id)).toEqual(['back', 'front']);
    expect(arbol).toEqual(arbolDeCarpetas(EJEMPLO));
    const padres = new Map(EJEMPLO.nodos.map(({ id, padre }) => [id, padre]));
    for (const { id, hijas } of todas(arbol)) {
      for (const hija of hijas) expect(padres.get(hija.id)).toBe(id);
    }
  });
});

describe('PanelCarpetas', () => {
  let panel: ComponentFixture<PanelCarpetas>;
  let cambios: CambioArbol[];

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideIconos()] });
    panel = TestBed.createComponent(PanelCarpetas);
    panel.componentRef.setInput('grafo', EJEMPLO);
    panel.componentRef.setInput('ocultas', ['back/shared/util']);
    cambios = [];
    panel.componentInstance.cambio.subscribe((cambio) => cambios.push(cambio));
    await panel.whenStable();
  });

  const nodos = (): HTMLElement[] => [
    ...(panel.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="treeitem"]'),
  ];
  const marcados = (): (string | null)[] =>
    nodos()
      .filter((n) => n.querySelector('input')?.checked)
      .map((n) => n.getAttribute('aria-label'));

  it('dice qué hace y, al abrir, llega hasta las hijas de las de arriba', () => {
    expect((panel.nativeElement as HTMLElement).textContent).toContain('Lo marcado no sale nunca');
    const hastaLasHijas = arbolDeCarpetas(EJEMPLO).flatMap(({ nombre, hijas }) => [
      nombre,
      ...hijas.map((hija) => hija.nombre),
    ]);
    expect(nodos().map((n) => n.getAttribute('aria-label'))).toEqual(hastaLasHijas);
    expect(marcados()).toEqual([]);
  });

  it('se despliega hasta una carpeta de más adentro', async () => {
    panel.componentInstance.desplegarHasta('back/shared/util');
    await panel.whenStable();
    expect(marcados()).toEqual(['util']);
  });

  it('avisa de la que se marca', () => {
    nodos()[0].querySelector('input')?.click();
    expect(cambios).toEqual([{ id: 'back', marcado: true }]);
  });
});
