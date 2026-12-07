import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { OperacionEnlace } from './operacion-enlace';

describe('OperacionEnlace', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [OperacionEnlace], providers: [provideRouter([])] }).compileComponents();
  });

  async function crear(entidad: string, nombre: string) {
    const fixture = TestBed.createComponent(OperacionEnlace);
    fixture.componentRef.setInput('entidad', entidad);
    fixture.componentRef.setInput('nombre', nombre);
    await fixture.whenStable();
    return fixture;
  }

  const enlace = (f: { nativeElement: unknown }) => (f.nativeElement as HTMLElement).querySelector('a')!;

  it('se crea', async () => {
    const fixture = await crear('Cuenta', 'Crear');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta «Entidad › Operación» en un chip', async () => {
    const fixture = await crear('Cuenta', 'Crear');
    const chip = (fixture.nativeElement as HTMLElement).querySelector('mlt-chip')!;
    expect(chip.classList.contains('c-operacion-enlace')).toBe(true);
    expect(enlace(fixture).textContent!.trim()).toBe('Cuenta › Crear');
  });

  it('enlaza a la ficha de la entidad', async () => {
    expect(enlace(await crear('Cuenta', 'Crear')).getAttribute('href')).toBe('/entidades/Cuenta');
  });

  it('el título dice la acción y la entidad', async () => {
    expect(enlace(await crear('Transferencia', 'Enviar')).getAttribute('title')).toBe('Acción Enviar de Transferencia');
  });

  it('se actualiza al cambiar las entradas', async () => {
    const fixture = await crear('Cuenta', 'Crear');
    fixture.componentRef.setInput('entidad', 'Movimiento');
    fixture.componentRef.setInput('nombre', 'Ver');
    await fixture.whenStable();
    expect(enlace(fixture).textContent!.trim()).toBe('Movimiento › Ver');
    expect(enlace(fixture).getAttribute('href')).toBe('/entidades/Movimiento');
  });
});
