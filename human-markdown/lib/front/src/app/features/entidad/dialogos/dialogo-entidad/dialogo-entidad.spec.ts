import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Entidad, Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { DatosDialogoEntidad, DialogoEntidad } from './dialogo-entidad';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'titular', tipo: 'texto' }],
        relaciones: [{ verbo: 'tiene', cardinalidad: '0..N', destino: 'Movimiento' }],
      },
      { nombre: 'Movimiento', campos: [{ nombre: 'importe', tipo: 'decimal' }] },
    ],
  },
  casosUso: [],
  pantallas: { lista: [] },
};

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => k,
  fecha: () => '',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

describe('DialogoEntidad', () => {
  const m = new Especificacion(json);
  const entidad = signal<Entidad | null>(null);
  const diagrama = signal<string | null>(null);

  beforeEach(async () => {
    entidad.set(m.entidad('Cuenta')!);
    diagrama.set('Núcleo');
    const datos: DatosDialogoEntidad = { titulo: 'Entidad', entidad, diagrama };
    await TestBed.configureTestingModule({
      imports: [DialogoEntidad],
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
    const fixture = TestBed.createComponent(DialogoEntidad);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea con datos', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('no pinta la cabecera del diálogo: la X está en la cabecera de la ficha', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('.c-dialogo__cabecera')).toBeNull();
    expect(raiz(fixture).querySelectorAll('button[aria-label="Cerrar"]').length).toBe(1);
    expect(raiz(fixture).querySelector('.c-ficha-entidad__cabecera button[aria-label="Cerrar"]')).not.toBeNull();
  });

  it('la X cierra el diálogo', async () => {
    const fixture = await crear();
    raiz(fixture).querySelector<HTMLButtonElement>('button[aria-label="Cerrar"]')!.click();
    expect(TestBed.inject(MatDialogRef).close).toHaveBeenCalled();
  });

  it('pinta la ficha de la entidad', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mlt-entidad')!.getAttribute('data-ask')).toBe('entidad Cuenta');
    expect(raiz(fixture).querySelector('mlt-entidad h2')!.textContent!.trim()).toBe('Cuenta');
  });

  it('la ficha enlaza las relaciones dentro del diagrama de origen', async () => {
    const fixture = await crear();
    const enlace = Array.from(raiz(fixture).querySelectorAll('mlt-entidad a')).find((a) => a.textContent!.includes('Movimientos'))!;
    expect(enlace.getAttribute('href')).toBe('/diagramas-entidades/N%C3%BAcleo?entidad=Movimiento');
  });

  it('con la señal en null no pinta la ficha y no lanza', async () => {
    entidad.set(null);
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mlt-entidad')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-dialogo')).not.toBeNull();
  });

  it('al cambiar la señal cambia la ficha sin recrear el diálogo', async () => {
    const fixture = await crear();
    entidad.set(m.entidad('Movimiento')!);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('mlt-entidad')!.getAttribute('data-ask')).toBe('entidad Movimiento');
    expect(raiz(fixture).querySelector('mlt-entidad h2')!.textContent!.trim()).toBe('Movimiento');
  });

  it('al pasar a null la ficha desaparece', async () => {
    const fixture = await crear();
    entidad.set(null);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('mlt-entidad')).toBeNull();
  });
});
