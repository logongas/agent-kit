import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { PeticionService } from '../../../../core/peticion/peticion.service';
import { PendienteService } from '../../../../core/revision/pendiente.service';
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

const pendientesFalso = {
  enviado: () => false,
  decision: () => null,
  aviso: () => '',
  marcar: vi.fn(),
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
        { provide: PendienteService, useValue: pendientesFalso },
        { provide: PeticionService, useValue: { enviar: vi.fn() } },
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

  it('no pinta la cabecera del diálogo: la X está en la cabecera de la ficha', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('.c-dialogo__cabecera')).toBeNull();
    expect(raiz(fixture).querySelectorAll('button[aria-label="Cerrar"]').length).toBe(1);
    expect(raiz(fixture).querySelector('.c-ficha-pantalla__cabecera button[aria-label="Cerrar"]')).not.toBeNull();
  });

  it('la X cierra el diálogo', async () => {
    const fixture = await crear();
    raiz(fixture).querySelector<HTMLButtonElement>('button[aria-label="Cerrar"]')!.click();
    expect(TestBed.inject(MatDialogRef).close).toHaveBeenCalled();
  });

  it('pinta la ficha de la pantalla', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mlt-pantalla')!.getAttribute('data-ask')).toBe('pantalla P-01 · Mis cuentas');
  });

  it('con la señal en null no pinta la ficha y no lanza', async () => {
    pantalla.set(null);
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mlt-pantalla')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-dialogo')).not.toBeNull();
  });

  it('al cambiar la señal cambia la ficha', async () => {
    const fixture = await crear();
    pantalla.set(m.pantalla('P-02')!);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('mlt-pantalla')!.getAttribute('data-ask')).toBe('pantalla P-02 · Detalle');
  });

  it('al pasar a null la ficha desaparece', async () => {
    const fixture = await crear();
    pantalla.set(null);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('mlt-pantalla')).toBeNull();
  });
});
