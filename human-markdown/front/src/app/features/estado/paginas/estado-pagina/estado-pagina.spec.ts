import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { PosicionesService } from '../../../../core/vista/posiciones.service';
import { EstadoPagina } from './estado-pagina';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: {
    entidades: [
      { nombre: 'Cuenta', campos: [{ nombre: 'estado', tipo: 'enum', valores: ['ABIERTA', 'CERRADA'] }] },
      { nombre: 'Cliente', campos: [{ nombre: 'id', tipo: 'entero' }] },
    ],
  },
  estados: [
    {
      entidad: 'Cuenta',
      transiciones: [
        { desde: '[*]', hasta: 'ABIERTA', etiqueta: 'crear cuenta' },
        { desde: 'ABIERTA', hasta: 'CERRADA', etiqueta: 'cerrar cuenta', guarda: 'saldo = 0' },
        { desde: 'CERRADA', hasta: '[*]' },
      ],
    },
    { entidad: 'Cliente', transiciones: [{ desde: '[*]', hasta: 'ACTIVO' }] },
  ],
  casosUso: [],
  pantallas: { lista: [] },
};

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => k,
  fecha: () => '',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

describe('EstadoPagina', () => {
  const m = new Especificacion(json);
  const posiciones = {
    posiciones: vi.fn<(clave: string) => null>(() => null),
    personalizada: vi.fn(() => false),
    guardar: vi.fn(),
    automatica: vi.fn(),
  };

  async function configurar(modelo: Especificacion) {
    await TestBed.configureTestingModule({
      imports: [EstadoPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m: modelo, modelo: signal(modelo) } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: PosicionesService, useValue: posiciones },
      ],
    }).compileComponents();
  }

  beforeEach(async () => {
    posiciones.posiciones.mockClear();
    posiciones.personalizada.mockReset();
    posiciones.personalizada.mockReturnValue(false);
    await configurar(m);
  });

  async function crear(entidad?: string) {
    const fixture = TestBed.createComponent(EstadoPagina);
    if (entidad !== undefined) fixture.componentRef.setInput('entidad', entidad);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const items = (f: ComponentFixture<unknown>) => [...raiz(f).querySelectorAll<HTMLAnchorElement>('a.c-vista-partida-item')];
  const activo = (f: ComponentFixture<unknown>) => items(f).filter((a) => a.classList.contains('c-vista-partida-item--activo')).map((a) => a.dataset['key']);

  it('se crea', async () => {
    const fixture = await crear('Cuenta');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta un elemento de la lista por entidad con título, resumen y enlace', async () => {
    const fixture = await crear();
    expect(items(fixture).map((a) => a.dataset['key'])).toEqual(['Cuenta', 'Cliente']);
    expect(items(fixture).map((a) => a.querySelector('.c-vista-partida-item__titulo')!.textContent)).toEqual(['Estados de Cuenta', 'Estados de Cliente']);
    expect(items(fixture)[0].querySelector('.c-vista-partida-item__sub')!.textContent).toBe('2 estados · 3 cambios');
    expect(items(fixture)[1].querySelector('.c-vista-partida-item__sub')!.textContent).toBe('1 estado · 1 cambio');
    expect(items(fixture).map((a) => a.getAttribute('href'))).toEqual(['/estados/Cuenta', '/estados/Cliente']);
  });

  it('pone los data-ask de la lista y los elementos', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('.l-vista-partida__area-lista')!.getAttribute('data-ask')).toBe('lista de diagramas de estados');
    expect(items(fixture)[0].getAttribute('data-ask')).toBe('estados de Cuenta');
  });

  it('sin parámetro elige la primera entidad', async () => {
    const fixture = await crear();
    expect(activo(fixture)).toEqual(['Cuenta']);
    expect(raiz(fixture).querySelector('mlt-cabecera-panel')!.textContent).toContain('Estados de Cuenta');
    expect(raiz(fixture).querySelector('mlt-diagrama-estados')).not.toBeNull();
  });

  it('con una entidad elige la suya', async () => {
    const fixture = await crear('Cliente');
    expect(activo(fixture)).toEqual(['Cliente']);
    expect(raiz(fixture).querySelector('mlt-cabecera-panel')!.textContent).toContain('Estados de Cliente');
  });

  it('con una entidad desconocida elige la primera', async () => {
    expect(activo(await crear('Nada'))).toEqual(['Cuenta']);
  });

  it('al cambiar la entidad se reutiliza la página y cambia el diagrama', async () => {
    const fixture = await crear('Cuenta');
    fixture.componentRef.setInput('entidad', 'Cliente');
    await fixture.whenStable();
    expect(activo(fixture)).toEqual(['Cliente']);
    expect(raiz(fixture).querySelector('mlt-diagrama-estados')!.textContent).toContain('ACTIVO');
  });

  it('el botón de colocación automática y el diagrama usan la clave de posiciones de la entidad', async () => {
    await crear('Cuenta');
    expect(posiciones.personalizada).toHaveBeenCalledWith('estados/Cuenta');
    expect(posiciones.posiciones).toHaveBeenCalledWith('estados/Cuenta');
  });

  it('la colocación automática se ve solo si hay posiciones personalizadas', async () => {
    const sin = await crear('Cuenta');
    expect(raiz(sin).querySelector<HTMLElement>('mlt-colocacion-automatica')!.hidden).toBe(true);
    posiciones.personalizada.mockReturnValue(true);
    const con = await crear('Cuenta');
    expect(raiz(con).querySelector<HTMLElement>('mlt-colocacion-automatica')!.hidden).toBe(false);
  });

  it('sin entidades con estados enseña «No hay entidades con estados.»', async () => {
    TestBed.resetTestingModule();
    await configurar(new Especificacion({ ...json, estados: [] }));
    const fixture = await crear();
    expect(items(fixture)).toHaveLength(0);
    expect(raiz(fixture).querySelector('mlt-diagrama-estados')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-nota')!.textContent).toContain('No hay entidades con estados.');
  });
});
