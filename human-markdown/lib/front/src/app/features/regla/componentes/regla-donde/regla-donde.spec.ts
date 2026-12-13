import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Regla } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { ReglaDonde } from './regla-donde';

/** Lo que usa el «Dónde» del modelo: una entidad, una operación suya y una pantalla. */
const specFalsa = {
  m: {
    entidad: (nombre: string) => (nombre === 'Cuenta' ? { nombre } : undefined),
    accion: (entidad: string, nombre: string) => (entidad === 'Cuenta' && nombre === 'Crear' ? { entidad, nombre } : undefined),
    campoMencionado: (entidad: string, nombre: string) => ({ entidad, nombre }),
    pantalla: (id: string) => (id === 'P-03' ? { id, nombre: 'Detalle de cuenta' } : undefined),
  },
};

function regla(parcial: Partial<Regla>): Regla {
  return { id: 'VAL-01', tipo: 'VAL', texto: 'El saldo es suficiente', ejemplos: [], requisitos: [], raw: { id: 'VAL-01', texto: '' }, ...parcial };
}

describe('ReglaDonde', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReglaDonde],
      providers: [provideRouter([]), { provide: SpecService, useValue: specFalsa }],
    }).compileComponents();
  });

  async function crear(r: Regla) {
    const fixture = TestBed.createComponent(ReglaDonde);
    fixture.componentRef.setInput('regla', r);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const propietarios = (raiz: HTMLElement) =>
    Array.from(raiz.querySelectorAll('mlt-entidad, mlt-operacion, mlt-pantalla')).map((e) => e.tagName.toLowerCase());
  const texto = (enlace: Element) => enlace.querySelector('.c-chip-resumido__texto')!.textContent;

  it.each([
    ['VAL', 'VAL-01'],
    ['RN', 'RN-01'],
  ] as const)('una %s enseña su operación resumida: «Entidad › Operación» con flecha, a la entidad', async (tipo, id) => {
    const raiz = await crear(regla({ id, tipo, entidad: 'Cuenta', accion: 'Crear' }));
    expect(propietarios(raiz)).toEqual(['mlt-operacion']);
    const enlace = raiz.querySelector('.c-regla-donde mlt-operacion a')!;
    expect(texto(enlace)).toBe('Cuenta › Crear');
    expect(enlace.querySelector('mat-icon')!.textContent!.trim()).toBe('arrow_forward');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta?operacion=Crear');
    expect(enlace.getAttribute('title')).toBe('Acción Crear de Cuenta');
  });

  it.each([
    ['RES', 'RES-01'],
    ['CC', 'CC-01'],
  ] as const)('una %s enseña su entidad resumida', async (tipo, id) => {
    const raiz = await crear(regla({ id, tipo, entidad: 'Cuenta' }));
    expect(propietarios(raiz)).toEqual(['mlt-entidad']);
    const enlace = raiz.querySelector('.c-regla-donde mlt-entidad a')!;
    expect(texto(enlace)).toBe('Cuenta');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
    expect(enlace.getAttribute('title')).toBe('Ver la entidad Cuenta');
    expect(enlace.getAttribute('data-ask')).toBeNull();
  });

  it('una CC con campo enseña «Entidad › campo», a la entidad', async () => {
    const raiz = await crear(regla({ id: 'CC-01', tipo: 'CC', entidad: 'Cuenta', campo: 'saldo' }));
    const enlace = raiz.querySelector('.c-regla-donde mlt-campo a')!;
    expect(texto(enlace)).toBe('Cuenta › saldo');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta?campo=saldo');
    expect(raiz.querySelector('mlt-entidad')).toBeNull();
  });

  it('una RUI enseña su pantalla resumida: «P-nn · nombre», a la pantalla', async () => {
    const raiz = await crear(regla({ id: 'RUI-01', tipo: 'RUI', pantalla: 'P-03' }));
    expect(propietarios(raiz)).toEqual(['mlt-pantalla']);
    const enlace = raiz.querySelector('.c-regla-donde mlt-pantalla a')!;
    expect(enlace.querySelector('.c-chip-resumido__codigo')!.textContent).toBe('P-03');
    expect(texto(enlace)).toBe('Detalle de cuenta');
    expect(enlace.getAttribute('href')).toBe('/pantallas/P-03');
    expect(enlace.getAttribute('data-ask')).toBeNull();
  });

  it.each([
    ['Saldo', { id: 'RES-01', tipo: 'RES', entidad: 'Saldo' }],
    ['Cuenta › Cerrar', { entidad: 'Cuenta', accion: 'Cerrar' }],
    ['P-09', { id: 'RUI-01', tipo: 'RUI', pantalla: 'P-09' }],
  ] as const)('si «%s» no está en el modelo lo pone en un chip sin enlace', async (nombre, parcial) => {
    const raiz = await crear(regla(parcial));
    expect(propietarios(raiz)).toEqual([]);
    expect(raiz.querySelector('.c-regla-donde mlt-chip')!.textContent!.trim()).toBe(nombre);
    expect(raiz.querySelector('a')).toBeNull();
  });

  it('pinta una referencia por requisito', async () => {
    const raiz = await crear(regla({ entidad: 'Cuenta', requisitos: ['R-01', 'R-02'] }));
    expect(Array.from(raiz.querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['R-01', 'R-02']);
  });

  it('sin requisitos solo pinta el propietario', async () => {
    const raiz = await crear(regla({ entidad: 'Cuenta' }));
    expect(raiz.querySelector('mlt-ref')).toBeNull();
    expect(raiz.querySelector('a')).not.toBeNull();
  });

  it('sin propietario solo pinta los requisitos', async () => {
    const raiz = await crear(regla({ requisitos: ['R-01'] }));
    expect(raiz.querySelector('.c-regla-donde')!.children).toHaveLength(1);
    expect(raiz.querySelector('mlt-ref')).not.toBeNull();
  });
});
