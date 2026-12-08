import { describe, expect, it } from 'vitest';
import { resolverActores } from './actores.js';

const ACTORES = [
  'Cliente particular',
  'Cliente empresa',
  'Empleado de atención',
  'VISA',
];

describe('resolverActores', () => {
  it('el nombre entero vale por ese actor', () => {
    expect(resolverActores('Cliente empresa', ACTORES)).toEqual({
      actores: ['Cliente empresa'],
      noExisten: [],
    });
  });

  it('la primera palabra vale por todos los que empiezan por ella', () => {
    expect(resolverActores('Cliente', ACTORES)).toEqual({
      actores: ['Cliente particular', 'Cliente empresa'],
      noExisten: [],
    });
  });

  it('las primeras palabras tienen que ser enteras', () => {
    expect(resolverActores('Empleado de', ACTORES).actores).toEqual([
      'Empleado de atención',
    ]);
    expect(resolverActores('Clien', ACTORES)).toEqual({
      actores: [],
      noExisten: ['Clien'],
    });
  });

  it('varios separados por comas, en el orden de la declaración', () => {
    expect(resolverActores('VISA, Empleado', ACTORES)).toEqual({
      actores: ['Empleado de atención', 'VISA'],
      noExisten: [],
    });
  });

  it('no cuentan las mayúsculas ni las tildes, y devuelve el nombre declarado', () => {
    expect(
      resolverActores('visa, EMPLEADO DE ATENCION, clíente EMPRESA', ACTORES),
    ).toEqual({
      actores: ['Cliente empresa', 'Empleado de atención', 'VISA'],
      noExisten: [],
    });
  });

  it('no repite un actor que encaja con varios trozos', () => {
    expect(
      resolverActores('Cliente particular, Cliente, cliente', ACTORES).actores,
    ).toEqual(['Cliente particular', 'Cliente empresa']);
  });

  it('da los trozos que no encajan con ninguno, tal como están escritos', () => {
    expect(resolverActores('Fantasma, VISA,  El Sistema ', ACTORES)).toEqual({
      actores: ['VISA'],
      noExisten: ['Fantasma', 'El Sistema'],
    });
  });

  it('un trozo vacío no encaja con ninguno', () => {
    expect(resolverActores('VISA,', ACTORES).noExisten).toEqual(['']);
    expect(resolverActores('', ACTORES)).toEqual({
      actores: [],
      noExisten: [''],
    });
  });
});
