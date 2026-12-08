import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Entidad, Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Entidades } from './entidades';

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
      {
        nombre: 'Cuenta',
        descripcion: 'Una **cuenta** del banco',
        campos: [
          { nombre: 'titular', tipo: 'texto' },
          { nombre: 'saldo', tipo: 'decimal' },
        ],
        relaciones: [{ verbo: 'tiene', cardinalidad: '0..N', destino: 'Movimiento' }],
        operaciones: [{ nombre: 'Cerrar', actor: 'Gestor', actores: ['Gestor'] }],
      },
      { nombre: 'Movimiento', campos: [{ nombre: 'importe', tipo: 'decimal' }] },
    ],
  },
  casosUso: [],
  pantallas: { lista: [] },
};

describe('Entidades', () => {
  const m = new Especificacion(json);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Entidades],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(entidades: readonly Entidad[] = m.entidades) {
    const fixture = TestBed.createComponent(Entidades);
    fixture.componentRef.setInput('artefactos', entidades);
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
    expect(cabeceras(fixture)).toEqual(['', 'Entidad', 'Descripción', 'Campos', 'Operaciones']);
  });

  it('con la lista vacía no pinta nada', async () => {
    const fixture = await crear([]);
    expect(raiz(fixture).querySelector('mlt-tabla')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });

  it('pinta una fila por entidad, con su data-ask', async () => {
    const fixture = await crear();
    expect(filas(fixture).map((f) => f.getAttribute('data-ask'))).toEqual(['entidad Cuenta', 'entidad Movimiento']);
  });

  it('cada fila lleva el check de revisión y el chip que lleva a la entidad', async () => {
    const fixture = await crear();
    expect(celdas(fixture, 0)[0].querySelector('mlt-revision-check')).not.toBeNull();
    const enlace = celdas(fixture, 0)[1].querySelector('mlt-entidad a')!;
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
    expect(enlace.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Cuenta');
  });

  it('pinta la descripción con su formato', async () => {
    const fixture = await crear();
    const celda = celdas(fixture, 0)[2];
    expect(celda.textContent!.trim()).toBe('Una cuenta del banco');
    expect(celda.querySelector('strong')!.textContent).toBe('cuenta');
  });

  it('cuenta los campos y las operaciones, con las cuatro básicas de toda entidad', async () => {
    const fixture = await crear();
    const numeros = (fila: number) => celdas(fixture, fila).slice(3).map((c) => c.textContent!.trim());
    expect(numeros(0)).toEqual(['2', '5']);
    expect(numeros(1)).toEqual(['1', '4']);
  });
});
