import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { CasoUso, Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { CasoArbol } from './caso-arbol';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'id', tipo: 'entero' }],
        operaciones: [{ nombre: 'Transferir', valida: [{ id: 'VAL-01', texto: 'Hay saldo' }] }],
      },
    ],
  },
  casosUso: [
    {
      // Bifurca: el paso 2 lleva a P-02 y su alternativa lleva a P-03.
      id: 'CU-01',
      nombre: 'Transferir con bifurcación',
      actor: 'Cliente',
      actores: ['Cliente'],
      pantallas: ['P-01', 'P-02', 'P-03'],
      pasos: [
        { n: '1', texto: 'El cliente entra en Cuentas', pantalla: 'P-01', ocurreEn: 'P-01' },
        {
          n: '2',
          texto: 'Pulsa Transferir',
          pantalla: 'P-02',
          ocurreEn: 'P-01',
          esAccion: true,
          operacion: { entidad: 'Cuenta', operacion: 'Transferir' },
          reglas: ['VAL-01'],
        },
        { n: '3', texto: 'Ve la confirmación', ocurreEn: 'P-02' },
      ],
      alternativas: [{ n: '2', texto: 'No hay saldo -> P-03', pantalla: 'P-03' }],
    },
    {
      // No bifurca: la alternativa vuelve a la misma pantalla; la operación del paso no existe.
      id: 'CU-02',
      nombre: 'Transferir sin bifurcación',
      actor: 'Cliente',
      actores: ['Cliente'],
      pantallas: ['P-01', 'P-02'],
      pasos: [
        { n: '1', texto: 'El cliente entra en Cuentas', pantalla: 'P-01', ocurreEn: 'P-01' },
        { n: '2', texto: 'Pulsa Transferir', pantalla: 'P-02', ocurreEn: 'P-01', esAccion: true, operacion: { entidad: 'Cuenta', operacion: 'Fantasma' } },
        { n: '3', texto: 'Ve la confirmación', ocurreEn: 'P-02' },
      ],
      alternativas: [{ n: '2', texto: 'IBAN incorrecto -> P-01', pantalla: 'P-01' }],
    },
    {
      // Cambio de pestaña dentro de la misma pantalla.
      id: 'CU-03',
      nombre: 'Mirar retenciones',
      actor: 'Cliente',
      actores: ['Cliente'],
      pantallas: ['P-02'],
      pasos: [
        { n: '1', texto: 'El cliente entra en el detalle', pantalla: 'P-02', ocurreEn: 'P-02' },
        { n: '2', texto: 'Pulsa la pestaña Retenciones', pantalla: 'P-02', ocurreEn: 'P-02', esAccion: true },
      ],
    },
  ],
  pantallas: {
    lista: [
      {
        id: 'P-01',
        nombre: 'Mis cuentas',
        filas: [[[{ tipo: 'titulo', textos: ['Mis cuentas'] }, { tipo: 'boton', textos: ['Transferir'], destino: 'P-02' }]]],
      },
      {
        id: 'P-02',
        nombre: 'Detalle',
        filas: [[[{ tipo: 'pestanas', textos: ['Movimientos', 'Retenciones'] }]]],
        pestanas: [
          { nombre: 'Movimientos', filas: [[[{ tipo: 'tabla', textos: ['Fecha'], alto: 3 }]]] },
          { nombre: 'Retenciones', filas: [[[{ tipo: 'tabla', textos: ['Importe'], alto: 3 }]]] },
        ],
      },
      { id: 'P-03', nombre: 'Sin saldo', filas: [[[{ tipo: 'titulo', textos: ['Sin saldo'] }]]] },
    ],
  },
};

type Rect = { left: number; right: number; top: number; bottom: number };

const rect = ({ left, right, top, bottom }: Rect): DOMRect =>
  ({ left, right, top, bottom, x: left, y: top, width: right - left, height: bottom - top, toJSON: () => ({}) }) as DOMRect;

/** Deja pasar el fotograma que el árbol espera antes de volver a medir. */
const esperarFotograma = () => new Promise<void>((resolver) => requestAnimationFrame(() => setTimeout(resolver)));

describe('CasoArbol', () => {
  const m = new Especificacion(json);
  const caso = (id: string): CasoUso => m.caso(id)!;
  let observadores: { observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; alCambiar: () => void }[];

  beforeEach(async () => {
    observadores = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
        constructor(private readonly alCambiar: () => void) {
          observadores.push(this as never);
        }
      },
    );
    await TestBed.configureTestingModule({
      imports: [CasoArbol],
      providers: [provideRouter([]), { provide: SpecService, useValue: { m, modelo: signal(m) } }],
    }).compileComponents();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Da medidas al DOM: el nodo mide 400x300, las notas están a la derecha del todo y todo lo demás está en el centro. */
  function simularLayout(ancho = 400) {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(ancho);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.hasAttribute('data-nodo')) return rect({ left: 0, right: 400, top: 0, bottom: 300 });
      if (this.hasAttribute('data-nota')) return rect({ left: 300, right: 400, top: 20, bottom: 60 });
      return rect({ left: 150, right: 250, top: 100, bottom: 200 });
    });
  }

  async function crear(id: string) {
    const fixture = TestBed.createComponent(CasoArbol);
    fixture.componentRef.setInput('caso', caso(id));
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const nodos = (f: { nativeElement: unknown }) => [...raiz(f).querySelectorAll<HTMLElement>('[data-nodo]')];
  const nota = (f: { nativeElement: unknown }, id: string) => raiz(f).querySelector<HTMLElement>(`[data-nota="${id}"]`)!;
  const flechas = (f: { nativeElement: unknown }) => [...raiz(f).querySelectorAll('path.c-caso-arbol__flecha')];

  it('se crea', async () => {
    const fixture = await crear('CU-01');
    expect(fixture.componentInstance).toBeTruthy();
  });

  describe('nodos', () => {
    it('pinta un nodo por pantalla del recorrido, con su tarjeta, numerados', async () => {
      const fixture = await crear('CU-01');
      expect(nodos(fixture).map((n) => n.dataset['nodo'])).toEqual(['0', '1', '2']);
      const nombres = nodos(fixture).map((n) => n.querySelector('mlt-tarjeta-pantalla .c-tarjeta-pantalla__nombre')!.textContent!.trim());
      expect(nombres).toEqual(['Mis cuentas', 'Sin saldo', 'Detalle']);
    });

    it('la tarjeta de cada nodo es un enlace a la pantalla', async () => {
      const fixture = await crear('CU-01');
      expect(nodos(fixture)[0].querySelector('mat-card')!.classList).toContain('c-tarjeta--pulsable');
    });

    it('un cambio de pestaña dentro de la pantalla es otro nodo que nombra la pestaña', async () => {
      const fixture = await crear('CU-03');
      expect(nodos(fixture).length).toBe(2);
      expect(nodos(fixture)[0].textContent).toContain('Detalle');
      expect(nodos(fixture)[0].textContent).not.toContain('›');
      expect(nodos(fixture)[1].querySelector('.c-tarjeta-pantalla__nombre')!.textContent).toContain('Detalle › Retenciones');
    });

    it('una rama por cada paso que cambia de pantalla, con su flecha ↓', async () => {
      const fixture = await crear('CU-01');
      const ramas = raiz(fixture).querySelectorAll('.c-caso-arbol__rama');
      expect(ramas.length).toBe(2);
      expect([...ramas].every((r) => r.querySelector('.c-caso-arbol__rama-punta')!.textContent === '↓')).toBe(true);
    });

    it('al cambiar de caso se vuelve a pintar el árbol', async () => {
      const fixture = await crear('CU-01');
      fixture.componentRef.setInput('caso', caso('CU-03'));
      await fixture.whenStable();
      expect(nodos(fixture).length).toBe(2);
    });
  });

  describe('notas', () => {
    it('pinta una nota por paso, con su data-nota y data-ask', async () => {
      const fixture = await crear('CU-01');
      const notas = [...raiz(fixture).querySelectorAll<HTMLElement>('[data-nota]')];
      expect(notas.map((n) => n.dataset['nota']).sort()).toEqual(['0.0', '0.1', '0.2', '2.0']);
      expect(notas.map((n) => n.getAttribute('data-ask')).sort()).toEqual(['alternativa 2', 'paso 1', 'paso 2a', 'paso 3']);
    });

    it('se ordenan por paso: la 2 (alternativa) va antes que la 2a', async () => {
      const fixture = await crear('CU-01');
      expect(nota(fixture, '0.0').getAttribute('data-ask')).toBe('alternativa 2');
      expect(nota(fixture, '0.1').getAttribute('data-ask')).toBe('paso 1');
      expect(nota(fixture, '0.2').getAttribute('data-ask')).toBe('paso 2a');
    });

    it('si el nodo bifurca, las notas de alternativa van a la izquierda y el resto a la derecha', async () => {
      const fixture = await crear('CU-01');
      const izquierda = nodos(fixture)[0].querySelector('.c-caso-arbol__lado--izquierda')!;
      const derecha = nodos(fixture)[0].querySelector('.c-caso-arbol__lado--derecha')!;
      expect([...izquierda.querySelectorAll('[data-nota]')].map((n) => n.getAttribute('data-nota'))).toEqual(['0.0']);
      expect([...derecha.querySelectorAll('[data-nota]')].map((n) => n.getAttribute('data-nota'))).toEqual(['0.1', '0.2']);
    });

    it('si el nodo no bifurca, las alternativas también van a la derecha', async () => {
      const fixture = await crear('CU-02');
      expect(nodos(fixture)[0].querySelector('.c-caso-arbol__lado--izquierda [data-nota]')).toBeNull();
      expect(nodos(fixture)[0].querySelectorAll('.c-caso-arbol__lado--derecha [data-nota]').length).toBe(3);
    });

    it('la nota de alternativa lleva el chip «Alternativa» y su clase', async () => {
      const fixture = await crear('CU-01');
      expect(nota(fixture, '0.0').classList).toContain('c-caso-arbol__nota--alternativa');
      expect(nota(fixture, '0.0').querySelector('mlt-chip')!.textContent!.trim()).toBe('Alternativa');
      expect(nota(fixture, '0.2').classList).not.toContain('c-caso-arbol__nota--alternativa');
      expect(nota(fixture, '0.2').querySelector('mlt-chip .c-chip--aviso')).toBeNull();
    });

    it('un paso que no es una acción de la persona señala el marco entero', async () => {
      const fixture = await crear('CU-01');
      expect(nota(fixture, '0.1').classList).toContain('c-caso-arbol__nota--entera');
      expect(nota(fixture, '0.2').classList).not.toContain('c-caso-arbol__nota--entera');
    });

    it('la nota enseña el número del paso, su texto, las reglas y el enlace de la operación', async () => {
      const fixture = await crear('CU-01');
      const paso = nota(fixture, '0.2');
      expect(paso.querySelector('mlt-contador')!.textContent!.trim()).toBe('2a');
      expect(paso.textContent).toContain('Pulsa Transferir');
      expect(paso.querySelector('mlt-ref [data-ref]')!.getAttribute('data-ref')).toBe('VAL-01');
      expect(paso.querySelector('mlt-operacion .c-chip-resumido__texto')!.textContent!.trim()).toBe('Cuenta › Transferir');
    });

    it('sin reglas ni operación la nota no pinta referencias ni enlace', async () => {
      const fixture = await crear('CU-01');
      expect(nota(fixture, '0.1').querySelector('mlt-ref')).toBeNull();
      expect(nota(fixture, '0.1').querySelector('mlt-operacion')).toBeNull();
    });

    it('una operación que no existe en la spec no pinta el enlace', async () => {
      const fixture = await crear('CU-02');
      expect(raiz(fixture).querySelector('mlt-operacion')).toBeNull();
    });

    it('si bifurca, cada rama lleva el número del paso que la provoca', async () => {
      const fixture = await crear('CU-01');
      const ramas = [...raiz(fixture).querySelectorAll('.c-caso-arbol__rama')];
      expect(ramas.map((r) => r.querySelector('mlt-contador')!.textContent!.trim())).toEqual(['2', '2a']);
      expect(ramas[0].classList).toContain('c-caso-arbol__rama--alternativa');
      expect(ramas[1].classList).not.toContain('c-caso-arbol__rama--alternativa');
    });

    it('si no bifurca, las ramas no llevan número', async () => {
      const fixture = await crear('CU-02');
      expect(raiz(fixture).querySelectorAll('.c-caso-arbol__rama').length).toBe(1);
      expect(raiz(fixture).querySelector('.c-caso-arbol__rama mlt-contador')).toBeNull();
    });
  });

  describe('flechas', () => {
    it('sin ancho (árbol oculto o sin layout) no pinta ninguna flecha', async () => {
      const fixture = await crear('CU-01');
      expect(flechas(fixture).length).toBe(0);
      expect(raiz(fixture).querySelectorAll('circle.c-caso-arbol__origen').length).toBe(0);
    });

    it('con ancho pinta una flecha con su origen por cada nota que señala algo', async () => {
      simularLayout();
      const fixture = await crear('CU-01');
      expect(flechas(fixture).length).toBe(4);
      expect(raiz(fixture).querySelectorAll('circle.c-caso-arbol__origen').length).toBe(4);
      expect(flechas(fixture).every((f) => /^M[\d.]+,[\d.]+ L[\d.]+,[\d.]+$/.test(f.getAttribute('d')!))).toBe(true);
    });

    it('las flechas de la derecha salen del lado izquierdo de la nota y las de la izquierda, del derecho', async () => {
      simularLayout();
      const fixture = await crear('CU-01');
      const nodo0 = nodos(fixture)[0];
      const [alternativa, paso1] = [...nodo0.querySelectorAll<SVGPathElement>('path.c-caso-arbol__flecha')];
      // Nota de la izquierda (alternativa): sale de su borde derecho (400) y apunta al borde izquierdo del objetivo (150) menos 3.
      expect(alternativa.getAttribute('d')).toMatch(/^M400,\d+(\.\d+)? L147,/);
      // Nota de la derecha: sale de su borde izquierdo (300) y apunta al borde derecho del objetivo (250) más 3.
      expect(paso1.getAttribute('d')).toMatch(/^M300,\d+(\.\d+)? L253,/);
    });

    it('cada flecha lleva la punta de su nodo', async () => {
      simularLayout();
      const fixture = await crear('CU-01');
      const marcador = nodos(fixture)[0].querySelector('marker')!;
      const flecha = nodos(fixture)[0].querySelector('path.c-caso-arbol__flecha')!;
      expect(flecha.getAttribute('marker-end')).toBe(`url(#${marcador.id})`);
      expect(nodos(fixture)[1].querySelector('marker')!.id).not.toBe(marcador.id);
    });

    it('los nodos sin notas no tienen flechas', async () => {
      simularLayout();
      const fixture = await crear('CU-01');
      expect(nodos(fixture)[1].querySelectorAll('path.c-caso-arbol__flecha').length).toBe(0);
    });

    it('al cambiar el tamaño del árbol vuelve a medir y pinta las flechas', async () => {
      const fixture = await crear('CU-01');
      expect(flechas(fixture).length).toBe(0);
      simularLayout(500);
      observadores[0].alCambiar();
      await esperarFotograma();
      await fixture.whenStable();
      expect(flechas(fixture).length).toBe(4);
    });

    it('si el árbol se oculta (ancho 0) al cambiar el tamaño conserva lo que había', async () => {
      simularLayout();
      const fixture = await crear('CU-01');
      expect(flechas(fixture).length).toBe(4);
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(0);
      observadores[0].alCambiar();
      await esperarFotograma();
      await fixture.whenStable();
      expect(flechas(fixture).length).toBe(4);
    });
  });

  describe('observador de tamaño', () => {
    it('observa el contenedor del árbol', async () => {
      const fixture = await crear('CU-01');
      expect(observadores.length).toBe(1);
      expect(observadores[0].observe).toHaveBeenCalledWith(raiz(fixture).querySelector('.c-caso-arbol'));
    });

    it('se desconecta al destruir el componente', async () => {
      const fixture = await crear('CU-01');
      expect(observadores[0].disconnect).not.toHaveBeenCalled();
      fixture.destroy();
      expect(observadores[0].disconnect).toHaveBeenCalledTimes(1);
    });

    it('sin ResizeObserver en el entorno funciona igual', async () => {
      vi.stubGlobal('ResizeObserver', undefined);
      const fixture = await crear('CU-01');
      expect(nodos(fixture).length).toBe(3);
      expect(observadores.length).toBe(0);
    });
  });
});
