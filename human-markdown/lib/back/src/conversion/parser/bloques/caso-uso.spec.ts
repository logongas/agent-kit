import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sinLineas } from '../../../../test/helpers/sin-lineas.js';
import { ErrorConversion } from '../helpers.js';
import { parseSpec } from '../parse-spec.js';
import { parseCasoUso } from './caso-uso.js';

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

/** Modelo de `casos` del prototipo sobre el fixture (sin `_txt`). */
const PROTOTIPO = JSON.parse(
  readFileSync(join(FIXTURES, 'prototipo-bloques.json'), 'utf8'),
) as { casos: { id: string }[] };

const parseDelFixture = (titulo: string) => {
  const { lines, linea } = bloque('caso-uso', titulo);
  return parseCasoUso(lines, linea);
};

describe('parseCasoUso: bloques reales de banco-cuentas (modelo del prototipo, sin _txt)', () => {
  it('CU-02 · Abrir una cuenta: el paso 2 con alternativa pasa a 2a y la alternativa es 2b', () => {
    // Modelo calculado con hs-core.js del prototipo sobre este bloque.
    expect(parseDelFixture('CU-02 · Abrir una cuenta')).toEqual({
      id: 'CU-02',
      nombre: 'Abrir una cuenta',
      actor: 'Cliente',
      requisitos: ['R-02'],
      pantallas: ['P-01', 'P-03', 'P-02'],
      linea: 455,
      lineaActor: 456,
      lineaRequisitos: 457,
      lineaPantallas: 458,
      pasos: [
        {
          n: '1',
          linea: 460,
          text: 'En "Mis cuentas" pulsa Abrir cuenta',
          screen: 'P-03',
          rules: [],
          accion: null,
        },
        {
          n: '2a',
          linea: 461,
          text: 'Lee que la cuenta empieza con 1.000 € y pulsa Confirmar',
          screen: null,
          rules: [],
          accion: { entidad: 'Cuenta', nombre: 'Crear' },
        },
        {
          n: '3',
          linea: 462,
          text: 'Ve la cuenta nueva, con su IBAN y 1.000,00 €',
          screen: 'P-02',
          rules: [],
          accion: null,
        },
      ],
      alternativas: [
        {
          n: '2b',
          linea: 464,
          text: 'Pulsa Cancelar',
          screen: 'P-01',
          rules: [],
          accion: null,
        },
      ],
    });
  });

  it('CU-01 · Consultar mis cuentas: sin alternativas, con regla (CC-03) y acción en el paso 2', () => {
    const cu = parseDelFixture('CU-01 · Consultar mis cuentas');
    expect(cu).toMatchObject({
      id: 'CU-01',
      nombre: 'Consultar mis cuentas',
      actor: 'Cliente',
      requisitos: ['R-01'],
      pantallas: ['P-01', 'P-02'],
      alternativas: [],
      linea: 405,
      lineaActor: 406,
      lineaRequisitos: 407,
      lineaPantallas: 408,
    });
    expect(cu.pasos.map((p) => p.n)).toEqual(['1', '2', '3', '4']);
    expect(cu.pasos[1]).toEqual({
      n: '2',
      linea: 411,
      text: 'Ve sus cuentas con IBAN, saldo y disponible (CC-03)',
      screen: null,
      rules: [],
      accion: { entidad: 'Cuenta', nombre: 'Leer' },
    });
  });

  it('los 8 casos de uso del fixture salen igual que en el prototipo', () => {
    for (const esperado of PROTOTIPO.casos) {
      const titulo = LINEAS_SPEC.find(
        (l, n) =>
          l.startsWith(`${esperado.id} · `) &&
          LINEAS_SPEC[n - 1] === '```caso-uso',
      )!;
      expect(sinLineas(parseDelFixture(titulo))).toEqual(esperado);
    }
    expect(PROTOTIPO.casos).toHaveLength(8);
  });
});

describe('parseCasoUso: casos límite', () => {
  it('solo el título: listas vacías y actor sin definir', () => {
    expect(parseCasoUso(['CU-09 · Nada'], 1)).toEqual({
      id: 'CU-09',
      nombre: 'Nada',
      actor: undefined,
      requisitos: [],
      pantallas: [],
      pasos: [],
      alternativas: [],
      linea: 1,
      lineaActor: undefined,
      lineaRequisitos: undefined,
      lineaPantallas: undefined,
    });
  });

  it('varias alternativas del mismo paso: solo el paso principal pasa a «a»', () => {
    const cu = parseCasoUso(
      [
        'CU-09 · Algo',
        '  pasos:',
        '    1. Uno',
        '    2. Dos',
        '    3. Tres',
        '  alternativas:',
        '    2b. Dos b',
        '    2c. Dos c',
        '    3b. Tres b',
      ],
      1,
    );
    expect(cu.pasos.map((p) => p.n)).toEqual(['1', '2a', '3a']);
    expect(cu.alternativas.map((p) => p.n)).toEqual(['2b', '2c', '3b']);
  });

  it('el paso lleva su pantalla, sus reglas y su acción', () => {
    const cu = parseCasoUso(
      [
        'CU-09 · Algo',
        '  pasos:',
        '    1. Pulsa [VAL-04] [Cuenta.Crear] -> P-02',
      ],
      1,
    );
    expect(cu.pasos[0]).toEqual({
      n: '1',
      linea: 3,
      text: 'Pulsa',
      screen: 'P-02',
      rules: ['VAL-04'],
      accion: { entidad: 'Cuenta', nombre: 'Crear' },
    });
  });
});

describe('parseCasoUso: errores', () => {
  it('bloque vacío: en la línea inicial', () => {
    const e = error(() => parseCasoUso([], 42));
    expect(e.linea).toBe(42);
    expect(e.mensaje).toMatch(/vacío/i);
  });

  it('título sin «CU-nn · »: en la línea del título', () => {
    const e = error(() =>
      parseCasoUso(['', 'Abrir una cuenta', '  actor: X'], 10),
    );
    expect(e.linea).toBe(11);
    expect(e.mensaje).toMatch(/CU-nn · Nombre/);
  });

  it('título con un identificador que no es CU-nn', () => {
    expect(error(() => parseCasoUso(['ESC-01 · Algo'], 5)).linea).toBe(5);
    expect(error(() => parseCasoUso(['CU-1 · Algo'], 5)).linea).toBe(5);
  });

  it('paso sin número: en la línea de ese paso', () => {
    const e = error(() =>
      parseCasoUso(
        ['CU-09 · Algo', '  pasos:', '    1. Uno', '', '    sigue sin número'],
        20,
      ),
    );
    expect(e.linea).toBe(24);
    expect(e.mensaje).toMatch(/sigue sin número/);
  });

  it('alternativa sin número: en la línea de esa alternativa', () => {
    const e = error(() =>
      parseCasoUso(
        [
          'CU-09 · Algo',
          '  pasos:',
          '    1. Uno',
          '  alternativas:',
          '    Cancela',
        ],
        3,
      ),
    );
    expect(e.linea).toBe(7);
  });
});

describe('parseSpec con el registro por defecto: casos de uso', () => {
  it('un caso de uso llega a modelo.casos', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```caso-uso\nCU-01 · Hacer\n  actor: Cliente\n  pasos:\n    1. Uno\n```\n',
    );
    expect(errores).toEqual([]);
    expect(modelo.casos).toHaveLength(1);
  });

  it('un caso de uso con error sale en errores con su línea y no añade caso', () => {
    // línea 3 «```caso-uso», 4 el título sin CU-nn
    const { modelo, errores } = parseSpec('# T\n\n```caso-uso\nHacer\n```\n');
    expect(modelo.casos).toEqual([]);
    expect(errores.map((e) => e.linea)).toEqual([4]);
  });
});
