import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion, Pantalla } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { DatosDialogoPantalla, DialogoPantalla } from './dialogo-pantalla';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [{ nombre: 'Cuenta', campos: [{ nombre: 'id', tipo: 'entero' }] }] },
  casosUso: [],
  pantallas: {
    lista: [
      { id: 'P-01', nombre: 'Mis cuentas', datos: ['Cuenta'], filas: [[[{ tipo: 'titulo', textos: ['Mis cuentas'] }]]] },
      { id: 'P-02', nombre: 'Detalle', filas: [[[{ tipo: 'titulo', textos: ['Detalle'] }]]] },
    ],
  },
};

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => k,
  fecha: () => '',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

describe('DialogoPantalla', () => {
  const m = new Especificacion(json);
  const pantalla = signal<Pantalla | null>(null);

  beforeEach(async () => {
    pantalla.set(m.pantalla('P-01')!);
    const datos: DatosDialogoPantalla = { titulo: 'Pantalla', pantalla };
    await TestBed.configureTestingModule({
      imports: [DialogoPantalla],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: MAT_DIALOG_DATA, useValue: datos },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
      ],
    }).compileComponents();
  });

  async function crear() {
    const fixture = TestBed.createComponent(DialogoPantalla);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea con datos', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el título de la barra es el de los datos', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('.c-dialogo__titulo')!.textContent).toBe('Pantalla');
  });

  it('pinta la ficha de la pantalla', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mlt-ficha-pantalla')!.getAttribute('data-ask')).toBe('pantalla P-01 · Mis cuentas');
  });

  it('con la señal en null no pinta la ficha y no lanza', async () => {
    pantalla.set(null);
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mlt-ficha-pantalla')).toBeNull();
    expect(raiz(fixture).querySelector('.c-dialogo__titulo')).not.toBeNull();
  });

  it('al cambiar la señal cambia la ficha', async () => {
    const fixture = await crear();
    pantalla.set(m.pantalla('P-02')!);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('mlt-ficha-pantalla')!.getAttribute('data-ask')).toBe('pantalla P-02 · Detalle');
  });

  it('al pasar a null la ficha desaparece', async () => {
    const fixture = await crear();
    pantalla.set(null);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('mlt-ficha-pantalla')).toBeNull();
  });
});
