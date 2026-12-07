import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sinLineas } from '../../../../test/helpers/sin-lineas.js';
import { ErrorConversion } from '../helpers.js';
import { parseSpec } from '../parse-spec.js';
import { parseEscenario } from './escenario.js';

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

/** Modelo de `escenarios` del prototipo sobre el fixture (sin `_txt`). */
const PROTOTIPO = JSON.parse(
  readFileSync(join(FIXTURES, 'prototipo-bloques.json'), 'utf8'),
) as { escenarios: { id: string }[] };

const parseDelFixture = (titulo: string) => {
  const { lines, linea } = bloque('escenario', titulo);
  return parseEscenario(lines, linea);
};

describe('parseEscenario: bloques reales de banco-cuentas (modelo del prototipo, sin _txt)', () => {
  it('ESC-01: tipo feliz, prueba, partida, pasos con pantalla y espera sin número', () => {
    // Modelo calculado con hs-core.js del prototipo sobre este bloque.
    expect(
      parseDelFixture('ESC-01 · Ve sus cuentas con saldo y disponible'),
    ).toEqual({
      id: 'ESC-01',
      nombre: 'Ve sus cuentas con saldo y disponible',
      caso: 'CU-01',
      tipo: 'feliz',
      prueba: ['CC-03'],
      linea: 379,
      lineaCaso: 380,
      lineaTipo: 381,
      lineaPrueba: 382,
      partida:
        'Ana tiene la cuenta ES91 1234 0000 1100 0012 3456 con saldo 1.200 € y una retención pendiente de 300 €',
      pasos: [
        {
          n: '1',
          linea: 385,
          text: 'Ana entra en «Cuentas»',
          screen: 'P-01',
          rules: [],
          accion: null,
        },
        {
          n: '2',
          linea: 386,
          text: 'Pulsa la cuenta ES91 … 3456',
          screen: 'P-02',
          rules: [],
          accion: null,
        },
      ],
      espera: [
        {
          n: '',
          linea: 388,
          text: 'En «Mis cuentas» la cuenta sale con saldo 1.200,00 € y disponible 900,00 €',
          screen: null,
          rules: [],
          accion: null,
        },
        {
          n: '',
          linea: 389,
          text: 'En el detalle se ven las pestañas Movimientos, Retenciones, Transferencias y Tarjetas',
          screen: null,
          rules: [],
          accion: null,
        },
      ],
    });
  });

  it('ESC-05: alternativa sin prueba (lista vacía); el caso apunta a CU-02', () => {
    const e = parseDelFixture('ESC-05 · Se arrepiente y cancela');
    expect(e).toMatchObject({
      id: 'ESC-05',
      caso: 'CU-02',
      tipo: 'alternativa',
      prueba: [],
    });
    expect(e.pasos.map((p) => p.screen)).toEqual(['P-01', 'P-03', 'P-01']);
    expect(e.espera).toHaveLength(1);
  });

  it('ESC-10: la acción de un paso y la pantalla de una línea de espera', () => {
    const e = parseDelFixture('ESC-10 · Transferencia correcta');
    expect(e.prueba).toEqual(['RN-06', 'CC-06', 'CC-08']);
    expect(e.pasos[2].accion).toEqual({
      entidad: 'Transferencia',
      nombre: 'Crear',
    });
    expect(e.espera[0]).toMatchObject({
      text: 'Ve «✓ Transferencia enviada» y «Has enviado 150,00 € a Luis Pérez.»',
      screen: 'P-05',
    });
    expect(e.espera).toHaveLength(4);
  });

  it('los 24 escenarios del fixture salen igual que en el prototipo', () => {
    expect(PROTOTIPO.escenarios).toHaveLength(24);
    for (const esperado of PROTOTIPO.escenarios) {
      const titulo = LINEAS_SPEC.find(
        (l, n) =>
          l.startsWith(`${esperado.id} · `) &&
          LINEAS_SPEC[n - 1] === '```escenario',
      )!;
      expect(sinLineas(parseDelFixture(titulo))).toEqual(esperado);
    }
  });
});

describe('parseEscenario: casos límite', () => {
  it('sin tipo es «feliz»; sin partida, pasos ni espera quedan vacíos', () => {
    expect(parseEscenario(['ESC-09 · Algo', '  caso: CU-01'], 1)).toEqual({
      id: 'ESC-09',
      nombre: 'Algo',
      caso: 'CU-01',
      tipo: 'feliz',
      prueba: [],
      partida: '',
      pasos: [],
      espera: [],
      linea: 1,
      lineaCaso: 2,
      lineaTipo: undefined,
      lineaPrueba: undefined,
    });
  });

  it('espera: quita el guion de cada línea', () => {
    const e = parseEscenario(
      [
        'ESC-09 · Algo',
        '  caso: CU-01',
        '  espera:',
        '    - Ve «Hola»',
        '    -Ve adiós',
      ],
      1,
    );
    expect(e.espera.map((p) => p.text)).toEqual(['Ve «Hola»', 'Ve adiós']);
  });
});

describe('parseEscenario: errores', () => {
  it('bloque vacío: en la línea inicial', () => {
    const e = error(() => parseEscenario([], 42));
    expect(e.linea).toBe(42);
    expect(e.mensaje).toMatch(/vacío/i);
  });

  it('título sin «ESC-nn · »: en la línea del título', () => {
    const e = error(() => parseEscenario(['', 'Algo', '  caso: CU-01'], 10));
    expect(e.linea).toBe(11);
    expect(e.mensaje).toMatch(/ESC-nn · Nombre/);
  });

  it('sin «caso:»: en la línea del título', () => {
    const e = error(() =>
      parseEscenario(['ESC-09 · Algo', '  tipo: feliz'], 30),
    );
    expect(e.linea).toBe(30);
    expect(e.mensaje).toMatch(/caso/);
  });

  it('«caso:» que no es CU-nn: en la línea de «caso:»', () => {
    const e = error(() =>
      parseEscenario(['ESC-09 · Algo', '  tipo: feliz', '  caso: Abrir'], 30),
    );
    expect(e.linea).toBe(32);
    expect(e.mensaje).toMatch(/Abrir/);
  });

  it('paso sin número: en la línea de ese paso', () => {
    const e = error(() =>
      parseEscenario(
        ['ESC-09 · Algo', '  caso: CU-01', '  pasos:', '    1. Uno', '    Dos'],
        50,
      ),
    );
    expect(e.linea).toBe(54);
    expect(e.mensaje).toMatch(/Dos/);
  });
});

describe('parseSpec con el registro por defecto: escenarios', () => {
  it('un escenario llega a modelo.escenarios', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```escenario\nESC-01 · Algo\n  caso: CU-01\n```\n',
    );
    expect(errores).toEqual([]);
    expect(modelo.escenarios).toHaveLength(1);
  });

  it('un escenario con error sale en errores con su línea y no añade escenario', () => {
    // línea 3 «```escenario», 4 título, 5 caso mal escrito
    const { modelo, errores } = parseSpec(
      '# T\n\n```escenario\nESC-01 · Algo\n  caso: uno\n```\n',
    );
    expect(modelo.escenarios).toEqual([]);
    expect(errores.map((e) => e.linea)).toEqual([5]);
  });
});
