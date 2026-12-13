import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { Componente, Pantalla } from '../../../../core/spec/modelo';
import { TarjetaPantalla } from './tarjeta-pantalla';

const comp = (tipo: string, textos: string[] = []): Componente => ({ tipo, textos, alto: 0 });

function pantalla(extra: Partial<Pantalla> = {}): Pantalla {
  const comunes = [[[comp('pestanas', ['Datos', 'Historial'])]]];
  return {
    id: 'P-03',
    tipo: 'P',
    nombre: 'Detalle de cuenta',
    dialogo: null,
    sistema: null,
    datos: [],
    filas: [...comunes, [[comp('texto', ['Datos'])]]],
    filasComunes: comunes,
    pestanas: [
      { nombre: 'Datos', filas: [[[comp('texto', ['Datos'])]]] },
      { nombre: 'Historial', filas: [[[comp('tabla', ['Fecha'])]]] },
    ],
    ui: [],
    acciones: [],
    affs: [],
    conBoceto: true,
    raw: null,
    ...extra,
  };
}

describe('TarjetaPantalla', () => {
  const progreso = vi.fn((claves: string | string[]) => ({ hechos: 1, total: 4, claves }));
  const revisionFalsa = { progreso: (c: string | string[]) => progreso(c) };
  let navigateByUrl: ReturnType<typeof vi.spyOn>;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    progreso.mockClear();
    await TestBed.configureTestingModule({
      imports: [TarjetaPantalla],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
    const router = TestBed.inject(Router);
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  async function crear(p: Pantalla, entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(TarjetaPantalla);
    fixture.componentRef.setInput('pantalla', p);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const texto = (el: Element | null) => el!.textContent!.replace(/\s+/g, ' ').trim();
  const ask = (f: { nativeElement: unknown }) => raiz(f).querySelector('[data-ask]')!.getAttribute('data-ask');

  it('se crea', async () => {
    const fixture = await crear(pantalla());
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta el id en un chip y el nombre', async () => {
    const el = raiz(await crear(pantalla()));
    expect(texto(el.querySelector('mlt-chip'))).toBe('P-03');
    expect(texto(el.querySelector('.c-tarjeta-pantalla__nombre'))).toBe('Detalle de cuenta');
  });

  describe('ask', () => {
    it('sin pestaña: «pantalla P-03 · nombre»', async () => {
      expect(ask(await crear(pantalla()))).toBe('pantalla P-03 · Detalle de cuenta');
    });

    it('con pestaña: añade « › pestaña X»', async () => {
      expect(ask(await crear(pantalla(), { pestana: 'Historial' }))).toBe('pantalla P-03 · Detalle de cuenta › pestaña Historial');
    });
  });

  describe('boceto', () => {
    it('con filas pinta el wireframe mini', async () => {
      const el = raiz(await crear(pantalla()));
      const wf = el.querySelector('mlt-wireframe')!;
      expect(wf).not.toBeNull();
      expect(wf.querySelector('.c-wireframe--mini')).not.toBeNull();
    });

    it('sin filas solo hay cabecera, sin wireframe', async () => {
      const el = raiz(await crear(pantalla({ filas: [], filasComunes: [], pestanas: [], conBoceto: false })));
      expect(el.querySelector('mlt-wireframe')).toBeNull();
      expect(el.querySelector('.c-tarjeta-pantalla__cabecera')).not.toBeNull();
    });

    it('sin pestaña enseña el boceto de la pantalla', async () => {
      const el = raiz(await crear(pantalla()));
      expect(el.querySelector('mlt-wireframe .c-wireframe__texto')).not.toBeNull();
      expect(el.querySelector('mlt-wireframe .c-wireframe__tabla')).toBeNull();
    });

    it('con pestaña enseña el boceto de esa pestaña', async () => {
      const el = raiz(await crear(pantalla(), { pestana: 'Historial' }));
      expect(el.querySelector('mlt-wireframe .c-wireframe__tabla')).not.toBeNull();
      // Lo común lleva la pestaña marcada.
      const activa = el.querySelectorAll('.c-wireframe__pestana--activa');
      expect(activa.length).toBe(1);
      expect(texto(activa[0])).toBe('Historial');
    });

    it('con una pestaña que no existe usa el boceto de la pantalla', async () => {
      const el = raiz(await crear(pantalla(), { pestana: 'Inventada' }));
      expect(el.querySelector('mlt-wireframe .c-wireframe__texto')).not.toBeNull();
    });
  });

  describe('nombre con pestaña', () => {
    it('sin pestaña no lleva «›»', async () => {
      expect(texto(raiz(await crear(pantalla())).querySelector('.c-tarjeta-pantalla__nombre'))).toBe('Detalle de cuenta');
    });

    it('con pestaña lleva « › pestaña»', async () => {
      const el = raiz(await crear(pantalla(), { pestana: 'Historial' }));
      expect(texto(el.querySelector('.c-tarjeta-pantalla__nombre'))).toBe('Detalle de cuenta › Historial');
    });
  });

  describe('progreso', () => {
    it('por defecto no lo enseña', async () => {
      expect(raiz(await crear(pantalla())).querySelector('mlt-revision-progreso')).toBeNull();
    });

    it('con progreso enseña mlt-revision-progreso con el id de la pantalla', async () => {
      const el = raiz(await crear(pantalla(), { progreso: true }));
      expect(el.querySelector('mlt-revision-progreso')).not.toBeNull();
      expect(progreso).toHaveBeenCalledWith(['P-03']);
      expect(texto(el.querySelector('mlt-revision-progreso'))).toBe('1/4');
    });
  });

  describe('enlace', () => {
    it('sin enlace la tarjeta no es pulsable y el clic no navega', async () => {
      const fixture = await crear(pantalla());
      const tarjeta = raiz(fixture).querySelector('mlt-tarjeta') as HTMLElement;
      expect(tarjeta.getAttribute('role')).toBeNull();
      tarjeta.click();
      expect(navigateByUrl).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('con enlace la tarjeta es pulsable (role button)', async () => {
      const el = raiz(await crear(pantalla(), { enlace: '/pantallas/P-03' }));
      const tarjeta = el.querySelector('mlt-tarjeta')!;
      expect(tarjeta.getAttribute('role')).toBe('button');
      expect(tarjeta.getAttribute('tabindex')).toBe('0');
    });

    it('con enlace string navega con navigateByUrl', async () => {
      const fixture = await crear(pantalla(), { enlace: '/pantallas/P-03' });
      (raiz(fixture).querySelector('mlt-tarjeta') as HTMLElement).click();
      expect(navigateByUrl).toHaveBeenCalledWith('/pantallas/P-03');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('con enlace array navega con navigate', async () => {
      const fixture = await crear(pantalla(), { enlace: ['/pantallas', 'P-03'] });
      (raiz(fixture).querySelector('mlt-tarjeta') as HTMLElement).click();
      expect(navigate).toHaveBeenCalledWith(['/pantallas', 'P-03']);
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    it('un clic en el nombre (dentro de la tarjeta) también navega', async () => {
      const fixture = await crear(pantalla(), { enlace: '/pantallas/P-03' });
      (raiz(fixture).querySelector('.c-tarjeta-pantalla__nombre') as HTMLElement).click();
      expect(navigateByUrl).toHaveBeenCalledTimes(1);
    });

    it('ignora los clics sobre un a', async () => {
      const fixture = await crear(pantalla(), { enlace: '/pantallas/P-03' });
      const a = document.createElement('a');
      raiz(fixture).querySelector('.c-tarjeta-pantalla__cabecera')!.appendChild(a);
      a.click();
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    it('ignora los clics sobre algo dentro de un a', async () => {
      const fixture = await crear(pantalla(), { enlace: '/pantallas/P-03' });
      const a = document.createElement('a');
      const span = document.createElement('span');
      a.appendChild(span);
      raiz(fixture).querySelector('.c-tarjeta-pantalla__cabecera')!.appendChild(a);
      span.click();
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    it('ignora los clics sobre un mlt-ref', async () => {
      const fixture = await crear(pantalla(), { enlace: '/pantallas/P-03' });
      const ref = document.createElement('mlt-ref');
      const dentro = document.createElement('button');
      ref.appendChild(dentro);
      raiz(fixture).querySelector('.c-tarjeta-pantalla__cabecera')!.appendChild(ref);
      dentro.click();
      ref.click();
      expect(navigateByUrl).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
