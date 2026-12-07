import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sinLineas } from '../../../../test/helpers/sin-lineas.js';
import { ErrorConversion } from '../helpers.js';
import { parseSpec } from '../parse-spec.js';
import { parseBreadboard } from './breadboard.js';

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

/** Breadboard del prototipo sobre el fixture (sin `_txt` ni `_bbTxt`). */
const PROTOTIPO = JSON.parse(
  readFileSync(join(FIXTURES, 'prototipo-bloques.json'), 'utf8'),
) as { breadboard: { id: string }[] };

const parseDelFixture = () => {
  const { lines, linea } = bloque('breadboard', 'P-01 Mis cuentas');
  return parseBreadboard(lines, linea);
};

describe('parseBreadboard: el bloque real de banco-cuentas (modelo del prototipo, sin _txt)', () => {
  it('sale igual que en el prototipo: 8 pantallas con sus affordances', () => {
    expect(PROTOTIPO.breadboard).toHaveLength(8);
    expect(sinLineas(parseDelFixture())).toEqual(PROTOTIPO.breadboard);
  });

  it('P-01: affordances con destino (el nombre de la pantalla destino no se guarda)', () => {
    expect(parseDelFixture()[0]).toEqual({
      id: 'P-01',
      nombre: 'Mis cuentas',
      linea: 789,
      affs: [
        {
          nombre: 'Abrir cuenta',
          campo: false,
          extra: '',
          destino: 'P-03',
          linea: 790,
        },
        {
          nombre: 'Abrir una cuenta de la lista',
          campo: false,
          extra: '',
          destino: 'P-02',
          linea: 791,
        },
      ],
    });
  });

  it('P-02: una affordance con texto libre, un campo y una sin destino', () => {
    const p02 = parseDelFixture().find((p) => p.id === 'P-02');
    expect(p02?.affs.slice(0, 3)).toEqual([
      {
        nombre: 'Pestañas',
        campo: false,
        extra: 'Movimientos · Retenciones · Transferencias · Tarjetas',
        destino: null,
        linea: 798,
      },
      {
        nombre: 'Desde / Hasta',
        campo: true,
        extra: '',
        destino: null,
        linea: 799,
      },
      {
        nombre: 'Buscar',
        campo: false,
        extra: '',
        destino: null,
        linea: 800,
      },
    ]);
  });

  it('las pantallas salen en el orden en que están escritas', () => {
    expect(parseDelFixture().map((p) => p.id)).toEqual([
      'P-01',
      'P-03',
      'P-02',
      'P-04',
      'P-05',
      'P-06',
      'P-07',
      'P-08',
    ]);
  });
});

describe('parseBreadboard: casos límite', () => {
  it('una pantalla sin affordances', () => {
    expect(parseBreadboard(['P-09 Vacía'], 1)).toEqual([
      { id: 'P-09', nombre: 'Vacía', affs: [], linea: 1 },
    ]);
  });

  it('un destino pegado a la flecha y texto libre antes', () => {
    expect(
      parseBreadboard(['P-01 A', '  - [Ir] ver más->P-02 B'], 1)[0].affs,
    ).toEqual([
      {
        nombre: 'Ir',
        campo: false,
        extra: 'ver más',
        destino: 'P-02',
        linea: 2,
      },
    ]);
  });

  it('las líneas en blanco se saltan', () => {
    expect(parseBreadboard(['', 'P-01 A', '', '  - [X]', ''], 1)).toEqual([
      {
        id: 'P-01',
        nombre: 'A',
        linea: 2,
        affs: [
          { nombre: 'X', campo: false, extra: '', destino: null, linea: 4 },
        ],
      },
    ]);
  });
});

describe('parseBreadboard: casos límite adicionales', () => {
  it('«campo» solo cuenta si es exactamente el texto que sigue: con más texto es extra', () => {
    expect(
      parseBreadboard(
        ['P-01 A', '  - [X] campo', '  - [Y] campo numérico'],
        1,
      )[0].affs,
    ).toEqual([
      { nombre: 'X', campo: true, extra: '', destino: null, linea: 2 },
      {
        nombre: 'Y',
        campo: false,
        extra: 'campo numérico',
        destino: null,
        linea: 3,
      },
    ]);
  });

  it('la sangría puede ser de tabulador y el guion pegado al corchete', () => {
    expect(parseBreadboard(['P-01 A', '\t-[X] -> P-02'], 1)[0].affs).toEqual([
      {
        nombre: 'X',
        campo: false,
        extra: '',
        destino: 'P-02',
        linea: 2,
      },
    ]);
  });

  it('dos pantallas seguidas sin affordances conservan el orden', () => {
    expect(parseBreadboard(['P-02 B', 'P-01 A'], 1).map((p) => p.id)).toEqual([
      'P-02',
      'P-01',
    ]);
  });

  it('un nombre de pantalla con espacios y signos se conserva entero', () => {
    expect(parseBreadboard(['P-04 Cola de VISA (sistema)'], 1)[0].nombre).toBe(
      'Cola de VISA (sistema)',
    );
  });
});

describe('parseBreadboard: errores', () => {
  it('bloque vacío: en la línea inicial', () => {
    const e = error(() => parseBreadboard(['', '  '], 42));
    expect(e.linea).toBe(42);
    expect(e.mensaje).toMatch(/vacío/i);
  });

  it('cabecera de pantalla sin P-nn: en la línea de esa pantalla', () => {
    const e = error(() =>
      parseBreadboard(['P-01 A', '  - [X]', '', 'Mis cuentas'], 20),
    );
    expect(e.linea).toBe(23);
    expect(e.mensaje).toMatch(/Mis cuentas/);
  });

  it('cabecera con P-nn pero sin nombre', () => {
    expect(error(() => parseBreadboard(['P-01'], 7)).linea).toBe(7);
  });

  it('affordance antes de la primera pantalla', () => {
    const e = error(() => parseBreadboard(['', '  - [X]', 'P-01 A'], 30));
    expect(e.linea).toBe(31);
    expect(e.mensaje).toMatch(/antes de la primera pantalla/);
  });

  it('cabecera con P-nn mal formado', () => {
    expect(error(() => parseBreadboard(['P-1 A'], 3)).linea).toBe(3);
    expect(error(() => parseBreadboard(['P-001 A'], 3)).linea).toBe(3);
  });

  it('destino mal formado (P-1) o vacío tras la flecha', () => {
    expect(
      error(() => parseBreadboard(['P-01 A', '  - [X] -> P-1'], 5)).linea,
    ).toBe(6);
    expect(
      error(() => parseBreadboard(['P-01 A', '  - [X] ->'], 5)).linea,
    ).toBe(6);
  });

  it('affordance con corchetes vacíos', () => {
    expect(error(() => parseBreadboard(['P-01 A', '  - []'], 5)).linea).toBe(6);
  });

  it('el error de una affordance de la segunda pantalla apunta a su línea', () => {
    const e = error(() =>
      parseBreadboard(['P-01 A', '  - [X]', 'P-02 B', '  - [Y]', '  - Z'], 50),
    );
    expect(e.linea).toBe(54);
  });

  it('affordance que no es «- [Nombre]»', () => {
    const e = error(() => parseBreadboard(['P-01 A', '  - Abrir'], 5));
    expect(e.linea).toBe(6);
    expect(e.mensaje).toMatch(/Abrir/);
  });

  it('destino que no es una pantalla P-nn', () => {
    const e = error(() => parseBreadboard(['P-01 A', '  - [X] -> Detalle'], 5));
    expect(e.linea).toBe(6);
    expect(e.mensaje).toMatch(/P-nn/);
  });

  it('en el fixture: una affordance rota apunta a su línea real de spec.md', () => {
    const { lines, linea } = bloque('breadboard', 'P-01 Mis cuentas');
    const roto = [...lines];
    roto[2] = '  Abrir una cuenta';
    expect(error(() => parseBreadboard(roto, linea)).linea).toBe(linea + 2);
  });
});

describe('parseSpec con el registro por defecto: breadboard', () => {
  it('cada pantalla del bloque llega a modelo.breadboard', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```breadboard\nP-01 A\n  - [X] -> P-02\n\nP-02 B\n```\n',
    );
    expect(errores).toEqual([]);
    expect(modelo.breadboard).toEqual([
      {
        id: 'P-01',
        nombre: 'A',
        linea: 4,
        affs: [
          {
            nombre: 'X',
            campo: false,
            extra: '',
            destino: 'P-02',
            linea: 5,
          },
        ],
      },
      { id: 'P-02', nombre: 'B', affs: [], linea: 7 },
    ]);
  });

  it('un breadboard con una línea rota sale en errores con su línea', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```breadboard\nP-01 A\n  - X\n```\n',
    );
    expect(modelo.breadboard).toEqual([]);
    expect(errores.map((e) => e.linea)).toEqual([5]);
  });
});
