import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Actor, Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Actores } from './actores';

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
    { nombre: 'Cliente', icono: 'persona', identifica: 'su DNI' },
    { nombre: 'Gestor', icono: 'persona' },
  ],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [
    { id: 'CU-01', nombre: 'Consultar mis cuentas', actor: 'Cliente', actores: ['Cliente'], pantallas: [], pasos: [] },
    { id: 'CU-02', nombre: 'Abrir cuenta', actor: 'Cliente', actores: ['Cliente'], pantallas: [], pasos: [] },
  ],
  pantallas: { lista: [] },
};

describe('Actores', () => {
  const m = new Especificacion(json);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Actores],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(actores: readonly Actor[] = m.actores) {
    const fixture = TestBed.createComponent(Actores);
    fixture.componentRef.setInput('artefactos', actores);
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
    expect(cabeceras(fixture)).toEqual(['', 'Actor', 'Cómo se identifica', 'Casos de uso']);
  });

  it('con la lista vacía no pinta nada', async () => {
    const fixture = await crear([]);
    expect(raiz(fixture).querySelector('mlt-tabla')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });

  it('pinta una fila por actor, con su data-ask', async () => {
    const fixture = await crear();
    expect(filas(fixture).map((f) => f.getAttribute('data-ask'))).toEqual(['actor Cliente', 'actor Gestor']);
  });

  it('cada fila lleva el check, el chip que lleva al actor y cómo se identifica', async () => {
    const fixture = await crear();
    const [check, nombre, identifica] = celdas(fixture, 0);
    expect(check.querySelector('mlt-revision-check')).not.toBeNull();
    const enlace = nombre.querySelector('mlt-actor a')!;
    expect(enlace.getAttribute('href')).toBe('/actores/Cliente');
    expect(enlace.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Cliente');
    expect(identifica.textContent!.trim()).toBe('su DNI');
    expect(celdas(fixture, 1)[2].textContent!.trim()).toBe('');
  });

  it('pinta una referencia por caso de uso, y ninguna si no tiene', async () => {
    const fixture = await crear();
    expect(referencias(celdas(fixture, 0)[3])).toEqual(['CU-01', 'CU-02']);
    expect(referencias(celdas(fixture, 1)[3])).toEqual([]);
  });
});
