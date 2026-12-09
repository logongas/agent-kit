import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { PosicionesService } from '../../../../core/vista/posiciones.service';
import { Diagrama } from '../../../../shared/ui/componentes/diagrama/diagrama';
import { DiagramaEstados } from './diagrama-estados';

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
      {
        nombre: 'Cuenta',
        campos: [
          { nombre: 'id', tipo: 'entero' },
          { nombre: 'estado', tipo: 'enum', valores: ['ABIERTA', 'CERRADA'] },
        ],
      },
      { nombre: 'Cliente', campos: [{ nombre: 'id', tipo: 'entero' }, { nombre: 'baja', tipo: 'booleano' }] },
      { nombre: 'Otra', campos: [{ nombre: 'id', tipo: 'entero' }] },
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
    { entidad: 'Cliente', transiciones: [{ desde: '[*]', hasta: 'ACTIVO' }, { desde: 'ACTIVO', hasta: 'BAJA' }] },
    { entidad: 'Vacia', transiciones: [] },
  ],
  casosUso: [],
  pantallas: { lista: [] },
};

describe('DiagramaEstados', () => {
  const m = new Especificacion(json);
  const posiciones = { posiciones: vi.fn<(clave: string) => null>(() => null), guardar: vi.fn() };

  beforeEach(async () => {
    posiciones.posiciones.mockClear();
    posiciones.guardar.mockClear();
    await TestBed.configureTestingModule({
      imports: [DiagramaEstados],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: PosicionesService, useValue: posiciones },
      ],
    }).compileComponents();
  });

  async function crear(entidad: string) {
    const fixture = TestBed.createComponent(DiagramaEstados);
    fixture.componentRef.setInput('entidad', entidad);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const caja = (f: { nativeElement: unknown }, id: string) => raiz(f).querySelector<HTMLElement>(`.c-diagrama__caja[data-id="${id}"]`)!;
  const lienzo = (f: ComponentFixture<unknown>): Diagrama => f.debugElement.query(By.directive(Diagrama)).componentInstance;

  it('se crea', async () => {
    const fixture = await crear('Cuenta');
    expect(fixture.componentInstance).toBeTruthy();
  });

  describe('con estados', () => {
    it('pinta un diagrama vertical con una caja por estado, el inicio y el fin', async () => {
      const fixture = await crear('Cuenta');
      const ids = [...raiz(fixture).querySelectorAll<HTMLElement>('.c-diagrama__caja')].map((c) => c.dataset['id']);
      expect(ids.sort()).toEqual(['ABIERTA', 'CERRADA', '__end', '__start']);
      expect(lienzo(fixture).vertical()).toBe(true);
      expect(lienzo(fixture).roots()).toEqual(['__start']);
    });

    it('el inicio y el fin son un punto con su data-ask, y solo el fin lleva halo', async () => {
      const fixture = await crear('Cuenta');
      const inicio = caja(fixture, '__start').querySelector('[data-ask]')!;
      const fin = caja(fixture, '__end').querySelector('[data-ask]')!;
      expect(inicio.getAttribute('data-ask')).toBe('estado inicial');
      expect(inicio.querySelector('mlt-punto')).not.toBeNull();
      expect(fin.getAttribute('data-ask')).toBe('estado final');
      expect(fin.querySelector('.c-punto--halo')).not.toBeNull();
      expect(inicio.querySelector('.c-punto--halo')).toBeNull();
    });

    it('cada estado es un chip en píldora con su nombre, en una caja con su data-ask', async () => {
      const fixture = await crear('Cuenta');
      const chip = caja(fixture, 'ABIERTA').querySelector('mlt-chip')!;
      expect(chip.textContent!.trim()).toBe('ABIERTA');
      expect(chip.querySelector('.c-chip--pildora')).not.toBeNull();
      expect(chip.closest('[data-ask]')!.getAttribute('data-ask')).toBe('estado ABIERTA');
    });

    it('el diagrama lleva data-ask con la entidad', async () => {
      const fixture = await crear('Cuenta');
      expect(raiz(fixture).querySelector('.c-diagrama')!.getAttribute('data-ask')).toBe('estados de Cuenta');
    });

    it('las etiquetas de las transiciones enseñan el texto y, si la hay, la guarda entre corchetes', async () => {
      const fixture = await crear('Cuenta');
      const etiquetas = [...raiz(fixture).querySelectorAll('.c-diagrama-estados__etiqueta')];
      const cerrar = etiquetas.find((e) => e.textContent!.includes('cerrar cuenta'))!;
      expect(cerrar.querySelector('.c-diagrama-estados__guarda')!.textContent).toBe('[saldo = 0]');
      const crearCuenta = etiquetas.find((e) => e.textContent!.includes('crear cuenta'))!;
      expect(crearCuenta.querySelector('.c-diagrama-estados__guarda')).toBeNull();
    });

    it('usa la clave estados/<entidad> para leer y guardar las posiciones', async () => {
      const fixture = await crear('Cuenta');
      expect(posiciones.posiciones).toHaveBeenCalledWith('estados/Cuenta');
      const nuevas = { ABIERTA: { x: 1, y: 2 } };
      lienzo(fixture).posicionesCambiadas.emit(nuevas);
      expect(posiciones.guardar).toHaveBeenCalledWith('estados/Cuenta', nuevas);
    });

    it('cada entidad usa su propia clave', async () => {
      await crear('Cliente');
      expect(posiciones.posiciones).toHaveBeenCalledWith('estados/Cliente');
    });
  });

  describe('campo de estado', () => {
    it('si la entidad tiene el enum con esos estados, dice dónde se guarda con un chip hacia la entidad', async () => {
      const fixture = await crear('Cuenta');
      const nota = raiz(fixture).querySelector('mlt-nota')!;
      expect(nota.textContent).toContain('Se guarda en el campo');
      const enlace = nota.querySelector('a')!;
      expect(nota.querySelector('mlt-campo .c-chip-resumido__texto')!.textContent).toBe('Cuenta.estado');
      expect(enlace.querySelector('mat-icon')!.textContent).toBe('arrow_forward');
      expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta?campo=estado');
      expect(enlace.getAttribute('data-ask')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-aviso')).toBeNull();
    });

    it('si no hay un enum con esos estados, avisa', async () => {
      const fixture = await crear('Cliente');
      const aviso = raiz(fixture).querySelector('mlt-aviso')!;
      expect(aviso.textContent).toContain('Cliente no tiene un campo enum con estos estados');
      expect(raiz(fixture).querySelector('mlt-nota')).toBeNull();
      expect(raiz(fixture).querySelector('.c-diagrama')).not.toBeNull();
    });
  });

  describe('sin estados', () => {
    it.each([
      ['una entidad que no tiene estados', 'Otra'],
      ['una entidad que no existe', 'Inventada'],
      ['unos estados sin transiciones', 'Vacia'],
    ])('con %s enseña la nota y ningún diagrama', async (_caso, entidad) => {
      const fixture = await crear(entidad);
      expect(raiz(fixture).querySelector('mlt-nota')!.textContent!.trim()).toBe('No hay entidades con estados.');
      expect(raiz(fixture).querySelector('mlt-diagrama')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-aviso')).toBeNull();
    });
  });
});
