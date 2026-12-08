import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { EntidadPagina } from './entidad-pagina';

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
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'titular', tipo: 'texto' }],
        relaciones: [{ verbo: 'tiene', cardinalidad: '0..N', destino: 'Movimiento' }],
        operaciones: [{ nombre: 'Crear', actor: 'Cliente', actores: ['Cliente'] }],
      },
      { nombre: 'Movimiento', campos: [{ nombre: 'importe', tipo: 'decimal' }] },
    ],
  },
  casosUso: [],
  pantallas: { lista: [] },
};

describe('EntidadPagina', () => {
  async function configurar(j: SpecJson = json) {
    const m = new Especificacion(j);
    await TestBed.configureTestingModule({
      imports: [EntidadPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  }

  async function crear(nombre?: string) {
    const fixture = TestBed.createComponent(EntidadPagina);
    if (nombre !== undefined) fixture.componentRef.setInput('nombre', nombre);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const items = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll<HTMLElement>('mlt-vista-partida-item'));
  const activo = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-vista-partida-item--activo')?.getAttribute('data-key');
  const ficha = (f: { nativeElement: unknown }) => raiz(f).querySelector('mlt-entidad');

  beforeEach(async () => {
    await configurar();
  });

  it('se crea con setInput(nombre, Cuenta)', async () => {
    const fixture = await crear('Cuenta');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('se crea sin nombre', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el h1 es «Entidades»', async () => {
    const fixture = await crear('Cuenta');
    expect(raiz(fixture).querySelector('h1')!.textContent).toContain('Entidades');
  });

  it('la lista pinta una entidad por elemento, con su resumen', async () => {
    const fixture = await crear('Cuenta');
    const lista = items(fixture);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__titulo')!.textContent)).toEqual(['Cuenta', 'Movimiento']);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__sub')!.textContent)).toEqual(['2 campos · 1 operación', '1 campo · 0 operaciones']);
  });

  it('los enlaces de la lista van a /entidades/<nombre>', async () => {
    const fixture = await crear('Cuenta');
    expect(items(fixture).map((i) => i.querySelector('a')!.getAttribute('href'))).toEqual(['/entidades/Cuenta', '/entidades/Movimiento']);
  });

  it('cada elemento lleva el progreso de su entidad', async () => {
    const fixture = await crear('Cuenta');
    expect(items(fixture).every((i) => i.querySelector('mlt-revision-progreso') !== null)).toBe(true);
  });

  it('con el nombre de la URL está activa esa entidad y se pinta su ficha', async () => {
    const fixture = await crear('Movimiento');
    expect(activo(fixture)).toBe('Movimiento');
    expect(ficha(fixture)).not.toBeNull();
    expect(ficha(fixture)!.textContent).toContain('importe');
  });

  it('sin nombre está activa la primera entidad', async () => {
    const fixture = await crear();
    expect(activo(fixture)).toBe('Cuenta');
    expect(ficha(fixture)!.textContent).toContain('titular');
  });

  it('un nombre desconocido elige la primera entidad', async () => {
    const fixture = await crear('Nada');
    expect(activo(fixture)).toBe('Cuenta');
  });

  it('al cambiar el nombre, la misma página cambia de entidad', async () => {
    const fixture = await crear('Cuenta');
    fixture.componentRef.setInput('nombre', 'Movimiento');
    await fixture.whenStable();
    expect(activo(fixture)).toBe('Movimiento');
    expect(ficha(fixture)!.textContent).toContain('importe');
  });

  it('el panel de la lista lleva data-ask', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('[data-ask="lista de entidades"]')).not.toBeNull();
  });
});

describe('EntidadPagina sin entidades', () => {
  it('pinta la nota «No hay nada que mostrar.» y ninguna ficha', async () => {
    const m = new Especificacion({ ...json, datos: { entidades: [] } });
    await TestBed.configureTestingModule({
      imports: [EntidadPagina],
      providers: [provideRouter([]), { provide: SpecService, useValue: { m } }, { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntidadPagina);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mlt-entidad')).toBeNull();
    expect(el.textContent).toContain('No hay nada que mostrar.');
  });
});
