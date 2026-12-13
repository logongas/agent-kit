import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Test } from '@nestjs/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { ConversionModule } from './conversion.module.js';
import { SpecValidatorService } from './spec-validator.service.js';

const FIXTURE = resolve(
  import.meta.dirname,
  '..',
  '..',
  'test',
  'fixtures',
  'banco-cuentas',
  'spec.json',
);

describe('SpecValidatorService', () => {
  let validador: SpecValidatorService;
  let original: string;

  /** Copia profunda del spec.json del caso de oro. */
  const spec = () => JSON.parse(original) as Record<string, any>;

  beforeAll(() => {
    validador = new SpecValidatorService();
    original = readFileSync(FIXTURE, 'utf8');
  });

  it('el spec.json de banco-cuentas valida sin errores', () => {
    expect(validador.validar(spec())).toEqual([]);
  });

  it('el spec.json de banco-cuentas no lleva la clave $schema', () => {
    expect(spec()).not.toHaveProperty('$schema');
  });

  it('una clave obligatoria que falta da un error con su ruta', () => {
    const json = spec();
    delete json.titulo;
    expect(validador.validar(json)).toEqual([
      'titulo: falta la clave obligatoria',
    ]);
  });

  it('una clave obligatoria que falta en un nivel interior da la ruta completa', () => {
    const json = spec();
    delete json.meta.proyecto;
    expect(validador.validar(json)).toEqual([
      'meta/proyecto: falta la clave obligatoria',
    ]);
  });

  it('una clave desconocida da un error con su ruta', () => {
    const json = spec();
    json.inventada = 1;
    json.datos.entidades[0].extra = true;
    const errores = validador.validar(json);
    expect(errores).toContain('inventada: clave desconocida');
    expect(errores).toContain('datos/entidades/0/extra: clave desconocida');
  });

  it('una clave desconocida en una regla (unevaluatedProperties) da su ruta', () => {
    const json = spec();
    const entidad = json.datos.entidades.find(
      (e: any) => e.restricciones?.length,
    );
    entidad.restricciones[0].invento = 'x';
    const i = json.datos.entidades.indexOf(entidad);
    expect(validador.validar(json)).toContain(
      `datos/entidades/${i}/restricciones/0/invento: clave desconocida`,
    );
  });

  it('una fecha mal en vista.revisado da un error con su ruta', () => {
    const json = spec();
    json.vista = {
      revisado: { 'R-01': { huella: 'abcdef01', fecha: '2026-13-45' } },
    };
    expect(validador.validar(json)).toEqual([
      'vista/revisado/R-01/fecha: no cumple el formato date (AAAA-MM-DD)',
    ]);
  });

  it('una fecha con formato incorrecto (no AAAA-MM-DD) también falla', () => {
    const json = spec();
    json.vista = {
      revisado: { 'R-01': { huella: 'abcdef01', fecha: '06/12/2026' } },
    };
    expect(validador.validar(json)).toEqual([
      'vista/revisado/R-01/fecha: no cumple el formato date (AAAA-MM-DD)',
    ]);
  });

  it('una vista con fecha correcta valida', () => {
    const json = spec();
    json.vista = {
      revisado: { 'R-01': { huella: 'abcdef01', fecha: '2026-12-06' } },
    };
    expect(validador.validar(json)).toEqual([]);
  });

  it('una clave de vista.revisado con nombre no válido da su ruta', () => {
    const json = spec();
    json.vista = {
      revisado: { malo: { huella: 'abcdef01', fecha: '2026-12-06' } },
    };
    const errores = validador.validar(json);
    expect(errores).toHaveLength(1);
    expect(errores[0]).toMatch(
      /^vista\/revisado\/malo: nombre de clave no válido/,
    );
  });

  it('un valor fuera del enum da la ruta y los valores admitidos', () => {
    const json = spec();
    json.actores[0].icono = 'robot';
    expect(validador.validar(json)).toEqual([
      'actores/0/icono: debe ser uno de "persona", "empresa", "sistema"',
    ]);
  });

  it('una operación que se permite exige actor y actores', () => {
    const json = spec();
    const i = json.datos.entidades.findIndex((e: any) => e.operaciones);
    const operacion = json.datos.entidades[i].operaciones[0];
    delete operacion.actor;
    delete operacion.actores;
    expect(validador.validar(json)).toEqual([
      `datos/entidades/${i}/operaciones/0/actor: falta la clave obligatoria`,
      `datos/entidades/${i}/operaciones/0/actores: falta la clave obligatoria`,
    ]);
  });

  it('una operación que no se permite no lleva actores', () => {
    const json = spec();
    const { operaciones } = json.datos.entidades.find(
      (e: any) => e.operaciones,
    );
    operaciones[0] = { nombre: 'Borrar', noSePermite: 'no se borra' };
    expect(validador.validar(json)).toEqual([]);
    operaciones[0].actores = ['VISA'];
    expect(validador.validar(json)).not.toEqual([]);
  });

  it('un caso de uso exige actores', () => {
    const json = spec();
    delete json.casosUso[0].actores;
    expect(validador.validar(json)).toEqual([
      'casosUso/0/actores: falta la clave obligatoria',
    ]);
  });

  it('un valor que no es un objeto da un error en la raíz', () => {
    expect(validador.validar('hola')).toEqual([
      '(raíz): debe ser de tipo object',
    ]);
  });

  it('devuelve cadenas legibles, no objetos de ajv', () => {
    const json = spec();
    delete json.titulo;
    for (const e of validador.validar(json)) expect(typeof e).toBe('string');
  });

  it('se puede validar varias veces con la misma instancia', () => {
    expect(validador.validar(spec())).toEqual([]);
    expect(validador.validar({})).not.toEqual([]);
    expect(validador.validar(spec())).toEqual([]);
  });

  it('ConversionModule exporta SpecValidatorService', async () => {
    const modulo = await Test.createTestingModule({
      imports: [ConversionModule],
    }).compile();
    expect(modulo.get(SpecValidatorService)).toBeInstanceOf(
      SpecValidatorService,
    );
  });
});
