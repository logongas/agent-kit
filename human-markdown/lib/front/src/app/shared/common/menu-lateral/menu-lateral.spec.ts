import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { PendienteService } from '../../../core/revision/pendiente.service';
import { RevisionService } from '../../../core/revision/revision.service';
import { SpecService } from '../../../core/spec/spec.service';
import { MenuLateral } from './menu-lateral';
import { OPCIONES_MENU } from './opciones-menu';

describe('MenuLateral', () => {
  const m = {
    requisitos: [{ id: 'R-01' }, { id: 'R-02' }],
    actores: [{ nombre: 'Cliente' }],
    entidades: [],
    diagramas: { entidades: [], pantallas: [] },
    diagramasDe: () => [{}],
    pantallas: [],
    casos: [],
    reglas: [],
    estados: [],
  };
  const revisionFalsa = { progreso: () => ({ hechos: 1, total: 2 }) };
  const pendiente = { falta: signal(false), total: signal(0), hechos: signal(0) };

  beforeEach(async () => {
    pendiente.falta.set(false);
    pendiente.total.set(0);
    pendiente.hechos.set(0);
    await TestBed.configureTestingModule({
      imports: [MenuLateral],
      providers: [
        provideRouter([{ path: ':vista', children: [] }]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: PendienteService, useValue: pendiente },
      ],
    }).compileComponents();
  });

  async function crear(url?: string) {
    const fixture = TestBed.createComponent(MenuLateral);
    if (url) await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const opciones = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll<HTMLAnchorElement>('a[mat-list-item]'));
  const activadas = (f: { nativeElement: unknown }) => opciones(f).filter((a) => a.classList.contains('mdc-list-item--activated'));

  it('se crea', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta una opción por vista con su enlace', async () => {
    const fixture = await crear();
    expect(opciones(fixture).map((a) => a.getAttribute('href'))).toEqual(OPCIONES_MENU.map((o) => `/${o.id}`));
  });

  it('sin ruta activa no hay opción activada ni con la clase del menú', async () => {
    const fixture = await crear();
    expect(activadas(fixture)).toEqual([]);
    expect(raiz(fixture).querySelector('.c-menu-lateral__opcion--activa')).toBeNull();
  });

  it('marca la opción de la ruta actual con la clase propia y con [activated] de Material', async () => {
    const fixture = await crear('/requisitos');
    const activa = opciones(fixture).filter((a) => a.classList.contains('c-menu-lateral__opcion--activa'));
    expect(activa.map((a) => a.getAttribute('href'))).toEqual(['/requisitos']);
    expect(activadas(fixture).map((a) => a.getAttribute('href'))).toEqual(['/requisitos']);
  });

  it('al cambiar de ruta se mueve la opción activada', async () => {
    const fixture = await crear('/requisitos');
    await TestBed.inject(Router).navigateByUrl('/actores');
    await fixture.whenStable();
    expect(activadas(fixture).map((a) => a.getAttribute('href'))).toEqual(['/actores']);
    expect(opciones(fixture).filter((a) => a.classList.contains('c-menu-lateral__opcion--activa')).map((a) => a.getAttribute('href'))).toEqual(['/actores']);
  });

  it('agrupa las opciones bajo sus títulos', async () => {
    const fixture = await crear();
    const titulos = Array.from(raiz(fixture).querySelectorAll('.c-menu-lateral__grupo'), (h) => h.textContent);
    expect(titulos).toEqual(['General', 'Datos', 'Interfaz', 'Comportamiento']);
  });

  it('cada opción que se revisa lleva un solo contador: su progreso', async () => {
    const fixture = await crear();
    const meta = (id: string) => opciones(fixture).find((a) => a.getAttribute('href') === `/${id}`)!.querySelector('.c-menu-lateral__meta')!;
    expect(meta('requisitos').textContent!.trim()).toBe('1/2');
    expect(meta('progreso').textContent!.trim()).toBe('');
  });

  it('avisa en Pendiente de cuántos quedan por decidir, y no avisa si no queda ninguno', async () => {
    const fixture = await crear();
    const aviso = () => raiz(fixture).querySelector('.c-menu-lateral__aviso');
    expect(aviso()).toBeNull();
    pendiente.total.set(3);
    pendiente.hechos.set(1);
    pendiente.falta.set(true);
    await fixture.whenStable();
    expect(aviso()!.textContent).toBe('2');
  });
});
