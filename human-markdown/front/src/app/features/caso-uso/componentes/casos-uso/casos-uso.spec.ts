import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { CasoUso, Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { CasosUso } from './casos-uso';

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
  actores: [
    { nombre: 'Cliente', icono: 'persona' },
    { nombre: 'Gestor', icono: 'persona' },
  ],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [
    { id: 'CU-01', nombre: 'Consultar mis cuentas', actor: 'Cliente', actores: ['Cliente'], requisitos: ['R-01', 'R-02'], pantallas: [], pasos: [] },
    { id: 'CU-02', nombre: 'Abrir cuenta', actor: 'Cliente, Gestor', actores: ['Cliente', 'Gestor'], pantallas: [], pasos: [] },
  ],
  pantallas: { lista: [] },
};

describe('CasosUso', () => {
  const m = new Especificacion(json);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CasosUso],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(casos: readonly CasoUso[] = m.casos) {
    const fixture = TestBed.createComponent(CasosUso);
    fixture.componentRef.setInput('artefactos', casos);
    await fixture.whenStable();
    return fixture;
  }

  type Raiz = { nativeElement: unknown };
  const raiz = (f: Raiz) => f.nativeElement as HTMLElement;
  const cabeceras = (f: Raiz) => Array.from(raiz(f).querySelectorAll('th')).map((th) => th.textContent!.trim());
  const filas = (f: Raiz) => Array.from(raiz(f).querySelectorAll<HTMLElement>('tr.c-tabla__fila'));
  const celdas = (f: Raiz, fila: number) => Array.from(filas(f)[fila].querySelectorAll('td'));
  const referencias = (celda: Element) => Array.from(celda.querySelectorAll('mlt-ref [data-ref]')).map((r) => r.getAttribute('data-ref'));

  it('se crea y es un plural de artefactos', async () => {
    expect((await crear()).componentInstance).toBeInstanceOf(Artefactos);
  });

  it('es una tabla sin tarjeta ni título, con sus columnas', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mat-card')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-etiqueta-seccion')).toBeNull();
    expect(cabeceras(fixture)).toEqual(['', 'Id', 'Caso de uso', 'Actor', 'Requisitos']);
  });

  it('con la lista vacía no pinta nada', async () => {
    const fixture = await crear([]);
    expect(raiz(fixture).querySelector('mlt-tabla')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });

  it('pinta una fila por caso, con su id para el flash y su data-ask', async () => {
    const fixture = await crear();
    expect(filas(fixture).map((f) => f.getAttribute('id'))).toEqual(['CU-01', 'CU-02']);
    expect(filas(fixture).map((f) => f.getAttribute('data-ask'))).toEqual([
      'caso de uso CU-01 · Consultar mis cuentas',
      'caso de uso CU-02 · Abrir cuenta',
    ]);
  });

  it('cada fila lleva el check, el código y el nombre', async () => {
    const fixture = await crear();
    const [check, codigo, nombre] = celdas(fixture, 0);
    expect(check.querySelector('mlt-revision-check')).not.toBeNull();
    expect(referencias(codigo)).toEqual(['CU-01']);
    expect(codigo.querySelector('mlt-caso-uso')!.getAttribute('id')).toBeNull();
    expect(nombre.textContent!.trim()).toBe('Consultar mis cuentas');
  });

  it('la columna «Actor» lleva un chip por actor que lleva a él', async () => {
    const fixture = await crear();
    const enlaces = (fila: number) => Array.from(celdas(fixture, fila)[3].querySelectorAll('mlt-actor a')).map((a) => a.getAttribute('href'));
    expect(enlaces(0)).toEqual(['/actores/Cliente']);
    expect(enlaces(1)).toEqual(['/actores/Cliente', '/actores/Gestor']);
  });

  it('pinta una referencia por requisito, y ninguna si no tiene', async () => {
    const fixture = await crear();
    expect(referencias(celdas(fixture, 0)[4])).toEqual(['R-01', 'R-02']);
    expect(referencias(celdas(fixture, 1)[4])).toEqual([]);
  });
});
