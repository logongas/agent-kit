import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Componente, Pantalla } from '../../../../core/spec/modelo';
import { Wireframe } from './wireframe';

const comp = (tipo: string, textos: string[] = []): Componente => ({ tipo, textos, alto: 0 });

function pantalla(extra: Partial<Pantalla> = {}): Pantalla {
  return {
    id: 'P-01',
    tipo: 'P',
    nombre: 'Cuentas',
    dialogo: null,
    sistema: null,
    datos: [],
    filas: [
      [[comp('titulo', ['Cuentas']), comp('boton', ['Nueva'])], [comp('campo', ['Buscar'])]],
      [[comp('tabla', ['Número', 'Saldo'])], [comp('pestanas', ['A', 'B']), comp('menu', ['X'])]],
    ],
    filasComunes: [],
    pestanas: [],
    ui: [],
    acciones: [],
    affs: [],
    conBoceto: true,
    raw: null,
    ...extra,
  };
}

describe('Wireframe', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Wireframe], providers: [provideRouter([])] }).compileComponents();
  });

  async function crear(p: Pantalla, mini = false) {
    const fixture = TestBed.createComponent(Wireframe);
    fixture.componentRef.setInput('pantalla', p);
    if (mini) fixture.componentRef.setInput('mini', true);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const texto = (el: Element | null) => el!.textContent!.replace(/\s+/g, ' ').trim();

  it('se crea', async () => {
    const fixture = await crear(pantalla());
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta una fila por fila y una columna por columna', async () => {
    const el = raiz(await crear(pantalla()));
    const filas = el.querySelectorAll('.c-wireframe__fila');
    expect(filas.length).toBe(2);
    expect(filas[0].querySelectorAll('.c-wireframe__columna').length).toBe(2);
    expect(filas[1].querySelectorAll('.c-wireframe__columna').length).toBe(2);
  });

  it('los data-wf tienen el formato fila.columna.índice', async () => {
    const el = raiz(await crear(pantalla()));
    const ids = Array.from(el.querySelectorAll('[data-wf]')).map((e) => e.getAttribute('data-wf'));
    expect(ids).toEqual(['0.0.0', '0.0.1', '0.1.0', '1.0.0', '1.1.0', '1.1.1']);
  });

  it('cada data-wf va en el componente de su tipo', async () => {
    const el = raiz(await crear(pantalla()));
    expect(el.querySelector('[data-wf="0.0.1"]')!.classList.contains('c-wireframe__componente--boton')).toBe(true);
    expect(el.querySelector('[data-wf="1.1.0"]')!.classList.contains('c-wireframe__componente--pestanas')).toBe(true);
    expect(el.querySelector('[data-wf="1.1.1"] [data-wf-item="0"]')).not.toBeNull();
  });

  it('el marco enseña los tres puntos, el id y el nombre', async () => {
    const el = raiz(await crear(pantalla()));
    expect(el.querySelectorAll('.c-wireframe__marco .c-wireframe__punto').length).toBe(3);
    expect(texto(el.querySelector('.c-wireframe__marco-titulo'))).toBe('P-01 · Cuentas');
  });

  it('con pestaña, el marco añade « › pestaña»', async () => {
    const el = raiz(await crear(pantalla({ pestana: 'Historial' })));
    expect(texto(el.querySelector('.c-wireframe__marco-titulo'))).toBe('P-01 · Cuentas › Historial');
  });

  it('sin pestaña el marco no lleva «›»', async () => {
    const el = raiz(await crear(pantalla()));
    expect(el.querySelector('.c-wireframe__marco-titulo')!.textContent).not.toContain('›');
  });

  it('por defecto no lleva modificadores', async () => {
    const raizWf = raiz(await crear(pantalla())).querySelector('.c-wireframe')!;
    for (const m of ['dialogo', 'sistema', 'mini']) {
      expect(raizWf.classList.contains(`c-wireframe--${m}`)).toBe(false);
    }
    expect(raizWf.querySelector('.c-wireframe__fondo')).toBeNull();
  });

  describe('mini', () => {
    it('pone el modificador mini y quita el marco, pero mantiene el cuerpo y los data-wf', async () => {
      const el = raiz(await crear(pantalla(), true));
      expect(el.querySelector('.c-wireframe')!.classList.contains('c-wireframe--mini')).toBe(true);
      expect(el.querySelector('.c-wireframe__marco')).toBeNull();
      expect(el.querySelectorAll('[data-wf]').length).toBe(6);
    });
  });

  describe('dialogo', () => {
    it('pone el modificador, el fondo y el título del diálogo con el cuerpo dentro', async () => {
      const el = raiz(await crear(pantalla({ dialogo: 'Confirmar borrado' })));
      expect(el.querySelector('.c-wireframe')!.classList.contains('c-wireframe--dialogo')).toBe(true);
      const dialogo = el.querySelector('.c-wireframe__fondo .c-wireframe__dialogo')!;
      expect(texto(dialogo.querySelector('.c-wireframe__dialogo-titulo'))).toBe('Confirmar borrado');
      expect(dialogo.querySelectorAll('[data-wf]').length).toBe(6);
    });

    it('el cuerpo no se pinta dos veces', async () => {
      const el = raiz(await crear(pantalla({ dialogo: 'Confirmar' })));
      expect(el.querySelectorAll('.c-wireframe__cuerpo').length).toBe(1);
    });

    it('sigue pintando el marco (si no es mini)', async () => {
      const el = raiz(await crear(pantalla({ dialogo: 'Confirmar' })));
      expect(el.querySelector('.c-wireframe__marco')).not.toBeNull();
    });
  });

  describe('sistema', () => {
    it('pone el modificador y el título de sistema en vez del marco', async () => {
      const el = raiz(await crear(pantalla({ sistema: 'Cola de transferencias', filas: [[[comp('cola', ['a'])]]] })));
      expect(el.querySelector('.c-wireframe')!.classList.contains('c-wireframe--sistema')).toBe(true);
      expect(texto(el.querySelector('.c-wireframe__sistema-titulo'))).toBe('⚙ Sistema · no es una pantalla');
      expect(el.querySelector('.c-wireframe__marco')).toBeNull();
      expect(el.querySelector('[data-wf="0.0.0"]')).not.toBeNull();
    });

    it('en mini también enseña el título de sistema', async () => {
      const el = raiz(await crear(pantalla({ sistema: 'Cola', filas: [[[comp('cola')]]] }), true));
      expect(el.querySelector('.c-wireframe__sistema-titulo')).not.toBeNull();
    });
  });

  it('sin filas no pinta filas', async () => {
    const el = raiz(await crear(pantalla({ filas: [] })));
    expect(el.querySelectorAll('.c-wireframe__fila').length).toBe(0);
    expect(el.querySelector('.c-wireframe__cuerpo')).not.toBeNull();
  });

  it('se actualiza al cambiar la pantalla', async () => {
    const fixture = await crear(pantalla());
    fixture.componentRef.setInput('pantalla', pantalla({ filas: [[[comp('texto', ['solo'])]]] }));
    await fixture.whenStable();
    expect(raiz(fixture).querySelectorAll('[data-wf]').length).toBe(1);
  });
});
