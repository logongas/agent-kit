import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { provideIconos } from '../../../../core/iconos/iconos';
import { ArbolChecks, type CambioArbol } from './arbol-checks';
import type { NodoArbol } from './filas';

const nodo = (id: string, ...hijas: NodoArbol[]): NodoArbol => ({ id, nombre: id, hijas });
const ARBOL = [
  nodo('front', nodo('api'), nodo('shared', nodo('ui'), nodo('common'))),
  nodo('back', nodo('db')),
];
const ENTERO = ['front', 'api', 'shared', 'ui', 'common', 'back', 'db'];

describe('ArbolChecks', () => {
  let arbol: ComponentFixture<ArbolChecks>;
  let cambios: CambioArbol[];

  async function pintar(
    marcados: readonly string[] = [],
    desplegados: readonly string[] = ['front', 'shared', 'back'],
  ): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideIconos()] });
    arbol = TestBed.createComponent(ArbolChecks);
    arbol.componentRef.setInput('nombre', 'Carpetas');
    arbol.componentRef.setInput('nodos', ARBOL);
    arbol.componentRef.setInput('marcados', marcados);
    arbol.componentRef.setInput('desplegados', desplegados);
    cambios = [];
    arbol.componentInstance.cambio.subscribe((cambio) => cambios.push(cambio));
    // En la página: fuera de ella nada puede tener el foco
    document.body.append(arbol.nativeElement as HTMLElement);
    await arbol.whenStable();
  }

  const nodos = (): HTMLElement[] => [
    ...(arbol.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="treeitem"]'),
  ];
  const nombres = (elementos: HTMLElement[]): (string | null)[] =>
    elementos.map((elemento) => elemento.getAttribute('aria-label'));
  const elNodo = (id: string): HTMLElement =>
    nodos().find((elemento) => elemento.getAttribute('aria-label') === id) as HTMLElement;
  const check = (id: string): HTMLInputElement =>
    elNodo(id).querySelector('input') as HTMLInputElement;
  const flecha = (id: string): HTMLElement => elNodo(id).querySelector('button') as HTMLElement;
  const marcados = (): (string | null)[] =>
    nombres(nodos().filter((n) => n.querySelector('input')?.checked));
  const apagados = (): (string | null)[] =>
    nombres(nodos().filter((n) => n.querySelector('input')?.disabled));
  const tachados = (): (string | null)[] =>
    nombres(nodos().filter((n) => n.querySelector('.c-check__control--tachado')));

  async function poner(entrada: string, valor: unknown): Promise<void> {
    arbol.componentRef.setInput(entrada, valor);
    await arbol.whenStable();
  }

  /** Aprieta la tecla en lo que tiene el foco. */
  async function tecla(key: string): Promise<void> {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
    await arbol.whenStable();
  }

  describe('desplegar', () => {
    it('al abrir, solo salen desplegados los que se le digan', async () => {
      await pintar([], ['front']);
      expect(nombres(nodos())).toEqual(['front', 'api', 'shared', 'back']);
      expect(nodos().map((n) => n.getAttribute('aria-expanded'))).toEqual([
        'true',
        null,
        'false',
        'false',
      ]);
      expect(nodos().map((n) => n.getAttribute('aria-level'))).toEqual(['1', '2', '2', '1']);
    });

    it('la flecha despliega y pliega, sin marcar nada, y lo dice', async () => {
      await pintar([], ['front']);
      flecha('shared').click();
      await arbol.whenStable();
      expect(nombres(nodos())).toEqual(['front', 'api', 'shared', 'ui', 'common', 'back']);
      expect(arbol.componentInstance.desplegados()).toEqual(['front', 'shared']);
      expect(flecha('shared').getAttribute('aria-label')).toBe('Plegar shared');
      flecha('front').click();
      await arbol.whenStable();
      expect(nombres(nodos())).toEqual(['front', 'back']);
      expect(arbol.componentInstance.desplegados()).toEqual(['shared']);
      expect(cambios).toEqual([]);
    });

    it('desde fuera se despliega hasta un nodo, sin plegar lo demás', async () => {
      await pintar([], ['back']);
      arbol.componentInstance.desplegarHasta('ui');
      await arbol.whenStable();
      expect(nombres(nodos())).toEqual(ENTERO);
    });

    it('hasta uno que no existe o de los de arriba, no cambia nada', async () => {
      await pintar([], []);
      arbol.componentInstance.desplegarHasta('otro');
      arbol.componentInstance.desplegarHasta('front');
      await arbol.whenStable();
      expect(nombres(nodos())).toEqual(['front', 'back']);
    });

    it('sigue a quien lo usa, también al plegar', async () => {
      await pintar();
      await poner('desplegados', ['back']);
      expect(nombres(nodos())).toEqual(['front', 'back', 'db']);
    });
  });

  describe('marcar', () => {
    it('avisa al marcar y al desmarcar, y no cambia la lista por su cuenta', async () => {
      await pintar(['api']);
      check('ui').click();
      check('api').click();
      expect(cambios).toEqual([
        { id: 'ui', marcado: true },
        { id: 'api', marcado: false },
      ]);
      expect(arbol.componentInstance.marcados()).toEqual(['api']);
    });

    it('lo de dentro de uno marcado sale marcado, apagado y tachado', async () => {
      await pintar(['front']);
      expect(marcados()).toEqual(['front', 'api', 'shared', 'ui', 'common']);
      expect(apagados()).toEqual(['api', 'shared', 'ui', 'common']);
      expect(tachados()).toEqual(['front', 'api', 'shared', 'ui', 'common']);
      expect(elNodo('ui').getAttribute('aria-checked')).toBe('true');
      expect(elNodo('ui').getAttribute('aria-disabled')).toBe('true');
      check('ui').click();
      expect(cambios).toEqual([]);
    });

    it('al desmarcar el de arriba, sigue marcado el de dentro que estaba en la lista', async () => {
      await pintar(['front', 'ui']);
      expect(apagados()).toEqual(['api', 'shared', 'ui', 'common']);
      check('front').click();
      expect(cambios).toEqual([{ id: 'front', marcado: false }]);
      await poner('marcados', ['ui']);
      expect(marcados()).toEqual(['ui']);
      expect(apagados()).toEqual([]);
      expect(tachados()).toEqual(['ui']);
      check('ui').click();
      expect(cambios.at(-1)).toEqual({ id: 'ui', marcado: false });
    });

    it('lo que se despliega dentro de uno marcado sale ya marcado y apagado', async () => {
      await pintar(['front'], []);
      flecha('front').click();
      await arbol.whenStable();
      expect(marcados()).toEqual(['front', 'api', 'shared']);
      expect(apagados()).toEqual(['api', 'shared']);
    });
  });

  describe('con el teclado', () => {
    it('es una sola parada del tabulador', async () => {
      await pintar();
      const paradas = (arbol.nativeElement as HTMLElement).querySelectorAll(
        '[tabindex="0"], input:not([tabindex="-1"]), button:not([tabindex="-1"])',
      );
      expect([...paradas]).toEqual([elNodo('front')]);
    });

    it('las flechas recorren, despliegan y pliegan', async () => {
      await pintar([], ['front']);
      elNodo('front').focus();
      await tecla('ArrowDown');
      await tecla('ArrowDown');
      expect(document.activeElement).toBe(elNodo('shared'));
      await tecla('ArrowRight');
      expect(nombres(nodos())).toContain('ui');
      await tecla('ArrowRight');
      expect(document.activeElement).toBe(elNodo('ui'));
      await tecla('ArrowLeft');
      await tecla('ArrowLeft');
      expect(document.activeElement).toBe(elNodo('shared'));
      expect(nombres(nodos())).not.toContain('ui');
    });

    it('Espacio e Intro marcan o desmarcan, menos lo de dentro de uno marcado', async () => {
      await pintar(['back']);
      elNodo('front').focus();
      await tecla(' ');
      await tecla('End');
      expect(document.activeElement).toBe(elNodo('db'));
      await tecla(' ');
      await tecla('ArrowUp');
      await tecla('Enter');
      expect(cambios).toEqual([
        { id: 'front', marcado: true },
        { id: 'back', marcado: false },
      ]);
    });

    it('tras pulsar un check, el teclado sigue desde su nodo', async () => {
      await pintar();
      check('api').focus();
      expect(document.activeElement).toBe(elNodo('api'));
      await tecla('ArrowDown');
      expect(document.activeElement).toBe(elNodo('shared'));
    });
  });

  it('al cambiar los nodos pinta los nuevos, con lo desplegado que siga existiendo', async () => {
    await pintar(['ui']);
    await poner('nodos', [nodo('front', nodo('shared', nodo('ui'), nodo('nueva'))), nodo('otra')]);
    expect(nombres(nodos())).toEqual(['front', 'shared', 'ui', 'nueva', 'otra']);
    expect(marcados()).toEqual(['ui']);
  });
});
