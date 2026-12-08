import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { PeticionService } from '../../../../core/peticion/peticion.service';
import { PendienteService } from '../../../../core/revision/pendiente.service';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { PantallaPagina } from './pantalla-pagina';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `el artefacto ${k}`,
  fecha: () => '2026-12-01',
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
  datos: { entidades: [{ nombre: 'Cuenta', campos: [{ nombre: 'id', tipo: 'entero' }] }] },
  casosUso: [{ id: 'CU-01', nombre: 'Abrir cuenta', actor: 'Cliente', actores: ['Cliente'], pantallas: ['P-01'], pasos: [{ n: '1', texto: 'Entra', pantalla: 'P-01' }] }],
  pantallas: {
    lista: [
      { id: 'P-01', nombre: 'Mis cuentas', datos: ['Cuenta'], filas: [[[{ tipo: 'titulo', textos: ['Mis cuentas'] }]]] },
      { id: 'P-02', nombre: 'Detalle', filas: [[[{ tipo: 'titulo', textos: ['Detalle'] }]]] },
    ],
  },
};

const pendientesFalso = {
  enviado: () => false,
  decision: () => null,
  aviso: () => '',
  marcar: vi.fn(),
};

describe('PantallaPagina', () => {
  async function configurar(j: SpecJson = json) {
    const m = new Especificacion(j);
    await TestBed.configureTestingModule({
      imports: [PantallaPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: PendienteService, useValue: pendientesFalso },
        { provide: PeticionService, useValue: { enviar: vi.fn() } },
      ],
    }).compileComponents();
  }

  async function crear(id?: string) {
    const fixture = TestBed.createComponent(PantallaPagina);
    if (id !== undefined) fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const items = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll<HTMLElement>('mlt-vista-partida-item'));
  const activo = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-vista-partida-item--activo')?.getAttribute('data-key');
  const ficha = (f: { nativeElement: unknown }) => raiz(f).querySelector('mlt-pantalla');

  beforeEach(async () => {
    await configurar();
  });

  it('se crea con setInput(id, P-01)', async () => {
    const fixture = await crear('P-01');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('se crea sin id', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el h1 es «Pantallas»', async () => {
    const fixture = await crear('P-01');
    expect(raiz(fixture).querySelector('h1')!.textContent).toContain('Pantallas');
  });

  it('la lista pinta una pantalla por elemento, con su resumen de casos de uso', async () => {
    const fixture = await crear('P-01');
    const lista = items(fixture);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__titulo')!.textContent)).toEqual(['Mis cuentas', 'Detalle']);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__sub')!.textContent)).toEqual(['CU-01', 'ningún caso de uso']);
  });

  it('cada elemento lleva el chip del tipo con el id y el progreso', async () => {
    const fixture = await crear('P-01');
    const lista = items(fixture);
    expect(lista.map((i) => i.querySelector('mlt-chip-tipo')!.textContent!.trim())).toEqual(['P-01', 'P-02']);
    expect(lista.every((i) => i.querySelector('mlt-revision-progreso') !== null)).toBe(true);
  });

  it('los enlaces de la lista van a /pantallas/<id>', async () => {
    const fixture = await crear('P-01');
    expect(items(fixture).map((i) => i.querySelector('a')!.getAttribute('href'))).toEqual(['/pantallas/P-01', '/pantallas/P-02']);
  });

  it('con el id de la URL está activa esa pantalla y se pinta su ficha', async () => {
    const fixture = await crear('P-02');
    expect(activo(fixture)).toBe('P-02');
    expect(ficha(fixture)!.getAttribute('data-ask')).toBe('pantalla P-02 · Detalle');
  });

  it('sin id está activa la primera pantalla', async () => {
    const fixture = await crear();
    expect(activo(fixture)).toBe('P-01');
    expect(ficha(fixture)!.getAttribute('data-ask')).toBe('pantalla P-01 · Mis cuentas');
  });

  it('un id desconocido elige la primera pantalla', async () => {
    const fixture = await crear('P-99');
    expect(activo(fixture)).toBe('P-01');
  });

  it('al cambiar el id, la misma página cambia de pantalla', async () => {
    const fixture = await crear('P-01');
    fixture.componentRef.setInput('id', 'P-02');
    await fixture.whenStable();
    expect(activo(fixture)).toBe('P-02');
    expect(ficha(fixture)!.getAttribute('data-ask')).toBe('pantalla P-02 · Detalle');
  });

  it('el panel de la lista lleva data-ask', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('[data-ask="lista de pantallas"]')).not.toBeNull();
  });
});

describe('PantallaPagina sin pantallas', () => {
  it('pinta la nota «No hay nada que mostrar.» y ninguna ficha', async () => {
    const m = new Especificacion({ ...json, pantallas: { lista: [] }, casosUso: [] });
    await TestBed.configureTestingModule({
      imports: [PantallaPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: PendienteService, useValue: pendientesFalso },
        { provide: PeticionService, useValue: { enviar: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PantallaPagina);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mlt-pantalla')).toBeNull();
    expect(el.textContent).toContain('No hay nada que mostrar.');
  });
});
