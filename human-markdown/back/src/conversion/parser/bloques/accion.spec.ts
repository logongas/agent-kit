import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ErrorConversion } from '../helpers.js';
import { parseSpec } from '../parse-spec.js';
import { parseAccion } from './accion.js';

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
  const { lines, linea } = bloque('accion', titulo);
  return parseAccion(lines, linea);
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

describe('parseAccion: bloques reales de banco-cuentas (modelo del prototipo, sin _txt)', () => {
  it('Cuenta · Cerrar: tres VAL (mensaje, campo, ejemplos) y una RN con su contexto', () => {
    // Modelo calculado con hs-core.js del prototipo sobre este bloque.
    expect(parseDelFixture('Cuenta · Cerrar')).toEqual({
      entidad: 'Cuenta',
      nombre: 'Cerrar',
      key: 'Cuenta.Cerrar',
      actor: 'Cliente',
      requisitos: ['R-08'],
      linea: 146,
      lineaActor: 147,
      lineaRequisitos: 148,
      envia: 'nada',
      valida: [
        {
          id: 'VAL-01',
          linea: 151,
          tipo: 'VAL',
          texto: 'La cuenta está abierta',
          ejemplos: [],
          requisitos: [],
          entidad: 'Cuenta',
          accion: 'Cerrar',
          mensaje: 'La cuenta ya está cerrada',
          nombre: 'La cuenta está abierta',
        },
        {
          id: 'VAL-02',
          linea: 153,
          tipo: 'VAL',
          texto: 'El saldo es 0 €',
          ejemplos: [
            'saldo 0 €, sin retenciones → se cierra',
            'saldo 15 € → no se cierra',
          ],
          requisitos: [],
          entidad: 'Cuenta',
          accion: 'Cerrar',
          campo: 'saldo',
          mensaje: 'Solo se puede cerrar una cuenta con saldo 0 €',
          nombre: 'El saldo es 0 €',
        },
        {
          id: 'VAL-03',
          linea: 158,
          tipo: 'VAL',
          texto: 'No hay retenciones pendientes',
          ejemplos: [],
          requisitos: [],
          entidad: 'Cuenta',
          accion: 'Cerrar',
          mensaje: 'No se puede cerrar: hay retenciones pendientes de cobro',
          nombre: 'No hay retenciones pendientes',
        },
      ],
      hace: [
        {
          id: 'RN-03',
          linea: 161,
          tipo: 'RN',
          texto: 'Sus tarjetas pasan a CANCELADA',
          ejemplos: [],
          requisitos: [],
          entidad: 'Cuenta',
          accion: 'Cerrar',
          nombre: 'Sus tarjetas pasan a CANCELADA',
        },
      ],
    });
  });

  it('Cuenta · Crear: solo RN (una con ejemplo); valida vacío', () => {
    expect(parseDelFixture('Cuenta · Crear')).toEqual({
      entidad: 'Cuenta',
      nombre: 'Crear',
      key: 'Cuenta.Crear',
      actor: 'Cliente',
      requisitos: ['R-02'],
      linea: 123,
      lineaActor: 124,
      lineaRequisitos: 125,
      envia: 'nada — todos los datos los pone el banco',
      valida: [],
      hace: [
        {
          id: 'RN-01',
          linea: 128,
          tipo: 'RN',
          texto: 'Crea la cuenta al momento, sin que nadie la apruebe',
          ejemplos: [],
          requisitos: [],
          entidad: 'Cuenta',
          accion: 'Crear',
          nombre: 'Crea la cuenta al momento, sin que nadie la apruebe',
        },
        {
          id: 'RN-02',
          linea: 129,
          tipo: 'RN',
          texto: 'Crea el movimiento «Regalo de bienvenida» de +1.000 €',
          ejemplos: [
            'Ana abre su 2ª cuenta → aparece en el listado con 1.000,00 €',
          ],
          requisitos: [],
          entidad: 'Cuenta',
          accion: 'Crear',
          nombre: 'Crea el movimiento «Regalo de bienvenida» de +1.000 €',
        },
      ],
    });
  });

  it('Cuenta · Leer: alcance', () => {
    expect(parseDelFixture('Cuenta · Leer')).toEqual({
      entidad: 'Cuenta',
      nombre: 'Leer',
      key: 'Cuenta.Leer',
      actor: 'Cliente',
      requisitos: ['R-01'],
      linea: 134,
      lineaActor: 135,
      lineaRequisitos: 136,
      envia: '',
      valida: [],
      hace: [],
      alcance: 'solo sus cuentas, también las cerradas',
    });
  });

  it('Cuenta · Borrar: operación no permitida (no)', () => {
    expect(parseDelFixture('Cuenta · Borrar')).toEqual({
      entidad: 'Cuenta',
      nombre: 'Borrar',
      key: 'Cuenta.Borrar',
      actor: '',
      requisitos: [],
      linea: 141,
      envia: '',
      valida: [],
      hace: [],
      no: 'una cuenta no se borra; se cierra (Cerrar) y sigue en el listado',
    });
  });
});

describe('parseAccion: casos límite', () => {
  it('solo la cabecera: todo vacío y la clave Entidad.Nombre', () => {
    expect(parseAccion(['Cuenta · Abrir'], 1)).toEqual({
      entidad: 'Cuenta',
      nombre: 'Abrir',
      key: 'Cuenta.Abrir',
      linea: 1,
      actor: '',
      requisitos: [],
      envia: '',
      valida: [],
      hace: [],
    });
  });

  it('recorta la cabecera y un « · » extra va al nombre', () => {
    const a = parseAccion(['  Cuenta  ·  Cerrar · ya  '], 1);
    expect(a.entidad).toBe('Cuenta');
    expect(a.nombre).toBe('Cerrar · ya');
    expect(a.key).toBe('Cuenta.Cerrar · ya');
  });

  it('claves sin sangrar valen igual; las desconocidas se ignoran', () => {
    const a = parseAccion(
      [
        'Cuenta · Abrir',
        'actor: Cliente',
        'requisitos: R-01, R-02',
        'foo: bar',
      ],
      1,
    );
    expect(a.actor).toBe('Cliente');
    expect(a.requisitos).toEqual(['R-01', 'R-02']);
    expect(a).not.toHaveProperty('foo');
  });

  it('valida: y hace: sin reglas debajo dejan listas vacías; otras claves hijas no se leen como reglas', () => {
    const a = parseAccion(['E · A', '  valida:', '  hace:'], 1);
    expect(a.valida).toEqual([]);
    expect(a.hace).toEqual([]);
  });

  it('un segundo valida: sustituye al primero (como en el prototipo)', () => {
    const a = parseAccion(
      [
        'E · A',
        '  valida:',
        '    VAL-01 · uno',
        '  valida:',
        '    VAL-02 · dos',
      ],
      1,
    );
    expect(a.valida.map((r) => r.id)).toEqual(['VAL-02']);
  });

  it('las reglas llevan entidad y accion; campo y mensaje de VAL; calculo con tilde', () => {
    const a = parseAccion(
      [
        'E · A',
        '  valida:',
        '    VAL-01 · algo',
        '      campo: x',
        '      mensaje: "no vale"',
        '      requisitos: R-01, R-02',
      ],
      1,
    );
    expect(a.valida[0]).toMatchObject({
      entidad: 'E',
      accion: 'A',
      campo: 'x',
      mensaje: 'no vale',
      requisitos: ['R-01', 'R-02'],
    });
  });
});

describe('parseAccion: errores con su línea', () => {
  it('bloque vacío: línea inicial', () => {
    const e = error(() => parseAccion([], 30));
    expect(e.linea).toBe(30);
    expect(e.mensaje).toMatch(/vacío/i);
    expect(error(() => parseAccion(['', ' '], 31)).linea).toBe(31);
  });

  it('cabecera sin « · »: línea de la cabecera (no la inicial si hay líneas en blanco antes)', () => {
    const e = error(() => parseAccion(['', 'Cuenta Cerrar', '  actor: X'], 20));
    expect(e.linea).toBe(21);
    expect(e.mensaje).toMatch(/Cuenta Cerrar/);
  });

  it('cabecera con entidad vacía o con nombre vacío', () => {
    expect(error(() => parseAccion(['Cuenta · '], 5)).linea).toBe(5);
    expect(error(() => parseAccion(['Cuenta ·'], 5)).linea).toBe(5);
    expect(error(() => parseAccion([' · Cerrar'], 5)).linea).toBe(5);
  });

  it('atributo desconocido en una VAL (del fixture): línea del atributo en spec.md', () => {
    const { lines, linea } = bloque('accion', 'Cuenta · Cerrar');
    expect(linea).toBe(146);
    const i = lines.findIndex((l) => l.trim() === 'campo: saldo');
    const rota = lines.map((l, n) => (n === i ? '      cuando: nunca' : l));
    const e = error(() => parseAccion(rota, linea));
    expect(e.linea).toBe(linea + i);
    expect(e.mensaje).toMatch(/cuando/);
    expect(e.mensaje).toMatch(/VAL-02/);
  });

  it('atributo desconocido en una RN (mensaje no es de RN): línea del atributo', () => {
    const lineas = [
      'Cuenta · Crear',
      '  hace:',
      '    RN-01 · crea',
      '      ejemplo: ok',
      '      mensaje: "no va"',
    ];
    const e = error(() => parseAccion(lineas, 100));
    expect(e.linea).toBe(104);
    expect(e.mensaje).toMatch(/RN-01/);
  });
});

describe('parseSpec con el registro por defecto: acciones', () => {
  it('una acción llega a modelo.acciones con su clave', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```accion\nCuenta · Leer\n  actor: Cliente\n```\n',
    );
    expect(errores).toEqual([]);
    expect(modelo.acciones).toEqual([
      {
        entidad: 'Cuenta',
        nombre: 'Leer',
        key: 'Cuenta.Leer',
        linea: 4,
        lineaActor: 5,
        actor: 'Cliente',
        requisitos: [],
        envia: '',
        valida: [],
        hace: [],
      },
    ]);
  });

  it('un error de la acción sale en errores con la línea real de spec.md y se salta el bloque', () => {
    // 3 «```accion», 4 cabecera sin « · »
    const { modelo, errores } = parseSpec(
      '# T\n\n```accion\nCuenta Leer\n  actor: Cliente\n```\n',
    );
    expect(modelo.acciones).toEqual([]);
    expect(errores).toHaveLength(1);
    expect(errores[0]).toBeInstanceOf(ErrorConversion);
    expect(errores[0].linea).toBe(4);
  });

  it('un atributo desconocido de una VAL: línea del atributo en el documento', () => {
    const md = [
      '# T', // 1
      '', // 2
      '```accion', // 3
      'Cuenta · Cerrar', // 4
      '  valida:', // 5
      '    VAL-01 · abierta', // 6
      '      inventado: x', // 7
      '```',
    ].join('\n');
    expect(parseSpec(md).errores.map((e) => e.linea)).toEqual([7]);
  });
});
