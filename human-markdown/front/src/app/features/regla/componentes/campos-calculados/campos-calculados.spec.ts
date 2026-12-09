import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { Regla } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { CamposCalculados } from './campos-calculados';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `el artefacto ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

/** Lo que se usa del modelo: el campo que calcula cada regla y, en «Dónde», su entidad. */
const specFalsa = { m: { campoMencionado: (entidad: string, nombre: string) => ({ entidad, nombre }), entidad: (nombre: string) => ({ nombre }) } };

function regla(parcial: Partial<Regla>): Regla {
  return { id: 'CC-01', tipo: 'CC', texto: 'saldoFinal', campo: 'saldoFinal', cuando: 'Siempre que haya movimientos', ejemplos: [], requisitos: [], raw: { id: 'CC-01', texto: '' }, ...parcial };
}

/** Anfitrión que pone `conDonde` como atributo sin valor. */
@Component({
  imports: [CamposCalculados],
  template: `<mlt-campos-calculados [artefactos]="reglas" conDonde />`,
})
class Anfitrion {
  readonly reglas: readonly Regla[] = [regla({})];
}

describe('CamposCalculados', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CamposCalculados, Anfitrion],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }, { provide: SpecService, useValue: specFalsa }],
    }).compileComponents();
  });

  async function crear(reglas: readonly Regla[], entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(CamposCalculados);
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
    expect(cabeceras(fixture)).toEqual(['', 'Id', 'Campo', 'Cuándo', 'Cálculo', 'Ejemplos']);
  });

  it('con la lista vacía no pinta nada', async () => {
    const fixture = await crear([]);
    expect(raiz(fixture).querySelector('mlt-tabla')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });

  it('pinta una fila por regla, con su id y su data-ask', async () => {
    const fixture = await crear([regla({}), regla({ id: 'CC-02' })]);
    expect(filas(fixture).map((f) => f.getAttribute('id'))).toEqual(['CC-01', 'CC-02']);
    expect(filas(fixture).map((f) => f.getAttribute('data-ask'))).toEqual(['campo calculado CC-01 «saldoFinal»', 'campo calculado CC-02 «saldoFinal»']);
  });

  it('cada fila lleva en la primera columna el check de revisión de su regla', async () => {
    const fixture = await crear([regla({}), regla({ id: 'CC-02' })]);
    for (const fila of filas(fixture)) {
      expect(fila.querySelectorAll('td')[0].querySelectorAll('mlt-revision-check').length).toBe(1);
      expect(fila.querySelectorAll('mlt-revision-check').length).toBe(1);
    }
  });

  it('el id de cada fila es solo el texto del código, sin chip', async () => {
    const fixture = await crear([regla({})]);
    const celda = filas(fixture)[0].querySelectorAll('td')[1];
    expect(celda.textContent!.trim()).toBe('CC-01');
    expect(celda.querySelector('mlt-ref, mlt-chip')).toBeNull();
  });

  it('pinta el campo, el cuándo y el cálculo de cada regla en su columna', async () => {
    const fixture = await crear([regla({ calculo: 'suma de importes' }), regla({ id: 'CC-02', campo: 'total', cuando: 'Al cerrar' })]);
    const campo = (fila: number) => filas(fixture)[fila].querySelector('mlt-campo .c-chip-resumido__texto')!.textContent;
    expect([campo(0), ...celdas(fixture, 0).slice(3, 5)]).toEqual(['saldoFinal', 'Siempre que haya movimientos', 'suma de importes']);
    expect([campo(1), ...celdas(fixture, 1).slice(3, 5)]).toEqual(['total', 'Al cerrar', '']);
  });

  it('el campo es un chip que lleva a su entidad, sin ponerla delante', async () => {
    const fixture = await crear([regla({ entidad: 'Cuenta' })], { conDonde: true });
    const enlace = filas(fixture)[0].querySelectorAll('td')[2].querySelector('mlt-campo a')!;
    expect(enlace.querySelector('.c-chip-resumido__texto')!.textContent).toBe('saldoFinal');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
    expect(enlace.getAttribute('data-ask')).toBeNull();
  });

  it('no tiene columna «Mensaje si falla» aunque la regla tenga mensaje', async () => {
    const fixture = await crear([regla({ mensaje: 'No vale' })]);
    expect(cabeceras(fixture)).not.toContain('Mensaje si falla');
    expect(raiz(fixture).textContent).not.toContain('No vale');
  });

  it('pinta los ejemplos uno por línea', async () => {
    const fixture = await crear([regla({ ejemplos: ['uno', 'dos'] })]);
    const lineas = Array.from(filas(fixture)[0].querySelectorAll('td')[5].querySelectorAll('.c-campos-calculados__ejemplo'));
    expect(lineas.map((l) => l.textContent!.trim())).toEqual(['uno', 'dos']);
  });

  it('por defecto no tiene la columna «Dónde»', async () => {
    const fixture = await crear([regla({ entidad: 'Cuenta', requisitos: ['R-01', 'R-02'] })]);
    expect(cabeceras(fixture)).not.toContain('Dónde');
    expect(raiz(fixture).querySelector('mlt-regla-donde')).toBeNull();
  });

  it('con conDonde añade al final la columna «Dónde», con el enlace al propietario y sus requisitos', async () => {
    const fixture = await crear([regla({ entidad: 'Cuenta', requisitos: ['R-01', 'R-02'] })], { conDonde: true });
    expect(cabeceras(fixture)).toEqual([...['', 'Id', 'Campo', 'Cuándo', 'Cálculo', 'Ejemplos'], 'Dónde']);
    const donde = filas(fixture)[0].querySelector('td:last-child mlt-regla-donde')!;
    const enlace = donde.querySelector('a')!;
    expect(enlace.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Cuenta');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
    expect(Array.from(donde.querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['R-01', 'R-02']);
  });

  it('conDonde vale como atributo sin valor', async () => {
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    expect(cabeceras(fixture)).toContain('Dónde');
  });

  it('al cambiar las reglas cambian las filas', async () => {
    const fixture = await crear([regla({})]);
    fixture.componentRef.setInput('artefactos', [regla({ id: 'CC-07' }), regla({ id: 'CC-08' })]);
    await fixture.whenStable();
    expect(filas(fixture).map((f) => f.getAttribute('id'))).toEqual(['CC-07', 'CC-08']);
  });

  it('en una ficha junta en una columna el campo, el cuándo, el cálculo y los ejemplos', async () => {
    const fixture = await crear([regla({ calculo: 'suma de importes', ejemplos: ['uno'] })], { enFicha: true });
    expect(cabeceras(fixture)).toEqual(['', 'Id', 'Campo y cálculo']);
    expect(raiz(fixture).querySelector('.c-campos-calculados__campo')!.textContent).toBe('saldoFinal');
    expect(raiz(fixture).querySelector('mlt-campo')).toBeNull();
    const texto = celdas(fixture, 0)[2];
    expect(texto).toContain('Siempre que haya movimientos');
    expect(texto).toContain('suma de importes');
    expect(texto).toContain('Ejemplos');
  });
});
