import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sinLineas } from '../../../../test/helpers/sin-lineas.js';
import { ErrorConversion } from '../helpers.js';
import { parseSpec } from '../parse-spec.js';
import { parseDiagrama } from './diagrama.js';

const FIXTURES = join(
  import.meta.dirname,
  '../../../../test/fixtures/banco-cuentas',
);
const LINEAS_SPEC = readFileSync(join(FIXTURES, 'spec.md'), 'utf8').split('\n');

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

/** Error que lanza `fn` (falla el test si no lanza). */
function error(fn: () => unknown): ErrorConversion {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorConversion);
    return e as ErrorConversion;
  }
  throw new Error('No ha lanzado ningún error');
}

/** Diagramas del prototipo sobre el fixture (sin `_txt`), por sección. */
const PROTOTIPO = JSON.parse(
  readFileSync(join(FIXTURES, 'prototipo-bloques.json'), 'utf8'),
) as {
  diagramas: {
    entidades: { nombre: string; items: string[] }[];
    pantallas: { nombre: string; items: string[] }[];
  };
};

const parseDelFixture = (titulo: string) => {
  const { lines, linea } = bloque('diagrama', titulo);
  return parseDiagrama(lines, linea);
};

describe('parseDiagrama: bloques reales de banco-cuentas (modelo del prototipo, sin _txt)', () => {
  it('diagrama de entidades: nombre y entidades separadas por comas', () => {
    expect(parseDelFixture('Cuentas y transferencias')).toEqual({
      nombre: 'Cuentas y transferencias',
      items: ['Cliente', 'Cuenta', 'Transferencia', 'Movimiento'],
      lineasItems: [377, 377, 377, 377],
      linea: 376,
    });
  });

  it('diagrama de pantallas: los items se normalizan a P-nn (sin el nombre de la pantalla)', () => {
    expect(parseDelFixture('Cuentas')).toEqual({
      nombre: 'Cuentas',
      items: ['P-01', 'P-03', 'P-07', 'P-02', 'P-06'],
      lineasItems: [871, 871, 871, 871, 871],
      linea: 870,
    });
  });

  it('una sola pantalla', () => {
    expect(parseDelFixture('VISA')).toEqual({
      nombre: 'VISA',
      items: ['P-08'],
      lineasItems: [881],
      linea: 880,
    });
  });

  it('los cinco diagramas del fixture salen igual que en el prototipo', () => {
    const todos = [
      ...PROTOTIPO.diagramas.entidades,
      ...PROTOTIPO.diagramas.pantallas,
    ];
    expect(PROTOTIPO.diagramas.entidades).toHaveLength(2);
    expect(PROTOTIPO.diagramas.pantallas).toHaveLength(3);
    for (const esperado of todos)
      expect(sinLineas(parseDelFixture(esperado.nombre))).toEqual(esperado);
  });
});

describe('parseDiagrama: casos límite', () => {
  it('los items pueden repartirse en varias líneas y las líneas en blanco se saltan', () => {
    expect(parseDiagrama(['D', '  A, B', '', '  C'], 1)).toEqual({
      nombre: 'D',
      items: ['A', 'B', 'C'],
      lineasItems: [2, 2, 4],
      linea: 1,
    });
  });

  it('comas sobrantes y espacios no generan items vacíos', () => {
    expect(parseDiagrama(['D', '  A,, B ,'], 1).items).toEqual(['A', 'B']);
  });

  it('una pantalla sin nombre queda como P-nn', () => {
    expect(parseDiagrama(['D', '  P-01, P-02 Detalle'], 1).items).toEqual([
      'P-01',
      'P-02',
    ]);
  });

  it('un nombre que solo empieza como una pantalla no se recorta', () => {
    expect(parseDiagrama(['D', '  P-011 x'], 1).items).toEqual(['P-011 x']);
  });
});

describe('parseDiagrama: casos límite adicionales', () => {
  it('mezcla de pantallas con nombre y sin él, en varias líneas', () => {
    expect(
      parseDiagrama(['Flujo', 'P-01 Mis cuentas, P-03', 'P-02 Detalle'], 1),
    ).toEqual({
      nombre: 'Flujo',
      items: ['P-01', 'P-03', 'P-02'],
      lineasItems: [2, 2, 3],
      linea: 1,
    });
  });

  it('el nombre se recorta y puede contener comas', () => {
    expect(parseDiagrama(['  Uno, dos  ', 'A'], 1).nombre).toBe('Uno, dos');
  });

  it('una entidad que contiene P-nn no al principio no se recorta', () => {
    expect(parseDiagrama(['D', 'Tipo P-01'], 1).items).toEqual(['Tipo P-01']);
  });
});

describe('parseDiagrama: errores', () => {
  it('bloque vacío: en la línea inicial', () => {
    const e = error(() => parseDiagrama(['', '  '], 42));
    expect(e.linea).toBe(42);
    expect(e.mensaje).toMatch(/vacío/i);
  });

  it('solo el nombre, sin más líneas: en la línea del nombre', () => {
    const e = error(() => parseDiagrama(['Cuentas'], 7));
    expect(e.linea).toBe(7);
    expect(e.mensaje).toMatch(/nada dentro/);
  });

  it('en el fixture: un diagrama al que se le quitan los items apunta a la línea de su nombre', () => {
    const { lines, linea } = bloque('diagrama', 'Cuentas y transferencias');
    expect(error(() => parseDiagrama(lines.slice(0, 1), linea)).linea).toBe(
      linea,
    );
  });

  it('solo el nombre: en la línea del nombre', () => {
    const e = error(() => parseDiagrama(['', 'Cuentas', ' ,'], 10));
    expect(e.linea).toBe(11);
    expect(e.mensaje).toMatch(/Cuentas/);
    expect(e.mensaje).toMatch(/nada dentro/);
  });
});

describe('parseSpec con el registro por defecto: diagrama', () => {
  it('va a diagramas.entidades en la sección Entidades y a diagramas.pantallas en las demás', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n## Entidades\n\n```diagrama\nD1\n  A, B\n```\n\n## Breadboards\n\n```diagrama\nD2\n  P-01 x\n```\n',
    );
    expect(errores).toEqual([]);
    expect(modelo.diagramas).toEqual({
      entidades: [
        { nombre: 'D1', items: ['A', 'B'], lineasItems: [7, 7], linea: 6 },
      ],
      pantallas: [
        { nombre: 'D2', items: ['P-01'], lineasItems: [14], linea: 13 },
      ],
    });
  });

  it('un diagrama vacío sale en errores con la línea de su nombre', () => {
    const { modelo, errores } = parseSpec('# T\n\n```diagrama\nD1\n```\n');
    expect(modelo.diagramas.pantallas).toEqual([]);
    expect(errores.map((e) => e.linea)).toEqual([4]);
  });
});
