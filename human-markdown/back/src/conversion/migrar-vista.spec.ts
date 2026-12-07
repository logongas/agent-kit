import { describe, expect, it } from 'vitest';
import { migrarVista } from './migrar-vista.js';
import type { SpecVista } from './spec.model.js';

describe('migrarVista', () => {
  it('sin vista devuelve undefined', () => {
    expect(migrarVista(undefined)).toBeUndefined();
  });

  it('una vista vacía queda vacía', () => {
    expect(migrarVista({})).toEqual({});
  });

  it('posiciones: datos pasa a diagramas-entidades, con y sin diagrama', () => {
    const vista: SpecVista = {
      posiciones: {
        datos: { Cuenta: { x: 1, y: 2 } },
        'datos/Cuentas y transferencias': { Cliente: { x: 3, y: 4 } },
      },
    };
    expect(migrarVista(vista)).toEqual({
      posiciones: {
        'diagramas-entidades': { Cuenta: { x: 1, y: 2 } },
        'diagramas-entidades/Cuentas y transferencias': {
          Cliente: { x: 3, y: 4 },
        },
      },
    });
  });

  it('posiciones: pantallas y pantallas-wf pasan a diagramas-pantallas, con y sin diagrama', () => {
    const vista: SpecVista = {
      posiciones: {
        pantallas: { 'P-01': { x: 1, y: 1 } },
        'pantallas/Cuentas': { 'P-02': { x: 2, y: 2 } },
        'pantallas-wf': { 'P-03': { x: 3, y: 3 } },
        'pantallas-wf/Cuentas': { 'P-04': { x: 4, y: 4 } },
      },
    };
    expect(migrarVista(vista)?.posiciones).toEqual({
      'diagramas-pantallas': { 'P-03': { x: 3, y: 3 } },
      'diagramas-pantallas/Cuentas': { 'P-04': { x: 4, y: 4 } },
    });
  });

  it('posiciones: si dos claves antiguas dan la misma nueva, queda una sola', () => {
    const vista: SpecVista = {
      posiciones: {
        pantallas: { 'P-01': { x: 1, y: 1 } },
        'pantallas-wf': { 'P-02': { x: 2, y: 2 } },
      },
    };
    expect(Object.keys(migrarVista(vista)?.posiciones ?? {})).toEqual([
      'diagramas-pantallas',
    ]);
  });

  it('posiciones: las claves ya nuevas no cambian', () => {
    const vista: SpecVista = {
      posiciones: {
        'diagramas-entidades': { Cuenta: { x: 1, y: 2 } },
        'diagramas-pantallas/Cuentas': { 'P-01': { x: 3, y: 4 } },
      },
    };
    expect(migrarVista(vista)).toEqual(vista);
  });

  it('posiciones: no renombra claves que solo empiezan igual (datosX, pantallasX)', () => {
    const vista: SpecVista = {
      posiciones: {
        datosX: { a: { x: 1, y: 1 } },
        pantallasX: { b: { x: 2, y: 2 } },
        'mis-datos': { c: { x: 3, y: 3 } },
      },
    };
    expect(migrarVista(vista)).toEqual(vista);
  });

  it('revisado: diagrama:datos pasa a diagrama:entidades, con y sin diagrama', () => {
    const marca = { huella: 'abc', fecha: '2026-01-01' };
    const vista = {
      revisado: {
        'diagrama:datos': marca,
        'diagrama:datos/Cuentas y transferencias': marca,
      },
    } as unknown as SpecVista;
    expect(migrarVista(vista)?.revisado).toEqual({
      'diagrama:entidades': marca,
      'diagrama:entidades/Cuentas y transferencias': marca,
    });
  });

  it('revisado: el resto de claves (R-01, diagrama:pantallas, diagrama:datosX) no cambia', () => {
    const marca = { huella: 'abc', fecha: '2026-01-01' };
    const vista = {
      revisado: {
        'R-01': marca,
        'diagrama:pantallas/Cuentas': marca,
        'diagrama:datosX': marca,
      },
    } as unknown as SpecVista;
    expect(migrarVista(vista)).toEqual(vista);
  });

  it('solo cambia las claves: los valores y pendiente quedan como estaban', () => {
    const marca = { huella: 'abc', fecha: '2026-01-01' };
    const vista = {
      posiciones: { datos: { Cuenta: { x: 10, y: 20 } } },
      revisado: { 'diagrama:datos': marca },
      pendiente: {
        'Q-01': { huella: 'abc', decision: 'respondido', texto: 'sí' },
      },
    } as unknown as SpecVista;
    const migrada = migrarVista(vista);
    expect(migrada?.posiciones?.['diagramas-entidades']).toEqual({
      Cuenta: { x: 10, y: 20 },
    });
    expect(migrada?.revisado?.['diagrama:entidades']).toEqual(marca);
    expect(migrada?.pendiente).toEqual(vista.pendiente);
  });

  it('conserva el orden de las claves', () => {
    const vista: SpecVista = {
      posiciones: {
        'pantallas-wf': { a: { x: 1, y: 1 } },
        datos: { b: { x: 2, y: 2 } },
        'diagramas-entidades/X': { c: { x: 3, y: 3 } },
      },
    };
    expect(Object.keys(migrarVista(vista)?.posiciones ?? {})).toEqual([
      'diagramas-pantallas',
      'diagramas-entidades',
      'diagramas-entidades/X',
    ]);
  });

  it('no muta la vista que recibe y devuelve otro objeto', () => {
    const vista: SpecVista = {
      posiciones: { datos: { Cuenta: { x: 1, y: 2 } } },
    };
    const copia = structuredClone(vista);
    const migrada = migrarVista(vista);
    expect(vista).toEqual(copia);
    expect(migrada).not.toBe(vista);
  });

  it('migrar dos veces da lo mismo que migrar una', () => {
    const vista: SpecVista = {
      posiciones: {
        datos: { a: { x: 1, y: 1 } },
        'pantallas-wf/Z': { b: { x: 2, y: 2 } },
      },
    };
    const una = migrarVista(vista);
    expect(migrarVista(una)).toEqual(una);
  });
});
