import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ErrorConversion } from '../helpers.js';
import { parseSpec } from '../parse-spec.js';
import { parseEntidad } from './entidad.js';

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
  const { lines, linea } = bloque('entidad', titulo);
  return parseEntidad(lines, linea);
};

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

describe('parseEntidad: bloques reales de banco-cuentas (modelo del prototipo, sin _txt)', () => {
  it('Cuenta: campos, relaciones, RES y CC con su contexto', () => {
    // Modelo calculado con hs-core.js del prototipo sobre este bloque.
    expect(parseDelFixture('Cuenta')).toEqual({
      nombre: 'Cuenta',
      linea: 97,
      descripcion: 'Donde se guarda el dinero del cliente.',
      campos: [
        {
          nombre: 'id',
          tipo: 'entero',
          mods: ['calculado'],
          nota: '',
          calculado: true,
          linea: 99,
        },
        {
          nombre: 'iban',
          tipo: 'texto(24)',
          mods: ['calculado'],
          nota: '',
          calculado: true,
          linea: 100,
        },
        {
          nombre: 'saldo',
          tipo: 'decimal(2)',
          mods: ['calculado'],
          nota: '',
          calculado: true,
          linea: 101,
        },
        {
          nombre: 'disponible',
          tipo: 'decimal(2)',
          mods: ['calculado'],
          nota: 'no se guarda',
          calculado: true,
          linea: 102,
        },
        {
          nombre: 'estado',
          tipo: 'enum(ABIERTA, CERRADA)',
          mods: ['requerido'],
          nota: '',
          calculado: false,
          linea: 103,
        },
        {
          nombre: 'fechaApertura',
          tipo: 'fecha',
          mods: ['calculado'],
          nota: '',
          calculado: true,
          linea: 104,
        },
      ],
      relaciones: [
        { verbo: 'pertenece a', card: '1', destino: 'Cliente', linea: 106 },
        { verbo: 'tiene', card: '0..N', destino: 'Movimiento', linea: 107 },
        { verbo: 'tiene', card: '0..N', destino: 'Retencion', linea: 108 },
        { verbo: 'tiene', card: '0..N', destino: 'Tarjeta', linea: 109 },
        {
          verbo: 'origina',
          card: '0..N',
          destino: 'Transferencia',
          linea: 110,
        },
      ],
      restricciones: [
        {
          id: 'RES-01',
          linea: 112,
          tipo: 'RES',
          texto:
            'El disponible nunca es negativo: lo garantizan VAL-04 y VAL-09',
          ejemplos: [],
          requisitos: ['R-07'],
          lineaRequisitos: 113,
          entidad: 'Cuenta',
          nombre:
            'El disponible nunca es negativo: lo garantizan VAL-04 y VAL-09',
        },
        {
          id: 'RES-04',
          linea: 114,
          tipo: 'RES',
          texto:
            'El IBAN de una cuenta no se repite: no hay dos cuentas con el mismo IBAN',
          ejemplos: [],
          requisitos: [],
          entidad: 'Cuenta',
          nombre:
            'El IBAN de una cuenta no se repite: no hay dos cuentas con el mismo IBAN',
        },
      ],
      calculados: [
        {
          id: 'CC-01',
          linea: 116,
          tipo: 'CC',
          texto: 'iban',
          ejemplos: ['ES91 1234 0000 1100 0012 3456'],
          requisitos: ['R-02'],
          lineaRequisitos: 120,
          entidad: 'Cuenta',
          cuando: 'al abrir la cuenta',
          calculo:
            'ES + 2 dígitos de control + 1234 (código de Banco Mislata) + número de cuenta; 24 caracteres',
          nombre: 'iban',
          campo: 'iban',
        },
        {
          id: 'CC-02',
          linea: 121,
          tipo: 'CC',
          texto: 'saldo',
          ejemplos: ['abre con 1.000 € y paga 150 € con tarjeta → 850 €'],
          requisitos: ['R-02'],
          lineaRequisitos: 125,
          entidad: 'Cuenta',
          cuando: 'al abrir la cuenta y con cada movimiento',
          calculo:
            'empieza en 1.000 € y suma el importe de cada movimiento (negativo si sale dinero)',
          nombre: 'saldo',
          campo: 'saldo',
        },
        {
          id: 'CC-03',
          linea: 126,
          tipo: 'CC',
          texto: 'disponible',
          ejemplos: ['saldo 1.200 €, retenciones 300 € → disponible 900 €'],
          requisitos: ['R-01', 'R-05'],
          lineaRequisitos: 130,
          entidad: 'Cuenta',
          cuando: 'cada vez que se muestra o se comprueba',
          calculo: 'saldo − suma de las retenciones pendientes',
          nombre: 'disponible',
          campo: 'disponible',
        },
        {
          id: 'CC-04',
          linea: 131,
          tipo: 'CC',
          texto: 'fechaApertura',
          ejemplos: [],
          requisitos: [],
          entidad: 'Cuenta',
          cuando: 'al abrir la cuenta',
          calculo: 'el día en que se abre',
          nombre: 'fechaApertura',
          campo: 'fechaApertura',
        },
        {
          id: 'CC-10',
          linea: 134,
          tipo: 'CC',
          texto: 'id',
          ejemplos: [],
          requisitos: [],
          entidad: 'Cuenta',
          cuando: 'al crearse',
          calculo: 'número consecutivo',
          nombre: 'id',
          campo: 'id',
        },
      ],
    });
  });

  it('Cliente: una RES de entidad y la CC de su id, nota tras « — »', () => {
    expect(parseDelFixture('Cliente')).toEqual({
      nombre: 'Cliente',
      linea: 79,
      descripcion:
        'Persona o empresa que tiene cuentas en el banco. Aquí solo están los campos que usa Cuentas.',
      campos: [
        {
          nombre: 'id',
          tipo: 'entero',
          mods: ['calculado'],
          nota: '',
          calculado: true,
          linea: 81,
        },
        {
          nombre: 'tipo',
          tipo: 'enum(PARTICULAR, EMPRESA)',
          mods: ['requerido'],
          nota: '',
          calculado: false,
          linea: 82,
        },
        {
          nombre: 'nombre',
          tipo: 'texto(100)',
          mods: ['requerido'],
          nota: '',
          calculado: false,
          linea: 83,
        },
        {
          nombre: 'documento',
          tipo: 'texto(9)',
          mods: ['requerido'],
          nota: 'DNI o CIF',
          calculado: false,
          linea: 84,
        },
      ],
      relaciones: [
        { verbo: 'tiene', card: '0..N', destino: 'Cuenta', linea: 86 },
      ],
      restricciones: [
        {
          id: 'RES-03',
          linea: 88,
          tipo: 'RES',
          texto:
            'El documento de un titular no se repite: no hay dos clientes con el mismo documento',
          ejemplos: [
            'ya existe un cliente con el DNI 12345678Z → no se puede dar de alta otro con ese DNI',
          ],
          requisitos: [],
          entidad: 'Cliente',
          nombre:
            'El documento de un titular no se repite: no hay dos clientes con el mismo documento',
        },
      ],
      calculados: [
        {
          id: 'CC-09',
          linea: 91,
          tipo: 'CC',
          texto: 'id',
          ejemplos: [],
          requisitos: [],
          entidad: 'Cliente',
          cuando: 'al crearse',
          calculo: 'número consecutivo',
          nombre: 'id',
          campo: 'id',
        },
      ],
    });
  });
});

describe('parseEntidad: casos límite', () => {
  it('campos sin sangrar: cuelgan igual que los sangrados bajo el nombre', () => {
    const sangrado = parseEntidad(['E', '  descripcion: d', '  a: texto'], 1);
    const plano = parseEntidad(['E', 'descripcion: d', 'a: texto'], 1);
    expect(plano).toEqual(sangrado);
    expect(plano.campos).toHaveLength(1);
  });

  it('solo el nombre: todo vacío', () => {
    expect(parseEntidad(['E'], 1)).toEqual({
      nombre: 'E',
      descripcion: '',
      campos: [],
      relaciones: [],
      restricciones: [],
      calculados: [],
      linea: 1,
    });
  });

  it('las líneas que no son «clave: valor» se ignoran', () => {
    expect(
      parseEntidad(['E', '  texto suelto', '  a: texto'], 1).campos,
    ).toEqual([
      {
        nombre: 'a',
        tipo: 'texto',
        mods: [],
        nota: '',
        calculado: false,
        linea: 3,
      },
    ]);
  });

  it('el tipo respeta los paréntesis con comas y los modificadores van tal cual', () => {
    const [c] = parseEntidad(
      ['E', '  e: enum(A, B), requerido, > 0 — nota'],
      1,
    ).campos;
    expect(c.tipo).toBe('enum(A, B)');
    expect(c.mods).toEqual(['requerido', '> 0']);
    expect(c.nota).toBe('nota');
    expect(c).not.toHaveProperty('obligatorio');
  });

  it('restricciones: el contexto lleva la entidad; calculados: campo es el texto', () => {
    const e = parseEntidad(
      [
        'E',
        '  restricciones:',
        '    RES-01 · algo siempre',
        '  calculados:',
        '    CC-01 · total',
      ],
      1,
    );
    expect(e.restricciones[0]).toMatchObject({ id: 'RES-01', entidad: 'E' });
    expect(e.calculados[0]).toMatchObject({
      id: 'CC-01',
      texto: 'total',
      campo: 'total',
      entidad: 'E',
    });
  });
});

describe('parseEntidad: errores con su línea', () => {
  it('bloque vacío: línea inicial', () => {
    const e = error(() => parseEntidad([], 30));
    expect(e.linea).toBe(30);
    expect(e.mensaje).toMatch(/vacío/i);
    expect(error(() => parseEntidad(['', '  '], 31)).linea).toBe(31);
  });

  it('atributo desconocido en una RES (del fixture): línea del atributo en spec.md', () => {
    const { lines, linea } = bloque('entidad', 'Cuenta');
    const i = lines.findIndex((l) => l.trim().startsWith('requisitos: R-07'));
    const rota = lines.map((l, n) => (n === i ? '      inventado: x' : l));
    const e = error(() => parseEntidad(rota, linea));
    expect(e.linea).toBe(linea + i);
    expect(e.mensaje).toMatch(/inventado/);
    expect(e.mensaje).toMatch(/RES-01/);
  });

  it('atributo que no es de una CC (mensaje en un cálculo): línea del atributo', () => {
    const lineas = [
      'E',
      '  calculados:',
      '    CC-01 · total',
      '      cuando: siempre',
      '      mensaje: "no va aquí"',
    ];
    const e = error(() => parseEntidad(lineas, 50));
    expect(e.linea).toBe(54);
    expect(e.mensaje).toMatch(/mensaje/);
  });

  it('campo sin tipo: línea del campo', () => {
    const e = error(() => parseEntidad(['E', '  a: texto', '', '  b:'], 10));
    expect(e.linea).toBe(13);
    expect(e.mensaje).toMatch(/«b»/);
    expect(e.mensaje).toMatch(/tipo/);
  });

  it('campo cuya definición empieza por coma (tipo vacío): línea del campo', () => {
    expect(error(() => parseEntidad(['E', '  a: , requerido'], 10)).linea).toBe(
      11,
    );
  });

  it('relación mal formada: línea de la relación', () => {
    const lineas = [
      'E',
      '  relaciones:',
      '    tiene 0..N Cuenta',
      '    pertenece Cliente',
    ];
    const e = error(() => parseEntidad(lineas, 20));
    expect(e.linea).toBe(23);
    expect(e.mensaje).toMatch(/pertenece Cliente/);
  });

  it('relación sin destino o con cardinalidad inválida también falla', () => {
    expect(
      error(() => parseEntidad(['E', '  relaciones:', '    tiene 0..N'], 1))
        .linea,
    ).toBe(3);
    expect(
      error(() =>
        parseEntidad(['E', '  relaciones:', '    tiene mucho Cuenta'], 1),
      ).linea,
    ).toBe(3);
  });
});

describe('parseSpec con el registro por defecto: entidades', () => {
  it('una entidad llega a modelo.entidades', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```entidad\nCliente\n  id: entero, calculado\n```\n',
    );
    expect(errores).toEqual([]);
    expect(modelo.entidades).toEqual([
      {
        nombre: 'Cliente',
        descripcion: '',
        campos: [
          {
            nombre: 'id',
            tipo: 'entero',
            mods: ['calculado'],
            nota: '',
            calculado: true,
            linea: 5,
          },
        ],
        relaciones: [],
        restricciones: [],
        calculados: [],
        linea: 4,
      },
    ]);
  });

  it('un error de la entidad sale en errores con la línea real de spec.md y se salta el bloque', () => {
    // 1 «# T», 3 «```entidad», 4 «Cliente», 5 «id: entero», 6 «nombre:» (sin tipo)
    const { modelo, errores } = parseSpec(
      '# T\n\n```entidad\nCliente\n  id: entero\n  nombre:\n```\n',
    );
    expect(modelo.entidades).toEqual([]);
    expect(errores).toHaveLength(1);
    expect(errores[0]).toBeInstanceOf(ErrorConversion);
    expect(errores[0].linea).toBe(6);
  });

  it('el error de un atributo de RES, dentro de un spec con front-matter, cuenta las líneas del original', () => {
    const md = [
      '---', // 1
      'a: b', // 2
      '---', // 3
      '# T', // 4
      '```entidad', // 5
      'E', // 6
      '  restricciones:', // 7
      '    RES-01 · x', // 8
      '      cuando: nunca', // 9
      '```',
    ].join('\n');
    const { errores } = parseSpec(md);
    expect(errores.map((e) => e.linea)).toEqual([9]);
  });
});
