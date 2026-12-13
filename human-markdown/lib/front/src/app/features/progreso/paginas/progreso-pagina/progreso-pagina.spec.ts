import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { GrupoContado, ProgresoService } from '../../../../core/revision/progreso.service';
import { Cuenta } from '../../../../core/revision/revision.service';
import { SpecService } from '../../../../core/spec/spec.service';
import { ProgresoPagina } from './progreso-pagina';

const cuenta = (parcial: Partial<Cuenta>): Cuenta => ({ ok: 0, cambio: 0, no: 0, total: 0, falta: 0, ...parcial });

const grupos: GrupoContado[] = [
  {
    nombre: 'Entidades',
    cuenta: cuenta({ ok: 1, no: 1, total: 2, falta: 1 }),
    tipos: [{ nombre: 'Entidades', vista: 'entidades', claves: [], cuenta: cuenta({ ok: 1, no: 1, total: 2, falta: 1 }) }],
  },
  {
    nombre: 'Pantallas',
    cuenta: cuenta({ no: 3, total: 3, falta: 3 }),
    tipos: [{ nombre: 'Pantallas', vista: 'pantallas', claves: [], cuenta: cuenta({ no: 3, total: 3, falta: 3 }) }],
  },
];

describe('ProgresoPagina', () => {
  const gruposSenal = signal<GrupoContado[]>(grupos);
  const total = signal<Cuenta>(cuenta({ ok: 1, no: 4, total: 5, falta: 4 }));

  beforeEach(async () => {
    gruposSenal.set(grupos);
    await TestBed.configureTestingModule({
      imports: [ProgresoPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m: { titulo: 'Banco' } } },
        { provide: ProgresoService, useValue: { grupos: gruposSenal, total } },
      ],
    }).compileComponents();
  });

  async function crear() {
    const fixture = TestBed.createComponent(ProgresoPagina);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el h1 es el título de la spec', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('h1')!.textContent).toContain('Banco');
  });

  it('pinta el total de lo revisado', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelectorAll('mlt-progreso-total').length).toBe(1);
  });

  it('con 2 grupos pinta 2 mlt-progreso-grupo', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelectorAll('mlt-progreso-grupo').length).toBe(2);
  });

  it('cada grupo lleva el nombre de su grupo como título', async () => {
    const fixture = await crear();
    const titulos = Array.from(raiz(fixture).querySelectorAll('mlt-progreso-grupo .c-tarjeta__titulo')).map((t) => t.textContent!.trim());
    expect(titulos).toEqual(['Entidades', 'Pantallas']);
  });

  it('sin grupos no pinta ninguna tarjeta de grupo', async () => {
    gruposSenal.set([]);
    const fixture = await crear();
    expect(raiz(fixture).querySelectorAll('mlt-progreso-grupo').length).toBe(0);
  });

  it('pinta un grupo más cuando el servicio lo añade', async () => {
    const fixture = await crear();
    gruposSenal.set([...grupos, { ...grupos[0], nombre: 'Reglas' }]);
    await fixture.whenStable();
    expect(raiz(fixture).querySelectorAll('mlt-progreso-grupo').length).toBe(3);
  });
});
