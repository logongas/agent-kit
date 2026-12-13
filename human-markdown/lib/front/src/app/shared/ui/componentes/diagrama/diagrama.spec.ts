import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Diagrama } from './diagrama';
import { AristaDiagrama } from './diagrama-layout';

/*
 * jsdom no hace maquetación: `offsetWidth`/`offsetHeight` valen 0 y no hay `ResizeObserver`. Para que el diagrama
 * tenga medidas, los tests simulan los getters sobre `HTMLElement.prototype` (cada caja mide CAJA y cada etiqueta
 * oculta de medir mide ETIQUETA) y, donde hace falta, sustituyen `ResizeObserver` por un doble.
 */
const CAJA = { w: 100, h: 40 };
const ETIQUETA = { w: 60, h: 20 };

function simularMedidas(): void {
  const medida = (el: HTMLElement, eje: 'w' | 'h'): number => {
    if (el.classList.contains('c-diagrama__caja')) return CAJA[eje];
    if (el.classList.contains('c-diagrama__etiqueta--medida')) return ETIQUETA[eje];
    return 0;
  };
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return medida(this, 'w');
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return medida(this, 'h');
  });
}

@Component({
  imports: [Diagrama],
  template: `
    <mlt-diagrama
      [nodos]="nodos()"
      [aristas]="aristas()"
      [vertical]="vertical()"
      [draggable]="draggable()"
      [etiquetasAlResaltar]="etiquetasAlResaltar()"
      [directional]="directional()"
      [arrows]="arrows()"
      [ajustar]="ajustar()"
      [fitLabels]="fitLabels()"
      [backBelow]="backBelow()"
      [roots]="roots()"
      [posicionesGuardadas]="guardadas()"
      [ask]="ask()"
      (nodoPulsado)="pulsados.push($event)"
      (nodoSobre)="sobre.push($event)"
      (posicionesCambiadas)="cambios.push($event)"
    >
      <ng-template #caja let-id><span class="contenido">Caja {{ id }}</span></ng-template>
    </mlt-diagrama>
  `,
})
class Anfitrion {
  readonly diagrama = viewChild.required(Diagrama);
  readonly nodos = signal<{ id: string }[]>([{ id: 'a' }, { id: 'b' }]);
  readonly aristas = signal<AristaDiagrama[]>([{ from: 'a', to: 'b' }]);
  readonly vertical = signal(false);
  readonly draggable = signal(false);
  readonly etiquetasAlResaltar = signal(false);
  readonly directional = signal(false);
  readonly arrows = signal(true);
  readonly ajustar = signal(true);
  readonly fitLabels = signal(false);
  readonly backBelow = signal(false);
  readonly roots = signal<string[] | undefined>(undefined);
  readonly guardadas = signal<Record<string, { x: number; y: number }> | null>(null);
  readonly ask = signal<string | undefined>(undefined);

  readonly pulsados: string[] = [];
  readonly sobre: (string | null)[] = [];
  readonly cambios: Record<string, { x: number; y: number }>[] = [];
}

@Component({
  imports: [Diagrama],
  template: `
    <mlt-diagrama [nodos]="[{ id: 'a' }, { id: 'b' }]" [aristas]="aristas">
      <ng-template #caja let-id>{{ id }}</ng-template>
      <ng-template #etiqueta let-texto><b class="propia">«{{ texto }}»</b></ng-template>
    </mlt-diagrama>
  `,
})
class AnfitrionEtiqueta {
  readonly aristas: AristaDiagrama[] = [{ from: 'a', to: 'b', label: 'tiene' }];
}

/** Monta un anfitrión nuevo; si ya había otro en el mismo test, lo destruye (léelo antes de montar el siguiente). */
async function montar(configurar?: (a: Anfitrion) => void) {
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({ imports: [Anfitrion] }).compileComponents();
  const fixture = TestBed.createComponent(Anfitrion);
  configurar?.(fixture.componentInstance);
  await fixture.whenStable();
  return fixture;
}

const raiz = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
const cajas = (f: ComponentFixture<unknown>) =>
  Array.from(raiz(f).querySelectorAll<HTMLElement>('.c-diagrama__caja'));
const caja = (f: ComponentFixture<unknown>, id: string) =>
  raiz(f).querySelector<HTMLElement>(`.c-diagrama__caja[data-id="${id}"]`)!;
const aristas = (f: ComponentFixture<unknown>) =>
  Array.from(raiz(f).querySelectorAll<SVGGElement>('g.c-diagrama__arista'));
const contenedor = (f: ComponentFixture<unknown>) => raiz(f).querySelector<HTMLElement>('.c-diagrama')!;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Diagrama', () => {
  it('se crea (sin nodos no necesita la plantilla de la caja)', async () => {
    await TestBed.configureTestingModule({ imports: [Diagrama] }).compileComponents();
    const fixture = TestBed.createComponent(Diagrama);
    fixture.componentRef.setInput('nodos', []);
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.c-diagrama')).not.toBeNull();
  });

  it('se crea con nodos y aristas dentro de un anfitrión con la plantilla #caja', async () => {
    const fixture = await montar();
    expect(fixture.componentInstance.diagrama()).toBeTruthy();
  });

  it('pinta una caja por nodo con el contenido de la plantilla #caja', async () => {
    const fixture = await montar();
    const todas = cajas(fixture);
    expect(todas.map((c) => c.dataset['id'])).toEqual(['a', 'b']);
    expect(todas.map((c) => c.querySelector('.contenido')!.textContent)).toEqual(['Caja a', 'Caja b']);
  });

  it('pinta una ruta (path) por arista, con un d válido', async () => {
    const fixture = await montar((a) => {
      a.nodos.set([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
      a.aristas.set([
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
      ]);
    });
    const rutas = aristas(fixture).map((g) => g.querySelector('path')!);
    expect(rutas).toHaveLength(2);
    for (const p of rutas) {
      const d = p.getAttribute('d')!;
      expect(d.startsWith('M')).toBe(true);
      expect(d).not.toContain('NaN');
    }
  });

  it('añade y quita cajas y aristas al cambiar los nodos y las aristas', async () => {
    const fixture = await montar();
    fixture.componentInstance.nodos.set([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    fixture.componentInstance.aristas.set([
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ]);
    await fixture.whenStable();
    expect(cajas(fixture)).toHaveLength(3);
    expect(aristas(fixture)).toHaveLength(2);
    fixture.componentInstance.nodos.set([{ id: 'a' }]);
    fixture.componentInstance.aristas.set([]);
    await fixture.whenStable();
    expect(cajas(fixture)).toHaveLength(1);
    expect(aristas(fixture)).toHaveLength(0);
  });

  it('no pinta la ruta de una arista que apunta a un nodo inexistente', async () => {
    const fixture = await montar((a) => a.aristas.set([{ from: 'a', to: 'zz' }]));
    expect(aristas(fixture)).toHaveLength(0);
  });

  it('vuelca ask en data-ask del contenedor', async () => {
    const fixture = await montar((a) => a.ask.set('que hace esto'));
    expect(contenedor(fixture).getAttribute('data-ask')).toBe('que hace esto');
    const sin = await montar();
    expect(contenedor(sin).hasAttribute('data-ask')).toBe(false);
  });

  it('etiquetasAlResaltar pone el modificador que oculta las etiquetas sin resaltar', async () => {
    const fixture = await montar();
    expect(contenedor(fixture).classList).not.toContain('c-diagrama--etiquetas-al-resaltar');
    fixture.componentInstance.etiquetasAlResaltar.set(true);
    await fixture.whenStable();
    expect(contenedor(fixture).classList).toContain('c-diagrama--etiquetas-al-resaltar');
  });

  describe('medidas y colocación', () => {
    it('coloca las cajas con las medidas leídas del DOM (colGap 90, pad 30)', async () => {
      simularMedidas();
      const fixture = await montar();
      expect(caja(fixture, 'a').style.left).toBe('30px');
      expect(caja(fixture, 'a').style.top).toBe('30px');
      expect(caja(fixture, 'b').style.left).toBe('220px');
      expect(caja(fixture, 'b').style.top).toBe('30px');
      const stage = raiz(fixture).querySelector<HTMLElement>('.c-diagrama__stage')!;
      expect(stage.style.width).toBe('350px');
      expect(stage.style.height).toBe('100px');
    });

    it('dibuja la ruta entre los lados de las cajas medidas', async () => {
      simularMedidas();
      const fixture = await montar();
      expect(aristas(fixture)[0].querySelector('path')!.getAttribute('d')).toBe('M130,50 C175,50 175,50 220,50');
    });

    it('sin medidas (jsdom) no falla ni produce NaN', async () => {
      const fixture = await montar();
      expect(raiz(fixture).innerHTML).not.toContain('NaN');
      expect(caja(fixture, 'a').style.left).toBe('30px');
    });

    it('usa colGap y vertical para colocar', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.vertical.set(true));
      expect(caja(fixture, 'a').style.left).toBe('30px');
      expect(caja(fixture, 'b').style.left).toBe('30px');
      expect(caja(fixture, 'a').style.top).toBe('30px');
      expect(caja(fixture, 'b').style.top).toBe('160px');
    });

    it('con fitLabels mide las etiquetas ocultas y deja sitio a las de las aristas', async () => {
      simularMedidas();
      const fixture = await montar((a) => {
        a.fitLabels.set(true);
        a.aristas.set([{ from: 'a', to: 'b', label: 'tiene' }]);
      });
      expect(raiz(fixture).querySelectorAll('.c-diagrama__etiqueta--medida')).toHaveLength(1);
      // hueco = max(90, ancho de la etiqueta (60) + 50) = 110 → b.x = 30 + 100 + 110
      expect(caja(fixture, 'b').style.left).toBe('240px');
      ETIQUETA.w = 200;
      try {
        const grande = await montar((a) => {
          a.fitLabels.set(true);
          a.aristas.set([{ from: 'a', to: 'b', label: 'tiene' }]);
        });
        // hueco = 200 + 50
        expect(caja(grande, 'b').style.left).toBe(`${30 + 100 + 250}px`);
      } finally {
        ETIQUETA.w = 60;
      }
    });

    it('vigila cada caja con un ResizeObserver, recalcula al cambiar su tamaño y se desconecta al destruirse', async () => {
      const callbacks: (() => void)[] = [];
      const observados = new Set<Element>();
      const desconectado = vi.fn();
      class ResizeObserverFalso {
        constructor(cb: () => void) {
          callbacks.push(cb);
        }
        observe(el: Element) {
          observados.add(el);
        }
        unobserve(el: Element) {
          observados.delete(el);
        }
        disconnect = desconectado;
      }
      vi.stubGlobal('ResizeObserver', ResizeObserverFalso);
      simularMedidas();
      const fixture = await montar();
      expect(observados.size).toBe(2);
      expect(caja(fixture, 'b').style.left).toBe('220px');

      CAJA.w = 150;
      try {
        callbacks.forEach((cb) => cb());
        await fixture.whenStable();
        expect(caja(fixture, 'b').style.left).toBe('270px');
      } finally {
        CAJA.w = 100;
      }

      fixture.destroy();
      expect(desconectado).toHaveBeenCalled();
    });

    it('deja de vigilar las cajas que desaparecen', async () => {
      const observados = new Set<Element>();
      class ResizeObserverFalso {
        observe(el: Element) {
          observados.add(el);
        }
        unobserve(el: Element) {
          observados.delete(el);
        }
        disconnect() {
          observados.clear();
        }
      }
      vi.stubGlobal('ResizeObserver', ResizeObserverFalso);
      const fixture = await montar();
      fixture.componentInstance.nodos.set([{ id: 'a' }]);
      fixture.componentInstance.aristas.set([]);
      await fixture.whenStable();
      expect(observados.size).toBe(1);
    });

    it('el zoom de ajuste reduce el diagrama si no cabe (mínimo 0,6) y no lo toca con ajustar = false', async () => {
      simularMedidas();
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(200);
      const zoom = (f: ComponentFixture<unknown>) =>
        raiz(f).querySelector<HTMLElement>('.c-diagrama__stage')!.style.getPropertyValue('zoom');

      const ajustado = await montar();
      // ancho 350 > 200 - 24 → 176 / 350 = 0,50 → mínimo 0,6
      expect(zoom(ajustado)).toBe('0.6');

      const sinAjuste = await montar((a) => a.ajustar.set(false));
      expect(zoom(sinAjuste)).toBe('1');
    });

    it('el zoom es 1 si el diagrama cabe', async () => {
      simularMedidas();
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1000);
      const fixture = await montar();
      expect(raiz(fixture).querySelector<HTMLElement>('.c-diagrama__stage')!.style.getPropertyValue('zoom')).toBe('1');
    });
  });

  describe('posiciones guardadas', () => {
    it('mueve las cajas a las posiciones guardadas y las enseña como personalizadas', async () => {
      simularMedidas();
      const fixture = await montar();
      const diagrama = fixture.componentInstance.diagrama();
      expect(diagrama.personalizado()).toBe(false);

      fixture.componentInstance.guardadas.set({ a: { x: 500, y: 300 } });
      await fixture.whenStable();
      expect(caja(fixture, 'a').style.left).toBe('500px');
      expect(caja(fixture, 'a').style.top).toBe('300px');
      expect(caja(fixture, 'b').style.left).toBe('220px');
      expect(diagrama.personalizado()).toBe(true);
    });

    it('con {} o null vuelve a la colocación automática', async () => {
      simularMedidas();
      const fixture = await montar();
      fixture.componentInstance.guardadas.set({ a: { x: 500, y: 300 } });
      await fixture.whenStable();

      fixture.componentInstance.guardadas.set({});
      await fixture.whenStable();
      expect(caja(fixture, 'a').style.left).toBe('30px');
      expect(fixture.componentInstance.diagrama().personalizado()).toBe(false);

      fixture.componentInstance.guardadas.set({ a: { x: 500, y: 300 } });
      await fixture.whenStable();
      fixture.componentInstance.guardadas.set(null);
      await fixture.whenStable();
      expect(caja(fixture, 'a').style.left).toBe('30px');
      expect(fixture.componentInstance.diagrama().personalizado()).toBe(false);
    });

    it('con posiciones guardadas desde el principio ya es personalizado', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.guardadas.set({ b: { x: 10, y: 20 } }));
      expect(caja(fixture, 'b').style.left).toBe('10px');
      expect(fixture.componentInstance.diagrama().personalizado()).toBe(true);
    });
  });

  describe('resaltar', () => {
    const tresNodos = (a: Anfitrion) => {
      a.nodos.set([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
      a.aristas.set([
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
      ]);
    };

    it('pone --sel en la caja, --near en ella y sus vecinas, --foco en el contenedor y --on en sus aristas', async () => {
      const fixture = await montar(tresNodos);
      fixture.componentInstance.diagrama().resaltar('a');
      await fixture.whenStable();

      expect(caja(fixture, 'a').classList).toContain('c-diagrama__caja--sel');
      expect(caja(fixture, 'b').classList).not.toContain('c-diagrama__caja--sel');
      expect(caja(fixture, 'a').classList).toContain('c-diagrama__caja--near');
      expect(caja(fixture, 'b').classList).toContain('c-diagrama__caja--near');
      expect(caja(fixture, 'c').classList).not.toContain('c-diagrama__caja--near');
      expect(contenedor(fixture).classList).toContain('c-diagrama--foco');
      const [ab, bc] = aristas(fixture);
      expect(ab.classList).toContain('c-diagrama__arista--on');
      expect(bc.classList).not.toContain('c-diagrama__arista--on');
    });

    it('resaltar(null) lo quita todo', async () => {
      const fixture = await montar(tresNodos);
      const diagrama = fixture.componentInstance.diagrama();
      diagrama.resaltar('b');
      await fixture.whenStable();
      expect(raiz(fixture).querySelectorAll('.c-diagrama__arista--on')).toHaveLength(2);

      diagrama.resaltar(null);
      await fixture.whenStable();
      expect(raiz(fixture).querySelectorAll('.c-diagrama__caja--sel, .c-diagrama__caja--near')).toHaveLength(0);
      expect(raiz(fixture).querySelectorAll('.c-diagrama__arista--on')).toHaveLength(0);
      expect(contenedor(fixture).classList).not.toContain('c-diagrama--foco');
    });

    it('cambiar de caja mueve el resaltado', async () => {
      const fixture = await montar(tresNodos);
      const diagrama = fixture.componentInstance.diagrama();
      diagrama.resaltar('a');
      await fixture.whenStable();
      diagrama.resaltar('c');
      await fixture.whenStable();
      expect(caja(fixture, 'a').classList).not.toContain('c-diagrama__caja--sel');
      expect(caja(fixture, 'c').classList).toContain('c-diagrama__caja--sel');
      expect(caja(fixture, 'a').classList).not.toContain('c-diagrama__caja--near');
    });

    it('con directional no activa las aristas que solo llegan al nodo', async () => {
      const fixture = await montar((a) => {
        a.directional.set(true);
        a.nodos.set([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
        a.aristas.set([
          { from: 'a', to: 'b' },
          { from: 'c', to: 'a' },
        ]);
      });
      fixture.componentInstance.diagrama().resaltar('a');
      await fixture.whenStable();
      const [saliente, entrante] = aristas(fixture);
      expect(saliente.classList).toContain('c-diagrama__arista--on');
      expect(saliente.classList).toContain('c-diagrama__arista--dir-fwd');
      expect(entrante.classList).not.toContain('c-diagrama__arista--on');
      expect(caja(fixture, 'b').classList).toContain('c-diagrama__caja--near');
      expect(caja(fixture, 'c').classList).not.toContain('c-diagrama__caja--near');
    });

    it('con directional una arista both que llega al nodo se activa con --dir-rev', async () => {
      const fixture = await montar((a) => {
        a.directional.set(true);
        a.aristas.set([{ from: 'a', to: 'b', both: true }]);
      });
      fixture.componentInstance.diagrama().resaltar('b');
      await fixture.whenStable();
      const [g] = aristas(fixture);
      expect(g.classList).toContain('c-diagrama__arista--on');
      expect(g.classList).toContain('c-diagrama__arista--dir-rev');
      expect(g.classList).not.toContain('c-diagrama__arista--dir-fwd');
    });

    it('el resaltado se conserva al redibujar (cambio de posiciones)', async () => {
      simularMedidas();
      const fixture = await montar();
      fixture.componentInstance.diagrama().resaltar('a');
      await fixture.whenStable();
      fixture.componentInstance.guardadas.set({ a: { x: 400, y: 200 } });
      await fixture.whenStable();
      expect(caja(fixture, 'a').classList).toContain('c-diagrama__caja--sel');
      expect(aristas(fixture)[0].classList).toContain('c-diagrama__arista--on');
    });
  });

  describe('eventos de las cajas', () => {
    it('emite nodoPulsado al hacer click en una caja, también en su contenido', async () => {
      const fixture = await montar();
      caja(fixture, 'a').click();
      caja(fixture, 'b').querySelector<HTMLElement>('.contenido')!.click();
      expect(fixture.componentInstance.pulsados).toEqual(['a', 'b']);
    });

    it('mouseenter resalta la caja y emite nodoSobre; mouseleave lo quita y emite null', async () => {
      const fixture = await montar();
      caja(fixture, 'a').dispatchEvent(new MouseEvent('mouseenter'));
      await fixture.whenStable();
      expect(fixture.componentInstance.sobre).toEqual(['a']);
      expect(caja(fixture, 'a').classList).toContain('c-diagrama__caja--sel');
      expect(contenedor(fixture).classList).toContain('c-diagrama--foco');

      caja(fixture, 'a').dispatchEvent(new MouseEvent('mouseleave'));
      await fixture.whenStable();
      expect(fixture.componentInstance.sobre).toEqual(['a', null]);
      expect(caja(fixture, 'a').classList).not.toContain('c-diagrama__caja--sel');
      expect(contenedor(fixture).classList).not.toContain('c-diagrama--foco');
    });
  });

  describe('flechas', () => {
    const marcador = (f: ComponentFixture<unknown>) => raiz(f).querySelector('marker')!.getAttribute('id')!;

    it('las rutas llevan marker-end con el id del marcador de la instancia', async () => {
      const fixture = await montar();
      const path = aristas(fixture)[0].querySelector('path')!;
      expect(path.getAttribute('marker-end')).toBe(`url(#${marcador(fixture)})`);
      expect(path.hasAttribute('marker-start')).toBe(false);
    });

    it('con arrows = false no hay punta de flecha', async () => {
      const fixture = await montar((a) => a.arrows.set(false));
      const path = aristas(fixture)[0].querySelector('path')!;
      expect(path.hasAttribute('marker-end')).toBe(false);
      expect(path.hasAttribute('marker-start')).toBe(false);
    });

    it('una arista both lleva punta en los dos extremos', async () => {
      const fixture = await montar((a) => a.aristas.set([{ from: 'a', to: 'b', both: true }]));
      const path = aristas(fixture)[0].querySelector('path')!;
      expect(path.hasAttribute('marker-end')).toBe(true);
      expect(path.hasAttribute('marker-start')).toBe(true);
    });

    it('en una arista both resaltada solo queda la punta de la dirección útil', async () => {
      const fixture = await montar((a) => {
        a.directional.set(true);
        a.aristas.set([{ from: 'a', to: 'b', both: true }]);
      });
      const diagrama = fixture.componentInstance.diagrama();
      const path = aristas(fixture)[0].querySelector('path')!;

      diagrama.resaltar('a');
      await fixture.whenStable();
      expect(path.hasAttribute('marker-end')).toBe(true);
      expect(path.hasAttribute('marker-start')).toBe(false);

      diagrama.resaltar('b');
      await fixture.whenStable();
      expect(path.hasAttribute('marker-end')).toBe(false);
      expect(path.hasAttribute('marker-start')).toBe(true);
    });

    it('dos diagramas en la misma página no comparten el id del marcador', async () => {
      await TestBed.configureTestingModule({ imports: [Anfitrion] }).compileComponents();
      const uno = TestBed.createComponent(Anfitrion);
      const dos = TestBed.createComponent(Anfitrion);
      await uno.whenStable();
      await dos.whenStable();
      expect(marcador(uno)).not.toBe(marcador(dos));
      const urlUno = aristas(uno)[0].querySelector('path')!.getAttribute('marker-end');
      const urlDos = aristas(dos)[0].querySelector('path')!.getAttribute('marker-end');
      expect(urlUno).not.toBe(urlDos);
    });
  });

  describe('etiquetas y multiplicidades', () => {
    it('pinta como texto la etiqueta de una arista (sin plantilla #etiqueta)', async () => {
      const fixture = await montar((a) => a.aristas.set([{ from: 'a', to: 'b', label: 'tiene' }]));
      const etiquetas = raiz(fixture).querySelectorAll('.c-diagrama__etiqueta:not(.c-diagrama__etiqueta--medida)');
      expect(etiquetas).toHaveLength(1);
      expect(etiquetas[0].textContent!.trim()).toBe('tiene');
    });

    it('una arista both con labelBack pinta las dos etiquetas separadas', async () => {
      const fixture = await montar((a) =>
        a.aristas.set([{ from: 'a', to: 'b', both: true, label: 'ida', labelBack: 'vuelta' }]),
      );
      const e = raiz(fixture).querySelector('.c-diagrama__etiqueta')!;
      expect(e.querySelector('.c-diagrama__etiqueta-fwd')!.textContent!.trim()).toBe('ida');
      expect(e.querySelector('.c-diagrama__etiqueta-back')!.textContent!.trim()).toBe('vuelta');
      expect(e.classList).toContain('c-diagrama__etiqueta--both');
    });

    it('una arista sin label no pinta etiqueta', async () => {
      const fixture = await montar();
      expect(raiz(fixture).querySelectorAll('.c-diagrama__etiqueta')).toHaveLength(0);
    });

    it('usa la plantilla #etiqueta si se proyecta', async () => {
      await TestBed.configureTestingModule({ imports: [AnfitrionEtiqueta] }).compileComponents();
      const fixture = TestBed.createComponent(AnfitrionEtiqueta);
      await fixture.whenStable();
      const propia = raiz(fixture).querySelector('.c-diagrama__etiqueta .propia')!;
      expect(propia.textContent).toBe('«tiene»');
    });

    it('pinta las multiplicidades de los extremos', async () => {
      const fixture = await montar((a) => a.aristas.set([{ from: 'a', to: 'b', ends: { from: '1', to: '0..*' } }]));
      const textos = Array.from(raiz(fixture).querySelectorAll('.c-diagrama__multiplicidad')).map((m) =>
        m.textContent!.trim(),
      );
      expect(textos).toEqual(['1', '0..*']);
    });

    it('si solo hay una multiplicidad solo pinta esa', async () => {
      const fixture = await montar((a) => a.aristas.set([{ from: 'a', to: 'b', ends: { to: '1' } }]));
      expect(raiz(fixture).querySelectorAll('.c-diagrama__multiplicidad')).toHaveLength(1);
    });

    it('añade la clase de la arista (cls) a la ruta', async () => {
      const fixture = await montar((a) => a.aristas.set([{ from: 'a', to: 'b', cls: 'mi-tipo' }]));
      expect(aristas(fixture)[0].classList).toContain('mi-tipo');
    });
  });

  describe('arrastre', () => {
    const puntero = (tipo: string, x: number, y: number, button = 0) =>
      new MouseEvent(tipo, { clientX: x, clientY: y, button, bubbles: true, cancelable: true });

    /** Pulsa sobre la caja, mueve y suelta (sobre la ventana, como hace el componente). */
    function arrastrar(el: HTMLElement, desde: [number, number], hasta: [number, number], soltar = true) {
      el.dispatchEvent(puntero('pointerdown', desde[0], desde[1]));
      window.dispatchEvent(puntero('pointermove', hasta[0], hasta[1]));
      if (soltar) window.dispatchEvent(puntero('pointerup', hasta[0], hasta[1]));
    }

    it('arrastrar una caja emite posicionesCambiadas con x e y redondeados, de todas las cajas', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.draggable.set(true));
      arrastrar(caja(fixture, 'a'), [10, 10], [60.4, 30.6]);
      await fixture.whenStable();
      expect(fixture.componentInstance.cambios).toEqual([{ a: { x: 80, y: 51 }, b: { x: 220, y: 30 } }]);
      expect(caja(fixture, 'a').style.left).toBe('80.4px');
      expect(caja(fixture, 'a').style.top).toBe('50.6px');
      expect(fixture.componentInstance.diagrama().personalizado()).toBe(true);
    });

    it('mientras se arrastra pone las clases --arrastrando y al soltar las quita', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.draggable.set(true));
      expect(contenedor(fixture).classList).toContain('c-diagrama--arrastrable');
      arrastrar(caja(fixture, 'a'), [10, 10], [60, 60], false);
      await fixture.whenStable();
      expect(contenedor(fixture).classList).toContain('c-diagrama--arrastrando');
      expect(caja(fixture, 'a').classList).toContain('c-diagrama__caja--arrastrando');
      expect(caja(fixture, 'b').classList).not.toContain('c-diagrama__caja--arrastrando');

      window.dispatchEvent(puntero('pointerup', 60, 60));
      await fixture.whenStable();
      expect(contenedor(fixture).classList).not.toContain('c-diagrama--arrastrando');
      expect(caja(fixture, 'a').classList).not.toContain('c-diagrama__caja--arrastrando');
    });

    it('no emite nada hasta superar el umbral de 4 px, y el click posterior sí pulsa la caja', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.draggable.set(true));
      arrastrar(caja(fixture, 'a'), [10, 10], [12, 12]);
      expect(fixture.componentInstance.cambios).toEqual([]);
      caja(fixture, 'a').querySelector<HTMLElement>('.contenido')!.click();
      expect(fixture.componentInstance.pulsados).toEqual(['a']);
    });

    it('el click que sigue a un arrastre no emite nodoPulsado (click sobre el contenido de la caja)', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.draggable.set(true));
      arrastrar(caja(fixture, 'a'), [10, 10], [60, 60]);
      caja(fixture, 'a').querySelector<HTMLElement>('.contenido')!.click();
      expect(fixture.componentInstance.pulsados).toEqual([]);
    });

    it('el click que sigue a un arrastre no emite nodoPulsado (click sobre la propia caja, p. ej. su relleno)', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.draggable.set(true));
      arrastrar(caja(fixture, 'a'), [10, 10], [60, 60]);
      caja(fixture, 'a').click();
      expect(fixture.componentInstance.pulsados).toEqual([]);
    });

    it('pasado el click tragado, los clicks siguientes vuelven a pulsar la caja', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.draggable.set(true));
      arrastrar(caja(fixture, 'a'), [10, 10], [60, 60]);
      await new Promise((r) => setTimeout(r, 5));
      caja(fixture, 'a').click();
      expect(fixture.componentInstance.pulsados).toEqual(['a']);
    });

    it('sin draggable no hay arrastre', async () => {
      simularMedidas();
      const fixture = await montar();
      expect(contenedor(fixture).classList).not.toContain('c-diagrama--arrastrable');
      arrastrar(caja(fixture, 'a'), [10, 10], [200, 200]);
      await fixture.whenStable();
      expect(fixture.componentInstance.cambios).toEqual([]);
      expect(caja(fixture, 'a').style.left).toBe('30px');
    });

    it('solo arrastra con el botón principal', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.draggable.set(true));
      caja(fixture, 'a').dispatchEvent(puntero('pointerdown', 10, 10, 2));
      window.dispatchEvent(puntero('pointermove', 100, 100));
      window.dispatchEvent(puntero('pointerup', 100, 100));
      expect(fixture.componentInstance.cambios).toEqual([]);
    });

    it('pointercancel también termina el arrastre', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.draggable.set(true));
      arrastrar(caja(fixture, 'a'), [10, 10], [60, 60], false);
      window.dispatchEvent(puntero('pointercancel', 60, 60));
      expect(fixture.componentInstance.cambios).toHaveLength(1);
      // ya no escucha más movimientos
      window.dispatchEvent(puntero('pointermove', 300, 300));
      await fixture.whenStable();
      expect(fixture.componentInstance.cambios).toHaveLength(1);
    });

    it('llevar la caja fuera por la izquierda aparta las demás: nada queda en negativo', async () => {
      simularMedidas();
      const fixture = await montar((a) => a.draggable.set(true));
      arrastrar(caja(fixture, 'a'), [100, 100], [0, 100]);
      // a: 30 - 100 = -70 → a 0 y las demás se desplazan 70
      expect(fixture.componentInstance.cambios).toEqual([{ a: { x: 0, y: 30 }, b: { x: 290, y: 30 } }]);
    });

    it('al destruirse en pleno arrastre quita los listeners de la ventana', async () => {
      simularMedidas();
      const quitar = vi.spyOn(window, 'removeEventListener');
      const fixture = await montar((a) => a.draggable.set(true));
      arrastrar(caja(fixture, 'a'), [10, 10], [60, 60], false);
      fixture.destroy();
      const quitados = quitar.mock.calls.map((c) => c[0]);
      expect(quitados).toEqual(expect.arrayContaining(['pointermove', 'pointerup', 'pointercancel']));
    });
  });

  describe('anclaje del escenario', () => {
    const puntero = (tipo: string, x = 10, y = 10, button = 0) =>
      new MouseEvent(tipo, { clientX: x, clientY: y, button, bubbles: true, cancelable: true });
    const escenario = (f: ComponentFixture<unknown>) => raiz(f).querySelector<HTMLElement>('.c-diagrama__stage')!;
    const margen = (f: ComponentFixture<unknown>) => escenario(f).style.marginLeft;
    const personalizadas = { a: { x: 500, y: 300 } };

    /** El escenario queda 100 px a la derecha del contenedor (como lo centra el CSS); el resto mide 0. */
    function simularDesfase(escenarioLeft = 100): void {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const left = this.classList.contains('c-diagrama__stage') ? escenarioLeft : 0;
        return { left, right: left, top: 0, bottom: 0, width: 0, height: 0, x: left, y: 0, toJSON: () => ({}) };
      });
    }

    /** Pulsa (sin mover) y suelta, para no dejar listeners en la ventana. */
    async function pulsar(f: ComponentFixture<unknown>, id: string) {
      caja(f, id).dispatchEvent(puntero('pointerdown'));
      window.dispatchEvent(puntero('pointerup'));
      await f.whenStable();
    }

    it('sin posiciones personalizadas no hay margin-left, ni siquiera tras pulsar una caja', async () => {
      simularMedidas();
      simularDesfase();
      const fixture = await montar((a) => a.draggable.set(true));
      expect(margen(fixture)).toBe('');
      await pulsar(fixture, 'a');
      expect(margen(fixture)).toBe('');
    });

    it('con posiciones personalizadas pero sin pulsar ninguna caja todavía sigue centrado', async () => {
      simularMedidas();
      simularDesfase();
      const fixture = await montar((a) => {
        a.draggable.set(true);
        a.guardadas.set(personalizadas);
      });
      expect(fixture.componentInstance.diagrama().personalizado()).toBe(true);
      expect(margen(fixture)).toBe('');
    });

    it('con posiciones personalizadas, al pulsar una caja fija el margen al desfase medido', async () => {
      simularMedidas();
      simularDesfase(100);
      const fixture = await montar((a) => {
        a.draggable.set(true);
        a.guardadas.set(personalizadas);
      });
      await pulsar(fixture, 'b');
      expect(margen(fixture)).toBe('100px');
    });

    it('el desfase negativo (escenario a la izquierda del contenedor) se queda en 0', async () => {
      simularMedidas();
      simularDesfase(-40);
      const fixture = await montar((a) => {
        a.draggable.set(true);
        a.guardadas.set(personalizadas);
      });
      await pulsar(fixture, 'a');
      expect(margen(fixture)).toBe('0px');
    });

    it('el margen se divide por el zoom (el margen va en px del lienzo, que escala el zoom)', async () => {
      simularMedidas();
      // ancho 350 > 200 - 24 → zoom mínimo 0,6
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(200);
      simularDesfase(120);
      const fixture = await montar((a) => {
        a.draggable.set(true);
        a.guardadas.set(personalizadas);
      });
      expect(escenario(fixture).style.getPropertyValue('zoom')).toBe('0.6');
      await pulsar(fixture, 'a');
      expect(parseFloat(margen(fixture))).toBeCloseTo(120 / 0.6, 3);
    });

    it('arrastrar una caja de verdad también fija el margen (y lo conserva al soltar)', async () => {
      simularMedidas();
      simularDesfase(100);
      const fixture = await montar((a) => a.draggable.set(true));
      caja(fixture, 'a').dispatchEvent(puntero('pointerdown', 10, 10));
      window.dispatchEvent(puntero('pointermove', 60, 60));
      window.dispatchEvent(puntero('pointerup', 60, 60));
      await fixture.whenStable();
      expect(fixture.componentInstance.diagrama().personalizado()).toBe(true);
      expect(margen(fixture)).toBe('100px');
    });

    it('al cambiar a otro conjunto de ids con posiciones guardadas vuelve a centrarse', async () => {
      simularMedidas();
      simularDesfase();
      const fixture = await montar((a) => {
        a.draggable.set(true);
        a.guardadas.set(personalizadas);
      });
      await pulsar(fixture, 'a');
      expect(margen(fixture)).toBe('100px');

      fixture.componentInstance.nodos.set([{ id: 'c' }, { id: 'd' }]);
      fixture.componentInstance.aristas.set([{ from: 'c', to: 'd' }]);
      fixture.componentInstance.guardadas.set({ c: { x: 400, y: 200 } });
      await fixture.whenStable();
      expect(fixture.componentInstance.diagrama().personalizado()).toBe(true);
      expect(margen(fixture)).toBe('');
    });

    it('unas posiciones guardadas que llegan de fuera (p. ej. «Centrar») sueltan el margen', async () => {
      simularMedidas();
      simularDesfase();
      const fixture = await montar((a) => {
        a.draggable.set(true);
        a.guardadas.set(personalizadas);
      });
      await pulsar(fixture, 'a');
      fixture.componentInstance.guardadas.set({ a: { x: 600, y: 350 }, b: { x: 700, y: 50 } });
      await fixture.whenStable();
      expect(fixture.componentInstance.diagrama().personalizado()).toBe(true);
      expect(margen(fixture)).toBe('');
    });

    it('las posiciones que vuelven tras guardar lo que se acaba de soltar no reinician el margen', async () => {
      simularMedidas();
      simularDesfase(100);
      const fixture = await montar((a) => a.draggable.set(true));
      let emitidas: Record<string, { x: number; y: number }> | null = null;
      fixture.componentInstance.diagrama().posicionesCambiadas.subscribe((p) => (emitidas = p));
      caja(fixture, 'a').dispatchEvent(puntero('pointerdown', 10, 10));
      window.dispatchEvent(puntero('pointermove', 60, 60));
      window.dispatchEvent(puntero('pointerup', 60, 60));
      await fixture.whenStable();
      expect(emitidas).not.toBeNull();
      fixture.componentInstance.guardadas.set(structuredClone(emitidas));
      await fixture.whenStable();
      expect(margen(fixture)).toBe('100px');
    });

    it('tras el eco, unas posiciones de fuera con los mismos valores (p. ej. «Centrar» sin nada que mover) sueltan el margen', async () => {
      simularMedidas();
      simularDesfase(100);
      const fixture = await montar((a) => a.draggable.set(true));
      let emitidas: Record<string, { x: number; y: number }> | null = null;
      fixture.componentInstance.diagrama().posicionesCambiadas.subscribe((p) => (emitidas = p));
      caja(fixture, 'a').dispatchEvent(puntero('pointerdown', 10, 10));
      window.dispatchEvent(puntero('pointermove', 60, 60));
      window.dispatchEvent(puntero('pointerup', 60, 60));
      await fixture.whenStable();
      fixture.componentInstance.guardadas.set(structuredClone(emitidas));
      await fixture.whenStable();
      expect(margen(fixture)).toBe('100px');
      fixture.componentInstance.guardadas.set(structuredClone(emitidas));
      await fixture.whenStable();
      expect(margen(fixture)).toBe('');
    });

    it('un array de nodos nuevo con los mismos ids no reinicia el margen', async () => {
      simularMedidas();
      simularDesfase();
      const fixture = await montar((a) => {
        a.draggable.set(true);
        a.guardadas.set(personalizadas);
      });
      await pulsar(fixture, 'a');
      fixture.componentInstance.nodos.set([{ id: 'a' }, { id: 'b' }]);
      await fixture.whenStable();
      expect(margen(fixture)).toBe('100px');
    });

    it('tras cambiar de diagrama, otro pulsar vuelve a fijar el margen', async () => {
      simularMedidas();
      simularDesfase(100);
      const fixture = await montar((a) => {
        a.draggable.set(true);
        a.guardadas.set(personalizadas);
      });
      await pulsar(fixture, 'a');
      fixture.componentInstance.nodos.set([{ id: 'c' }, { id: 'd' }]);
      fixture.componentInstance.aristas.set([{ from: 'c', to: 'd' }]);
      fixture.componentInstance.guardadas.set({ c: { x: 400, y: 200 } });
      await fixture.whenStable();
      expect(margen(fixture)).toBe('');

      vi.restoreAllMocks();
      simularMedidas();
      simularDesfase(75);
      await pulsar(fixture, 'd');
      expect(margen(fixture)).toBe('75px');
    });

    it('la «Colocación automática» (sin posiciones) devuelve el centrado', async () => {
      simularMedidas();
      simularDesfase();
      const fixture = await montar((a) => {
        a.draggable.set(true);
        a.guardadas.set(personalizadas);
      });
      await pulsar(fixture, 'a');
      expect(margen(fixture)).toBe('100px');

      fixture.componentInstance.guardadas.set({});
      await fixture.whenStable();
      expect(fixture.componentInstance.diagrama().personalizado()).toBe(false);
      expect(margen(fixture)).toBe('');
    });

    it('tras arrastrar y restablecer la colocación automática, vuelve al centrado y al arrastrar otra vez se ancla de nuevo', async () => {
      simularMedidas();
      simularDesfase(100);
      const fixture = await montar((a) => a.draggable.set(true));
      caja(fixture, 'a').dispatchEvent(puntero('pointerdown', 10, 10));
      window.dispatchEvent(puntero('pointermove', 60, 60));
      window.dispatchEvent(puntero('pointerup', 60, 60));
      await fixture.whenStable();
      expect(margen(fixture)).toBe('100px');

      fixture.componentInstance.guardadas.set({});
      await fixture.whenStable();
      expect(margen(fixture)).toBe('');

      vi.restoreAllMocks();
      simularMedidas();
      simularDesfase(60);
      caja(fixture, 'a').dispatchEvent(puntero('pointerdown', 10, 10));
      window.dispatchEvent(puntero('pointermove', 60, 60));
      window.dispatchEvent(puntero('pointerup', 60, 60));
      await fixture.whenStable();
      expect(margen(fixture)).toBe('60px');
    });
  });
});
