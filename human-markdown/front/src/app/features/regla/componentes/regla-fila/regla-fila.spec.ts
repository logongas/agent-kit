import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { Regla } from '../../../../core/spec/modelo';
import { ReglaFila } from './regla-fila';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `la pieza ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

function regla(parcial: Partial<Regla>): Regla {
  return { id: 'VAL-01', tipo: 'VAL', texto: 'El saldo es suficiente', ejemplos: [], requisitos: [], raw: { id: 'VAL-01', texto: '' }, ...parcial };
}

describe('ReglaFila', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReglaFila],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(r: Regla, entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(ReglaFila);
    fixture.componentRef.setInput('regla', r);
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const fila = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-regla-fila')!;

  it('se crea', async () => {
    const fixture = await crear(regla({}));
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pone id y data-ask con el nombre del tipo en minúsculas y el texto', async () => {
    const f = fila(await crear(regla({ id: 'VAL-04', texto: 'Hay saldo' })));
    expect(f.getAttribute('id')).toBe('VAL-04');
    expect(f.getAttribute('data-ask')).toBe('validación VAL-04 «Hay saldo»');
  });

  it.each([
    ['RN', 'regla de negocio'],
    ['RES', 'restricción'],
    ['CC', 'campo calculado'],
    ['RUI', 'regla de pantalla'],
  ] as const)('el data-ask de un %s usa «%s»', async (tipo, nombre) => {
    const f = fila(await crear(regla({ id: `${tipo}-02`, tipo, texto: 'X' })));
    expect(f.getAttribute('data-ask')).toBe(`${nombre} ${tipo}-02 «X»`);
  });

  it('pinta el check de revisión y la referencia de la regla', async () => {
    const fixture = await crear(regla({ id: 'RN-02', tipo: 'RN' }));
    expect(raiz(fixture).querySelector('mlt-revision-check')).not.toBeNull();
    expect(raiz(fixture).querySelector('.c-regla-fila__clave mlt-ref')!.textContent!.trim()).toBe('RN-02');
  });

  it('una regla normal pinta su texto y no el campo', async () => {
    const fixture = await crear(regla({ texto: 'El saldo es suficiente', campo: 'saldo' }));
    const texto = raiz(fixture).querySelector('.c-regla-fila__texto')!;
    expect(texto.textContent).toContain('El saldo es suficiente');
    expect(texto.querySelector('b')).toBeNull();
  });

  it('un campo calculado pinta el campo en negrita y el cuando, no el texto', async () => {
    const fixture = await crear(regla({ id: 'CC-01', tipo: 'CC', texto: 'saldoFinal', campo: 'saldoFinal', cuando: 'Siempre que haya movimientos' }));
    const texto = raiz(fixture).querySelector('.c-regla-fila__texto')!;
    expect(texto.querySelector('b')!.textContent).toBe('saldoFinal');
    expect(texto.textContent).toContain('Siempre que haya movimientos');
  });

  it('un campo calculado con cálculo lo pinta en una nota con «=»', async () => {
    const fixture = await crear(regla({ id: 'CC-01', tipo: 'CC', campo: 'x', cuando: 'c', calculo: 'suma de importes' }));
    const nota = raiz(fixture).querySelector('mlt-nota')!;
    expect(nota.textContent).toContain('= ');
    expect(nota.textContent).toContain('suma de importes');
  });

  it('un campo calculado sin cálculo no pinta la nota', async () => {
    const fixture = await crear(regla({ id: 'CC-01', tipo: 'CC', campo: 'x', cuando: 'c' }));
    expect(raiz(fixture).querySelector('mlt-nota')).toBeNull();
  });

  it('una regla que no es CC no pinta el cálculo aunque lo tenga', async () => {
    const fixture = await crear(regla({ calculo: 'algo' }));
    expect(raiz(fixture).querySelector('mlt-nota')).toBeNull();
  });

  it('sin mensaje no pinta la llamada «Si no:»', async () => {
    const fixture = await crear(regla({}));
    expect(raiz(fixture).querySelector('mlt-llamada')).toBeNull();
  });

  it('con mensaje pinta una llamada con prefijo «Si no:» y el mensaje', async () => {
    const fixture = await crear(regla({ mensaje: 'Saldo insuficiente' }));
    const llamada = raiz(fixture).querySelector('mlt-llamada')!;
    expect(llamada.textContent).toContain('Si no:');
    expect(llamada.textContent).toContain('Saldo insuficiente');
    expect(llamada.querySelector('.c-llamada--peligro')).not.toBeNull();
  });

  it('pinta una llamada «p. ej.» por cada ejemplo', async () => {
    const fixture = await crear(regla({ ejemplos: ['uno', 'dos'] }));
    const llamadas = Array.from(raiz(fixture).querySelectorAll('mlt-llamada'));
    expect(llamadas.length).toBe(2);
    expect(llamadas.map((l) => l.textContent)).toEqual([expect.stringContaining('uno'), expect.stringContaining('dos')]);
    expect(llamadas.every((l) => l.textContent!.includes('p. ej.'))).toBe(true);
  });

  it('por defecto no pinta el propietario', async () => {
    const fixture = await crear(regla({ entidad: 'Cuenta', accion: 'Crear', requisitos: ['R-01'] }));
    expect(raiz(fixture).querySelector('.c-regla-fila__propietario')).toBeNull();
  });

  it('con conPropietario de una operación enlaza a la entidad y pinta sus requisitos', async () => {
    const fixture = await crear(regla({ entidad: 'Cuenta', accion: 'Crear', requisitos: ['R-01', 'R-02'] }), { conPropietario: true });
    const prop = raiz(fixture).querySelector('.c-regla-fila__propietario')!;
    const enlace = prop.querySelector('a')!;
    expect(enlace.textContent!.trim()).toBe('Cuenta › Crear');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
    expect(enlace.getAttribute('title')).toBe('Ver la entidad Cuenta');
    expect(Array.from(prop.querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['R-01', 'R-02']);
  });

  it('con conPropietario de una regla de entidad enlaza a la entidad', async () => {
    const fixture = await crear(regla({ id: 'RES-01', tipo: 'RES', entidad: 'Cuenta' }), { conPropietario: true });
    const enlace = raiz(fixture).querySelector('.c-regla-fila__propietario a')!;
    expect(enlace.textContent!.trim()).toBe('Cuenta');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
  });

  it('con conPropietario de una regla de pantalla enlaza a la pantalla', async () => {
    const fixture = await crear(regla({ id: 'RUI-01', tipo: 'RUI', pantalla: 'P-03' }), { conPropietario: true });
    const enlace = raiz(fixture).querySelector('.c-regla-fila__propietario a')!;
    expect(enlace.textContent!.trim()).toBe('P-03');
    expect(enlace.getAttribute('href')).toBe('/pantallas/P-03');
    expect(enlace.getAttribute('title')).toBe('Ver la pantalla');
  });
});
