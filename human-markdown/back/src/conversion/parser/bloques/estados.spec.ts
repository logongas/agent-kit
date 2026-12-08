import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sinLineas } from '../../../../test/helpers/sin-lineas.js';
import { ErrorConversion } from '../helpers.js';
import { parseSpec } from '../parse-spec.js';
import { parseEstados } from './estados.js';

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

/** Modelo de `estados` del prototipo sobre el fixture (sin `_txt`). */
const PROTOTIPO = JSON.parse(
  readFileSync(join(FIXTURES, 'prototipo-bloques.json'), 'utf8'),
) as { estados: { entidad: string }[] };

const parseDelFixture = (titulo: string) => {
  const { lines, linea } = bloque('estados', titulo);
  return parseEstados(lines, linea);
};

describe('parseEstados: bloques reales de banco-cuentas (modelo del prototipo, sin _txt)', () => {
  it('Cuenta: inicio y fin con [*], una transición a sí misma y una guarda', () => {
    // Modelo calculado con hs-core.js del prototipo sobre este bloque.
    expect(parseDelFixture('Cuenta')).toEqual({
      entidad: 'Cuenta',
      trans: [
        {
          from: '[*]',
          to: 'Abierta',
          label: 'crear cuenta (CU-02)',
          guard: '',
          linea: 357,
        },
        {
          from: 'Abierta',
          to: 'Abierta',
          label: 'transferencia / movimiento',
          guard: '',
          linea: 358,
        },
        {
          from: 'Abierta',
          to: 'Cerrada',
          label: 'cerrar cuenta (CU-05)',
          guard: 'saldo = 0 y sin retenciones',
          linea: 359,
        },
        {
          from: 'Cerrada',
          to: '[*]',
          label: '',
          guard: '',
          linea: 360,
        },
      ],
      linea: 356,
    });
  });

  it('Retencion: etiquetas sin guarda y transición con etiqueta hacia el final', () => {
    expect(parseDelFixture('Retencion')).toEqual({
      entidad: 'Retencion',
      trans: [
        {
          from: '[*]',
          to: 'Pendiente',
          label: 'VISA pide retención',
          guard: '',
          linea: 365,
        },
        {
          from: 'Pendiente',
          to: 'Cobrada',
          label: 'llega el cargo con el mismo idOperacion',
          guard: '',
          linea: 366,
        },
        {
          from: 'Cobrada',
          to: '[*]',
          label: 'se convierte en Movimiento',
          guard: '',
          linea: 367,
        },
      ],
      linea: 364,
    });
  });

  it('los dos diagramas del fixture salen igual que en el prototipo', () => {
    expect(PROTOTIPO.estados).toHaveLength(2);
    for (const esperado of PROTOTIPO.estados)
      expect(sinLineas(parseDelFixture(esperado.entidad))).toEqual(esperado);
  });
});

describe('parseEstados: casos límite', () => {
  it('solo la entidad: sin transiciones', () => {
    expect(parseEstados(['Cuenta'], 1)).toEqual({
      entidad: 'Cuenta',
      trans: [],
      linea: 1,
    });
  });

  it('sin espacios alrededor de la flecha, con guarda y sin etiqueta', () => {
    expect(
      parseEstados(['E', '  A->B : [x > 1]', '  B->C:ir [y]'], 1).trans,
    ).toEqual([
      { from: 'A', to: 'B', label: '', guard: 'x > 1', linea: 2 },
      { from: 'B', to: 'C', label: 'ir', guard: 'y', linea: 3 },
    ]);
  });

  it('las líneas en blanco se saltan', () => {
    expect(parseEstados(['', 'E', '', '  A -> B', ''], 1)).toEqual({
      entidad: 'E',
      trans: [{ from: 'A', to: 'B', label: '', guard: '', linea: 4 }],
      linea: 2,
    });
  });
});

describe('parseEstados: errores', () => {
  it('bloque vacío: en la línea inicial', () => {
    const e = error(() => parseEstados(['', '  '], 42));
    expect(e.linea).toBe(42);
    expect(e.mensaje).toMatch(/vacío/i);
  });

  it('transición sin flecha: en la línea de esa transición', () => {
    const e = error(() =>
      parseEstados(['Cuenta', '  [*] -> Abierta', '', '  Abierta Cerrada'], 20),
    );
    expect(e.linea).toBe(23);
    expect(e.mensaje).toMatch(/Abierta Cerrada/);
  });

  it('transición sin destino', () => {
    expect(error(() => parseEstados(['E', '  A ->'], 5)).linea).toBe(6);
  });
});

describe('parseSpec con el registro por defecto: estados', () => {
  it('un diagrama llega a modelo.estados', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```estados\nCuenta\n  [*] -> Abierta\n```\n',
    );
    expect(errores).toEqual([]);
    expect(modelo.estados).toHaveLength(1);
  });

  it('un diagrama con una transición mal escrita sale en errores con su línea', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```estados\nCuenta\n  Abierta\n```\n',
    );
    expect(modelo.estados).toEqual([]);
    expect(errores.map((e) => e.linea)).toEqual([5]);
  });
});
