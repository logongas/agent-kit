import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Ref, RefPulsada } from './ref';

describe('Ref', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Ref], providers: [provideRouter([])] }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  async function crear(id: string) {
    const fixture = TestBed.createComponent(Ref);
    fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    return fixture;
  }

  const chip = (f: { nativeElement: unknown }) => (f.nativeElement as HTMLElement).querySelector('mlt-chip')!;
  const boton = (f: { nativeElement: unknown }) => (f.nativeElement as HTMLElement).querySelector('button')!;

  it('se crea', async () => {
    const fixture = await crear('R-01');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta el id dentro de un chip pulsable (button) en monoespaciado', async () => {
    const fixture = await crear('VAL-04');
    expect(boton(fixture).textContent!.trim()).toBe('VAL-04');
    expect(boton(fixture).classList.contains('c-chip--mono')).toBe(true);
  });

  it('con texto, el chip dice esa frase en vez del id, sin monoespaciada, y conserva data-ref', async () => {
    const fixture = TestBed.createComponent(Ref);
    fixture.componentRef.setInput('id', 'RES-01');
    fixture.componentRef.setInput('texto', 'El DNI lleva letra válida');
    await fixture.whenStable();
    expect(boton(fixture).textContent!.trim()).toBe('El DNI lleva letra válida');
    expect(boton(fixture).classList.contains('c-chip--mono')).toBe(false);
    expect(chip(fixture).getAttribute('data-ref')).toBe('RES-01');
  });

  it('pone data-ref y la clase c-ref', async () => {
    const el = chip(await crear('VAL-04'));
    expect(el.getAttribute('data-ref')).toBe('VAL-04');
    expect(el.classList.contains('c-ref')).toBe(true);
  });

  it.each(['R-01', 'VAL-04', 'RN-02', 'RUI-03'])('pone la clase por tipo para %s', async (id) => {
    const tipo = id.split('-')[0];
    const el = chip(await crear(id));
    expect(el.classList.contains(`c-ref--${tipo}`)).toBe(true);
    expect(el.classList.contains('c-ref')).toBe(true);
  });

  it('pone el nombre del tipo como title', async () => {
    expect(boton(await crear('VAL-04')).getAttribute('title')).toBe('Validación');
    expect(boton(await crear('RN-02')).getAttribute('title')).toBe('Regla de negocio');
    expect(boton(await crear('R-01')).getAttribute('title')).toBe('Requisito');
    expect(boton(await crear('RUI-03')).getAttribute('title')).toBe('Regla de pantalla');
  });

  it('usa tono peligro para VAL', async () => {
    expect(boton(await crear('VAL-04')).classList.contains('c-chip--peligro')).toBe(true);
  });

  it('usa tono acento para RN', async () => {
    expect(boton(await crear('RN-02')).classList.contains('c-chip--acento')).toBe(true);
  });

  it.each(['R-01', 'RUI-03', 'CU-02', 'P-03'])('usa tono neutro para %s', async (id) => {
    const el = boton(await crear(id));
    expect(el.classList.contains('c-chip--neutro')).toBe(true);
    expect(el.classList.contains('c-chip--peligro')).toBe(false);
    expect(el.classList.contains('c-chip--acento')).toBe(false);
  });

  it('emite pulsada con doble false al hacer clic', async () => {
    const fixture = await crear('VAL-04');
    const emitidas: RefPulsada[] = [];
    fixture.componentInstance.pulsada.subscribe((p) => emitidas.push(p));
    boton(fixture).click();
    expect(emitidas.length).toBe(1);
    expect(emitidas[0].id).toBe('VAL-04');
    expect(emitidas[0].doble).toBe(false);
    expect(emitidas[0].elemento).toBe(chip(fixture));
  });

  it('emite pulsada con doble true con detail 2', async () => {
    const fixture = await crear('R-01');
    const emitidas: RefPulsada[] = [];
    fixture.componentInstance.pulsada.subscribe((p) => emitidas.push(p));
    boton(fixture).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 }));
    expect(emitidas.length).toBe(1);
    expect(emitidas[0]).toMatchObject({ id: 'R-01', doble: true });
  });

  it('con detail 0 (clic de teclado, Enter o Espacio sobre el button) emite doble false', async () => {
    const fixture = await crear('R-01');
    const emitidas: RefPulsada[] = [];
    fixture.componentInstance.pulsada.subscribe((p) => emitidas.push(p));
    boton(fixture).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }));
    expect(emitidas.length).toBe(1);
    expect(emitidas[0].doble).toBe(false);
  });

  it('hace preventDefault y stopPropagation del evento', async () => {
    const fixture = await crear('R-01');
    const enPadre = vi.fn();
    (fixture.nativeElement as HTMLElement).addEventListener('click', enPadre);
    document.body.addEventListener('click', enPadre);
    document.body.appendChild(fixture.nativeElement);
    const evento = new MouseEvent('click', { bubbles: true, cancelable: true });
    boton(fixture).dispatchEvent(evento);
    document.body.removeEventListener('click', enPadre);
    expect(evento.defaultPrevented).toBe(true);
    // El listener del padre del chip no debe recibir el evento (stopPropagation en el host).
    expect(enPadre).not.toHaveBeenCalled();
  });
});

describe('Ref · popover', () => {
  const json: SpecJson = {
    formato: 'human-spec/spec@1',
    meta: { proyecto: 'Banco', modulo: 'Cuentas' },
    titulo: 'Cuentas',
    resumen: '',
    problema: '',
    actores: [],
    requisitos: [{ id: 'R-01', texto: 'El cliente transfiere dinero.', prioridad: 'imprescindible' }],
    datos: {
      entidades: [
        {
          nombre: 'Cliente',
          campos: [{ nombre: 'dni', tipo: 'texto' }],
          restricciones: [
            { id: 'RES-01', texto: 'El cliente es mayor de edad.' },
            { id: 'RES-02', texto: 'El DNI lleva letra válida', campo: 'dni' },
          ],
        },
      ],
    },
    casosUso: [],
    pantallas: { lista: [] },
  };
  const m = new Especificacion(json);
  let navigate: ReturnType<typeof vi.spyOn>;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Ref],
      providers: [provideRouter([]), { provide: SpecService, useValue: { m, modelo: () => m } }],
    }).compileComponents();
    const router = TestBed.inject(Router);
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  async function crear(id: string) {
    const fixture = TestBed.createComponent(Ref);
    fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    return fixture;
  }

  const boton = (f: { nativeElement: unknown }) => (f.nativeElement as HTMLElement).querySelector('button')!;
  /** El popover se pinta en el overlay de CDK, fuera del fixture. */
  const panel = () => document.body.querySelector('.cdk-overlay-container .c-popover');
  const ficha = () => document.body.querySelector('.cdk-overlay-container mlt-ref-popover');

  async function pulsar(fixture: Awaited<ReturnType<typeof crear>>, detail = 1) {
    boton(fixture).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));
    await fixture.whenStable();
  }

  it('al principio no hay popover ni se carga la ficha', async () => {
    await crear('R-01');
    expect(panel()).toBeNull();
    expect(ficha()).toBeNull();
  });

  it('un clic abre el popover con la ficha de la referencia', async () => {
    const fixture = await crear('R-01');
    await pulsar(fixture);
    expect(panel()).not.toBeNull();
    expect(panel()!.getAttribute('aria-label')).toBe('Requisito');
    expect(ficha()).not.toBeNull();
    expect(ficha()!.textContent).toContain('El cliente transfiere dinero.');
  });

  it('un clic emite pulsada con doble false y no navega', async () => {
    const fixture = await crear('R-01');
    const emitidas: RefPulsada[] = [];
    fixture.componentInstance.pulsada.subscribe((p) => emitidas.push(p));
    await pulsar(fixture);
    expect(emitidas.length).toBe(1);
    expect(emitidas[0].doble).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('el segundo clic cierra el popover', async () => {
    const fixture = await crear('R-01');
    await pulsar(fixture);
    expect(panel()).not.toBeNull();
    await pulsar(fixture);
    expect(panel()).toBeNull();
  });

  it('el tercer clic lo vuelve a abrir', async () => {
    const fixture = await crear('R-01');
    await pulsar(fixture);
    await pulsar(fixture);
    await pulsar(fixture);
    expect(panel()).not.toBeNull();
  });

  it('doble clic navega a la ruta de la referencia y emite doble true', async () => {
    const fixture = await crear('VAL-04');
    const emitidas: RefPulsada[] = [];
    fixture.componentInstance.pulsada.subscribe((p) => emitidas.push(p));
    await pulsar(fixture, 2);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/reglas', 'VAL-04'], { queryParams: undefined });
    expect(emitidas).toEqual([expect.objectContaining({ id: 'VAL-04', doble: true })]);
    expect(panel()).toBeNull();
  });

  it.each([
    ['R-01', ['/requisitos', 'R-01']],
    ['CU-02', ['/casos', 'CU-02']],
    ['ESC-03', ['/casos', 'ESC-03']],
    ['P-04', ['/pantallas', 'P-04']],
    ['Q-01', ['/pendiente', 'Q-01']],
  ])('doble clic en %s navega a %j', async (id, ruta) => {
    await pulsar(await crear(id), 2);
    expect(navigate).toHaveBeenCalledWith(ruta, { queryParams: undefined });
  });

  it('doble clic en una RES de campo navega a su entidad con el campo destacado', async () => {
    await pulsar(await crear('RES-02'), 2);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/entidades', 'Cliente'], { queryParams: { campo: 'dni' } });
  });

  it('doble clic en una RES de entidad sigue yendo a /reglas/<id>', async () => {
    await pulsar(await crear('RES-01'), 2);
    expect(navigate).toHaveBeenCalledWith(['/reglas', 'RES-01'], { queryParams: undefined });
  });

  it('doble clic con el popover abierto navega y lo cierra', async () => {
    const fixture = await crear('R-01');
    await pulsar(fixture);
    expect(panel()).not.toBeNull();
    await pulsar(fixture, 2);
    expect(navigate).toHaveBeenCalledWith(['/requisitos', 'R-01'], { queryParams: undefined });
    expect(panel()).toBeNull();
  });

  it('doble clic en un id sin ruta (tipo desconocido) no navega', async () => {
    const fixture = await crear('X-01');
    await pulsar(fixture, 2);
    expect(navigate).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('un clic en un id que no existe abre el popover con el aviso, sin «Ir a»', async () => {
    const fixture = await crear('R-99');
    await pulsar(fixture);
    expect(ficha()!.querySelector('mlt-aviso')).not.toBeNull();
    expect(ficha()!.querySelector('mlt-chip a')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('pulsar «Ir a» de la ficha cierra el popover', async () => {
    const fixture = await crear('R-01');
    await pulsar(fixture);
    const ir = ficha()!.querySelector('mlt-chip a.c-chip') as HTMLAnchorElement;
    expect(ir.getAttribute('href')).toBe('/requisitos/R-01');
    ir.click();
    await fixture.whenStable();
    expect(navigateByUrl).toHaveBeenCalledTimes(1);
    expect(panel()).toBeNull();
  });

  it('Escape cierra el popover', async () => {
    const fixture = await crear('R-01');
    await pulsar(fixture);
    panel()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(panel()).toBeNull();
  });
});

describe('Ref · ciclo de imports resuelto con forwardRef', () => {
  const json: SpecJson = {
    formato: 'human-spec/spec@1',
    meta: { proyecto: 'Banco', modulo: 'Cuentas' },
    titulo: 'Cuentas',
    resumen: '',
    problema: '',
    actores: [],
    requisitos: [{ id: 'R-01', texto: 'El cliente transfiere dinero respetando RES-01.', prioridad: 'imprescindible' }],
    datos: { entidades: [] },
    casosUso: [],
    pantallas: { lista: [{ id: 'P-01', nombre: 'Mis cuentas', filas: [[[{ tipo: 'titulo', textos: ['Mis cuentas'] }]]] }] },
  };
  const m = new Especificacion(json);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Ref],
      providers: [provideRouter([]), { provide: SpecService, useValue: { m, modelo: () => m } }],
    }).compileComponents();
  });

  async function crear(id: string) {
    const fixture = TestBed.createComponent(Ref);
    fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    return fixture;
  }

  /** El contenedor del overlay solo existe tras abrir algo por primera vez. */
  const overlay = () => document.body.querySelector('.cdk-overlay-container') ?? document.createElement('div');

  it('mlt-ref se crea y su ficha (mlt-ref-popover) no se carga hasta pulsar', async () => {
    const fixture = await crear('R-01');
    expect(fixture.componentInstance).toBeTruthy();
    expect(overlay().querySelector('mlt-ref-popover')).toBeNull();
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    expect(overlay().querySelector('mlt-ref-popover')).not.toBeNull();
  });

  it('la ficha crea el texto enlazado con sus referencias anidadas (mlt-texto-enlazado → mlt-ref)', async () => {
    const fixture = await crear('R-01');
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    expect(overlay().querySelector('mlt-texto-enlazado')).not.toBeNull();
    expect(overlay().querySelector('mlt-texto-enlazado mlt-ref [data-ref="RES-01"]')).not.toBeNull();
  });

  it('la ficha de una pantalla crea el wireframe y sus componentes (mlt-wireframe → mlt-wireframe-componente)', async () => {
    const fixture = await crear('P-01');
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    const wf = overlay().querySelector('mlt-wireframe');
    expect(wf).not.toBeNull();
    expect(wf!.querySelector('mlt-wireframe-componente')).not.toBeNull();
  });
});
