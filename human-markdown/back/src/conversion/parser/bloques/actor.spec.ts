import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ErrorConversion } from '../helpers.js';
import { parseSpec } from '../parse-spec.js';
import { parseActor } from './actor.js';

const FIXTURE = join(
  import.meta.dirname,
  '../../../../test/fixtures/banco-cuentas/spec.md',
);
const LINEAS_SPEC = readFileSync(FIXTURE, 'utf8').split('\n');

/**
 * Bloque de código del fixture (```tipo) cuya primera línea es `titulo`.
 * Devuelve sus líneas (sin las vallas) y la línea de `spec.md` de la primera.
 */
function bloque(
  tipo: string,
  titulo: string,
): { lines: string[]; linea: number } {
  const i = LINEAS_SPEC.findIndex(
    (l, n) => l === titulo && LINEAS_SPEC[n - 1] === '```' + tipo,
  );
  if (i < 0)
    throw new Error(`No hay un bloque ${tipo} «${titulo}» en el fixture`);
  const fin = LINEAS_SPEC.indexOf('```', i);
  return { lines: LINEAS_SPEC.slice(i, fin), linea: i + 1 };
}

const parseDelFixture = (titulo: string) => {
  const { lines, linea } = bloque('actor', titulo);
  return parseActor(lines, linea);
};

describe('parseActor: bloques reales de banco-cuentas (modelo del prototipo)', () => {
  it('Cliente particular: icono, identifica y puede; sin nota', () => {
    expect(parseDelFixture('Cliente particular')).toEqual({
      nombre: 'Cliente particular',
      icono: 'persona',
      identifica: 'DNI',
      puede: ['CU-01', 'CU-02', 'CU-03', 'CU-04', 'CU-05', 'CU-06'],
      externo: false,
      linea: 27,
      lineaIcono: 28,
      lineaPuede: 30,
    });
  });

  it('Cliente empresa: con nota', () => {
    expect(parseDelFixture('Cliente empresa')).toEqual({
      nombre: 'Cliente empresa',
      icono: 'empresa',
      identifica: 'CIF',
      puede: ['CU-01', 'CU-02', 'CU-03', 'CU-04', 'CU-05', 'CU-06'],
      externo: false,
      nota: 'además usa la API, fuera de este módulo',
      linea: 34,
      lineaIcono: 35,
      lineaPuede: 37,
    });
  });

  it('VISA: externo (externo: sí), sin identifica, con nota que lleva comas y punto y coma', () => {
    expect(parseDelFixture('VISA')).toEqual({
      nombre: 'VISA',
      icono: 'sistema',
      puede: ['CU-07', 'CU-08'],
      externo: true,
      nota: 'no tiene pantallas; sus peticiones llegan a una cola (P-08)',
      linea: 42,
      lineaIcono: 43,
      lineaPuede: 45,
    });
  });
});

describe('parseActor: casos límite', () => {
  it('solo el título: icono «persona», sin puede, no externo', () => {
    expect(parseActor(['Gestor'], 1)).toEqual({
      nombre: 'Gestor',
      icono: 'persona',
      identifica: undefined,
      puede: [],
      externo: false,
      nota: undefined,
      linea: 1,
      lineaIcono: undefined,
      lineaPuede: undefined,
    });
  });

  it('externo solo es true con «sí»; cualquier otro valor es false', () => {
    expect(parseActor(['A', '  externo: si'], 1).externo).toBe(false);
    expect(parseActor(['A', '  externo: no'], 1).externo).toBe(false);
    expect(parseActor(['A', '  externo: sí'], 1).externo).toBe(true);
  });

  it('icono vacío cae en «persona»', () => {
    expect(parseActor(['A', '  icono:'], 1).icono).toBe('persona');
  });

  it('puede respeta los paréntesis y recorta los elementos; ignora claves desconocidas', () => {
    const a = parseActor(
      ['A', '  puede:  CU-01 ,CU-02 (a, b), ,CU-03', '  color: rojo'],
      1,
    );
    expect(a.puede).toEqual(['CU-01', 'CU-02 (a, b)', 'CU-03']);
    expect(a).not.toHaveProperty('color');
  });

  it('las líneas en blanco iniciales no cambian el título', () => {
    expect(
      parseActor(['', '  ', 'Gestor', '  icono: banco'], 10),
    ).toMatchObject({ nombre: 'Gestor', icono: 'banco' });
  });
});

describe('parseActor: errores', () => {
  it('bloque vacío: ErrorConversion en la línea inicial', () => {
    let error: unknown;
    try {
      parseActor([], 42);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorConversion);
    expect((error as ErrorConversion).linea).toBe(42);
    expect((error as ErrorConversion).mensaje).toMatch(/vacío/i);
  });

  it('bloque con solo líneas en blanco: también vacío, en la línea inicial', () => {
    expect(() => parseActor(['', '   '], 7)).toThrow(
      expect.objectContaining({ linea: 7 }),
    );
  });
});

describe('parseSpec con el registro por defecto: actores', () => {
  it('un actor llega a modelo.actores', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n## Actores\n\n```actor\nCliente\n  icono: persona\n  puede: CU-01\n```\n',
    );
    expect(errores).toEqual([]);
    expect(modelo.actores).toEqual([
      {
        nombre: 'Cliente',
        icono: 'persona',
        identifica: undefined,
        puede: ['CU-01'],
        externo: false,
        nota: undefined,
        linea: 6,
        lineaIcono: 7,
        lineaPuede: 8,
      },
    ]);
  });

  it('un bloque actor vacío sale en errores con la línea de su primera línea y no añade actor', () => {
    // línea 1 «# T», 3 «```actor» (vacío), 4 «```»
    const { modelo, errores } = parseSpec('# T\n\n```actor\n```\n');
    expect(modelo.actores).toEqual([]);
    expect(errores).toHaveLength(1);
    expect(errores[0]).toBeInstanceOf(ErrorConversion);
    expect(errores[0].linea).toBe(4);
  });

  it('el error de un actor no impide leer los demás', () => {
    const { modelo, errores } = parseSpec(
      '```actor\n```\n\n```actor\nCliente\n```\n',
    );
    expect(errores.map((e) => e.linea)).toEqual([2]);
    expect(modelo.actores).toHaveLength(1);
  });
});
