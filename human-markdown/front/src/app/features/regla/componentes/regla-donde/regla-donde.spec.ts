import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Regla } from '../../../../core/spec/modelo';
import { ReglaDonde } from './regla-donde';

function regla(parcial: Partial<Regla>): Regla {
  return { id: 'VAL-01', tipo: 'VAL', texto: 'El saldo es suficiente', ejemplos: [], requisitos: [], raw: { id: 'VAL-01', texto: '' }, ...parcial };
}

describe('ReglaDonde', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ReglaDonde], providers: [provideRouter([])] }).compileComponents();
  });

  async function crear(r: Regla) {
    const fixture = TestBed.createComponent(ReglaDonde);
    fixture.componentRef.setInput('regla', r);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('la regla de una operación enlaza a la entidad con «Entidad › Operación»', async () => {
    const enlace = (await crear(regla({ entidad: 'Cuenta', accion: 'Crear' }))).querySelector('.c-regla-donde a')!;
    expect(enlace.textContent!.trim()).toBe('Cuenta › Crear');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
    expect(enlace.getAttribute('title')).toBe('Ver la entidad Cuenta');
  });

  it('la regla de una entidad enlaza a la entidad', async () => {
    const enlace = (await crear(regla({ id: 'RES-01', tipo: 'RES', entidad: 'Cuenta' }))).querySelector('.c-regla-donde a')!;
    expect(enlace.textContent!.trim()).toBe('Cuenta');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
  });

  it('la regla de una pantalla enlaza a la pantalla', async () => {
    const enlace = (await crear(regla({ id: 'RUI-01', tipo: 'RUI', pantalla: 'P-03' }))).querySelector('.c-regla-donde a')!;
    expect(enlace.textContent!.trim()).toBe('P-03');
    expect(enlace.getAttribute('href')).toBe('/pantallas/P-03');
    expect(enlace.getAttribute('title')).toBe('Ver la pantalla');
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
});
