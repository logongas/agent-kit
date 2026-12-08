import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { ActorPagina } from './actor-pagina';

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
  actores: [
    { nombre: 'Cliente', icono: 'persona' },
    { nombre: 'Gestor', icono: 'persona' },
    { nombre: 'Pasarela', icono: 'sistema', externo: true },
  ],
  requisitos: [],
  datos: { entidades: [{ nombre: 'Cuenta', campos: [{ nombre: 'titular', tipo: 'texto' }], operaciones: [{ nombre: 'Crear', actor: 'Gestor', actores: ['Gestor'] }] }] },
  casosUso: [{ id: 'CU-01', nombre: 'Abrir cuenta', actor: 'Cliente', actores: ['Cliente'], pantallas: [], pasos: [{ n: '1', texto: 'Pide una cuenta' }] }],
  pantallas: { lista: [] },
};

describe('ActorPagina', () => {
  async function configurar(j: SpecJson = json) {
    const m = new Especificacion(j);
    await TestBed.configureTestingModule({
      imports: [ActorPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  }

  async function crear(nombre?: string) {
    const fixture = TestBed.createComponent(ActorPagina);
    if (nombre !== undefined) fixture.componentRef.setInput('nombre', nombre);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const items = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll<HTMLElement>('mlt-vista-partida-item'));
  const activo = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-vista-partida-item--activo')?.getAttribute('data-key');
  const ficha = (f: { nativeElement: unknown }) => raiz(f).querySelector('mlt-actor h2')?.textContent?.trim();

  beforeEach(async () => {
    await configurar();
  });

  it('se crea con un nombre', async () => {
    const fixture = await crear('Gestor');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('se crea sin nombre', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el h1 es «Actores»', async () => {
    const fixture = await crear('Gestor');
    expect(raiz(fixture).querySelector('h1')!.textContent).toContain('Actores');
  });

  it('la lista pinta un elemento por actor, con su resumen', async () => {
    const fixture = await crear('Gestor');
    const lista = items(fixture);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__titulo')!.textContent)).toEqual(['Cliente', 'Gestor', 'Pasarela']);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__sub')!.textContent)).toEqual(['1 caso de uso', '1 operación', 'sin casos de uso']);
  });

  it('los enlaces de la lista van a /actores/<nombre>', async () => {
    const fixture = await crear('Gestor');
    expect(items(fixture).map((i) => i.querySelector('a')!.getAttribute('href'))).toEqual(['/actores/Cliente', '/actores/Gestor', '/actores/Pasarela']);
  });

  it('cada elemento lleva el progreso de su actor', async () => {
    const fixture = await crear('Gestor');
    expect(items(fixture).every((i) => i.querySelector('mlt-revision-progreso') !== null)).toBe(true);
  });

  it('sin nombre está activo el primer actor y pinta su ficha', async () => {
    const fixture = await crear();
    expect(activo(fixture)).toBe('Cliente');
    expect(ficha(fixture)).toBe('Cliente');
  });

  it('con el nombre de la URL está activo ese actor', async () => {
    const fixture = await crear('Pasarela');
    expect(activo(fixture)).toBe('Pasarela');
    expect(ficha(fixture)).toBe('Pasarela');
  });

  it('un nombre desconocido elige el primer actor', async () => {
    const fixture = await crear('Nadie');
    expect(activo(fixture)).toBe('Cliente');
    expect(ficha(fixture)).toBe('Cliente');
  });

  it('al cambiar el nombre, la misma página cambia de actor', async () => {
    const fixture = await crear('Cliente');
    fixture.componentRef.setInput('nombre', 'Gestor');
    await fixture.whenStable();
    expect(activo(fixture)).toBe('Gestor');
    expect(ficha(fixture)).toBe('Gestor');
  });

  it('el panel de la lista lleva data-ask', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('[data-ask="lista de actores"]')).not.toBeNull();
  });
});

describe('ActorPagina sin actores', () => {
  it('pinta la nota «No hay nada que mostrar.» y ninguna ficha', async () => {
    const m = new Especificacion({ ...json, actores: [], casosUso: [], datos: { entidades: [] } });
    await TestBed.configureTestingModule({
      imports: [ActorPagina],
      providers: [provideRouter([]), { provide: SpecService, useValue: { m } }, { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ActorPagina);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mlt-actor')).toBeNull();
    expect(el.textContent).toContain('No hay nada que mostrar.');
  });
});
