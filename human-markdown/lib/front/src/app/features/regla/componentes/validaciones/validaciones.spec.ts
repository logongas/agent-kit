import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { Regla } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Validaciones } from './validaciones';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `el artefacto ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

/** Lo que usa el «Dónde» del modelo: el propietario de la regla. */
const specFalsa = { m: { accion: (entidad: string, nombre: string) => ({ entidad, nombre }) } };

function regla(parcial: Partial<Regla>): Regla {
  return { id: 'VAL-01', tipo: 'VAL', texto: 'El saldo es suficiente', ejemplos: [], requisitos: [], raw: { id: 'VAL-01', texto: '' }, ...parcial };
}

/** Anfitrión que pone `conDonde` como atributo sin valor. */
@Component({
  imports: [Validaciones],
  template: `<mlt-validaciones [artefactos]="reglas" conDonde />`,
})
class Anfitrion {
  readonly reglas: readonly Regla[] = [regla({})];
}

describe('Validaciones', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Validaciones, Anfitrion],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }, { provide: SpecService, useValue: specFalsa }],
    }).compileComponents();
  });

  async function crear(reglas: readonly Regla[], entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Validaciones);
    fixture.componentRef.setInput('artefactos', reglas);
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  type Raiz = { nativeElement: unknown };
  const raiz = (f: Raiz) => f.nativeElement as HTMLElement;
  const cabeceras = (f: Raiz) => Array.from(raiz(f).querySelectorAll('th')).map((th) => th.textContent!.trim());
  const filas = (f: Raiz) => Array.from(raiz(f).querySelectorAll<HTMLElement>('tr.c-tabla__fila'));
  const celdas = (f: Raiz, fila: number) => Array.from(filas(f)[fila].querySelectorAll('td')).map((td) => td.textContent!.trim());

  it('se crea y es un plural de artefactos', async () => {
    const fixture = await crear([regla({})]);
    expect(fixture.componentInstance).toBeInstanceOf(Artefactos);
  });

  it('es una tabla sin tarjeta ni título, con las columnas de su tipo', async () => {
    const fixture = await crear([regla({})]);
    expect(raiz(fixture).querySelector('table')).not.toBeNull();
    expect(raiz(fixture).querySelector('mat-card')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-etiqueta-seccion')).toBeNull();
    expect(cabeceras(fixture)).toEqual(['', 'Id', 'Validación', 'Mensaje si falla', 'Ejemplos']);
  });

  it('con la lista vacía no pinta nada', async () => {
    const fixture = await crear([]);
    expect(raiz(fixture).querySelector('mlt-tabla')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });

  it('pinta una fila por regla, con su id y su data-ask', async () => {
    const fixture = await crear([regla({}), regla({ id: 'VAL-02', texto: 'Otra' })]);
    expect(filas(fixture).map((f) => f.getAttribute('id'))).toEqual(['VAL-01', 'VAL-02']);
    expect(filas(fixture).map((f) => f.getAttribute('data-ask'))).toEqual(['validación VAL-01 «El saldo es suficiente»', 'validación VAL-02 «Otra»']);
  });

  it('cada fila lleva en la primera columna el check de revisión de su regla', async () => {
    const fixture = await crear([regla({}), regla({ id: 'VAL-02', texto: 'Otra' })]);
    for (const fila of filas(fixture)) {
      expect(fila.querySelectorAll('td')[0].querySelectorAll('mlt-revision-check').length).toBe(1);
      expect(fila.querySelectorAll('mlt-revision-check').length).toBe(1);
    }
  });

  it('el id de cada fila es solo el texto del código, sin chip', async () => {
    const fixture = await crear([regla({})]);
    const celda = filas(fixture)[0].querySelectorAll('td')[1];
    expect(celda.textContent!.trim()).toBe('VAL-01');
    expect(celda.querySelector('mlt-ref, mlt-chip')).toBeNull();
  });

  it('pinta el texto de cada regla en la columna Validación', async () => {
    const fixture = await crear([regla({}), regla({ id: 'VAL-02', texto: 'Otra' })]);
    expect(celdas(fixture, 0)[2]).toBe('El saldo es suficiente');
    expect(celdas(fixture, 1)[2]).toBe('Otra');
  });

  it('la celda «Mensaje si falla» pinta el mensaje sin destacarlo, y nada si no lo hay', async () => {
    const fixture = await crear([regla({ mensaje: 'Saldo insuficiente' }), regla({ id: 'VAL-02' })]);
    const [conMensaje, sinMensaje] = filas(fixture).map((f) => f.querySelectorAll('td')[3]);
    expect(conMensaje.textContent).toContain('Saldo insuficiente');
    expect(conMensaje.querySelector('mlt-llamada')).toBeNull();
    expect(sinMensaje.textContent!.trim()).toBe('');
    expect(sinMensaje.querySelector('mlt-llamada')).toBeNull();
  });

  it('pinta los ejemplos uno por línea', async () => {
    const fixture = await crear([regla({ ejemplos: ['uno', 'dos'] })]);
    const lineas = Array.from(filas(fixture)[0].querySelectorAll('td')[4].querySelectorAll('.c-validaciones__ejemplo'));
    expect(lineas.map((l) => l.textContent!.trim())).toEqual(['uno', 'dos']);
  });

  it('por defecto no tiene la columna «Dónde»', async () => {
    const fixture = await crear([regla({ entidad: 'Cuenta', accion: 'Crear', requisitos: ['R-01', 'R-02'] })]);
    expect(cabeceras(fixture)).not.toContain('Dónde');
    expect(raiz(fixture).querySelector('mlt-regla-donde')).toBeNull();
  });

  it('con conDonde añade al final la columna «Dónde», con el enlace al propietario y sus requisitos', async () => {
    const fixture = await crear([regla({ entidad: 'Cuenta', accion: 'Crear', requisitos: ['R-01', 'R-02'] })], { conDonde: true });
    expect(cabeceras(fixture)).toEqual([...['', 'Id', 'Validación', 'Mensaje si falla', 'Ejemplos'], 'Dónde']);
    const donde = filas(fixture)[0].querySelector('td:last-child mlt-regla-donde')!;
    const enlace = donde.querySelector('a')!;
    expect(enlace.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Cuenta › Crear');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta?operacion=Crear');
    expect(Array.from(donde.querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['R-01', 'R-02']);
  });

  it('conDonde vale como atributo sin valor', async () => {
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    expect(cabeceras(fixture)).toContain('Dónde');
  });

  it('al cambiar las reglas cambian las filas', async () => {
    const fixture = await crear([regla({})]);
    fixture.componentRef.setInput('artefactos', [regla({ id: 'VAL-07' }), regla({ id: 'VAL-08' })]);
    await fixture.whenStable();
    expect(filas(fixture).map((f) => f.getAttribute('id'))).toEqual(['VAL-07', 'VAL-08']);
  });

  it('con enFicha no tiene la columna «Ejemplos»: los pone debajo del texto', async () => {
    const fixture = await crear([regla({ ejemplos: ['uno', 'dos'] })], { enFicha: true });
    expect(cabeceras(fixture)).toEqual(['', 'Id', 'Validación', 'Mensaje si falla']);
    const debajo = filas(fixture)[0].querySelector('.c-validaciones__debajo')!;
    expect(debajo.querySelector('.c-validaciones__rotulo')!.textContent).toBe('Ejemplos');
    expect(Array.from(debajo.querySelectorAll('.c-validaciones__ejemplo')).map((e) => e.textContent!.trim())).toEqual(['uno', 'dos']);
  });

  it('con enFicha y sin ejemplos no pone el rótulo', async () => {
    const fixture = await crear([regla({})], { enFicha: true });
    expect(raiz(fixture).querySelector('.c-validaciones__debajo')).toBeNull();
  });

  it('con enFicha el mensaje es texto entre comillas, sin llamada', async () => {
    const fixture = await crear([regla({ mensaje: 'No hay saldo' })], { enFicha: true });
    expect(raiz(fixture).querySelector('mlt-llamada')).toBeNull();
    expect(raiz(fixture).querySelector('.c-validaciones__mensaje')!.textContent).toBe('«No hay saldo»');
  });
});
