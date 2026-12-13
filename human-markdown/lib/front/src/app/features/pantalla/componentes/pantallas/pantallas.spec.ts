import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion, Pantalla } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Pantallas } from './pantallas';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => k,
  fecha: () => '',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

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
      { nombre: 'Cuenta', campos: [{ nombre: 'id', tipo: 'entero' }] },
      { nombre: 'Movimiento', campos: [{ nombre: 'id', tipo: 'entero' }] },
    ],
  },
  casosUso: [{ id: 'CU-01', nombre: 'Abrir cuenta', actor: 'Cliente', actores: ['Cliente'], pantallas: ['P-01'], pasos: [] }],
  pantallas: {
    lista: [
      { id: 'P-01', nombre: 'Mis cuentas', datos: ['Cuenta', 'Movimiento'] },
      { id: 'P-02', nombre: 'Detalle' },
    ],
  },
};

describe('Pantallas', () => {
  const m = new Especificacion(json);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Pantallas],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(pantallas: readonly Pantalla[] = m.pantallas) {
    const fixture = TestBed.createComponent(Pantallas);
    fixture.componentRef.setInput('artefactos', pantallas);
    await fixture.whenStable();
    return fixture;
  }

  type Raiz = { nativeElement: unknown };
  const raiz = (f: Raiz) => f.nativeElement as HTMLElement;
  const cabeceras = (f: Raiz) => Array.from(raiz(f).querySelectorAll('th')).map((th) => th.textContent!.trim());
  const filas = (f: Raiz) => Array.from(raiz(f).querySelectorAll<HTMLElement>('tr.c-tabla__fila'));
  const celdas = (f: Raiz, fila: number) => Array.from(filas(f)[fila].querySelectorAll('td'));

  it('se crea y es un plural de artefactos', async () => {
    expect((await crear()).componentInstance).toBeInstanceOf(Artefactos);
  });

  it('es una tabla sin tarjeta ni título, con sus columnas', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mat-card')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-etiqueta-seccion')).toBeNull();
    expect(cabeceras(fixture)).toEqual(['', 'Id', 'Pantalla', 'Datos', 'Casos de uso']);
  });

  it('con la lista vacía no pinta nada', async () => {
    const fixture = await crear([]);
    expect(raiz(fixture).querySelector('mlt-tabla')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });

  it('pinta una fila por pantalla, con su id y su data-ask', async () => {
    const fixture = await crear();
    expect(filas(fixture).map((f) => f.id)).toEqual(['P-01', 'P-02']);
    expect(filas(fixture).map((f) => f.getAttribute('data-ask'))).toEqual(['pantalla P-01 · Mis cuentas', 'pantalla P-02 · Detalle']);
  });

  it('cada fila lleva el check de revisión, el código y el nombre', async () => {
    const fixture = await crear();
    const [check, codigo, nombre] = celdas(fixture, 0);
    expect(check.querySelector('mlt-revision-check')).not.toBeNull();
    expect(codigo.querySelector('mlt-pantalla mlt-ref [data-ref]')!.getAttribute('data-ref')).toBe('P-01');
    expect(nombre.textContent!.trim()).toBe('Mis cuentas');
  });

  it('los datos son chips resumidos de entidad', async () => {
    const fixture = await crear();
    const enlaces = [...celdas(fixture, 0)[3].querySelectorAll('mlt-entidad a')];
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['/entidades/Cuenta', '/entidades/Movimiento']);
    expect(celdas(fixture, 1)[3].querySelector('mlt-entidad')).toBeNull();
  });

  it('los casos de uso son referencias', async () => {
    const fixture = await crear();
    const refs = [...celdas(fixture, 0)[4].querySelectorAll('mlt-ref [data-ref]')];
    expect(refs.map((r) => r.getAttribute('data-ref'))).toEqual(['CU-01']);
    expect(celdas(fixture, 1)[4].querySelector('mlt-ref')).toBeNull();
  });
});
