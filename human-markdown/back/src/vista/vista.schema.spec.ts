import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SpecValidatorService } from '../conversion/spec-validator.service.js';
import { cambiosVistaSchema } from './vista.schema.js';

const FIXTURE = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../../test/fixtures/banco-cuentas/spec.json'),
    'utf8',
  ),
) as Record<string, unknown>;

const HUELLA = 'a1b2c3d4';

/** Rutas (`a.b.c`) de los errores de Zod al validar `cuerpo`; vacío si es válido. */
function rutasConError(cuerpo: unknown): string[] {
  const resultado = cambiosVistaSchema.safeParse(cuerpo);
  if (resultado.success) return [];
  return resultado.error.issues.map((i) => i.path.join('.'));
}

const esValido = (cuerpo: unknown) =>
  cambiosVistaSchema.safeParse(cuerpo).success;

describe('cambiosVistaSchema', () => {
  describe('cuerpos válidos', () => {
    it('acepta un revisado con la huella', () => {
      expect(esValido({ revisado: { 'R-01': { huella: HUELLA } } })).toBe(true);
    });

    it.each(['confirmado', 'corregido', 'respondido'])(
      'acepta un pendiente decidido como %s, con y sin texto',
      (decision) => {
        expect(
          esValido({ pendiente: { 'S-01': { huella: HUELLA, decision } } }),
        ).toBe(true);
        expect(
          esValido({
            pendiente: { 'Q-02': { huella: HUELLA, decision, texto: 'ok' } },
          }),
        ).toBe(true);
      },
    );

    it('acepta posiciones de un diagrama, con coordenadas enteras (también negativas y 0)', () => {
      expect(
        esValido({
          posiciones: {
            'diagramas-entidades/Cuentas': {
              Cuenta: { x: 0, y: -40 },
              Cliente: { x: 260, y: 40 },
            },
          },
        }),
      ).toBe(true);
    });

    it('acepta varios mapas a la vez', () => {
      expect(
        esValido({
          revisado: { 'R-01': { huella: HUELLA } },
          pendiente: { 'S-01': { huella: HUELLA, decision: 'confirmado' } },
          posiciones: { 'estados/Cuenta': { __start: { x: 1, y: 2 } } },
        }),
      ).toBe(true);
    });

    it('acepta un mapa vacío si hay otro con contenido, y un mapa vacío solo', () => {
      expect(esValido({ revisado: {}, pendiente: { 'S-01': null } })).toBe(
        true,
      );
      expect(esValido({ revisado: {} })).toBe(true);
    });
  });

  describe('null borra', () => {
    it('admite null como valor de cada clave de los tres mapas', () => {
      expect(
        esValido({
          revisado: { 'R-01': null },
          pendiente: { 'Q-01': null },
          posiciones: { 'diagramas-pantallas': null },
        }),
      ).toBe(true);
    });

    it('no admite null como mapa entero', () => {
      for (const mapa of ['revisado', 'pendiente', 'posiciones']) {
        expect(esValido({ [mapa]: null })).toBe(false);
      }
    });

    it('un nodo de posiciones no admite null (solo el diagrama)', () => {
      expect(
        esValido({ posiciones: { 'estados/Cuenta': { Abierta: null } } }),
      ).toBe(false);
    });
  });

  describe('al menos uno de los tres', () => {
    it('rechaza {} con un mensaje en la raíz', () => {
      const resultado = cambiosVistaSchema.safeParse({});
      expect(resultado.success).toBe(false);
      expect(resultado.error?.issues).toHaveLength(1);
      expect(resultado.error?.issues[0]?.message).toMatch(
        /revisado, pendiente o posiciones/,
      );
    });

    it('rechaza un cuerpo con los tres mapas a undefined', () => {
      expect(
        esValido({
          revisado: undefined,
          pendiente: undefined,
          posiciones: undefined,
        }),
      ).toBe(false);
    });
  });

  describe('tipo del cuerpo', () => {
    it.each([[null], [[]], ['texto'], [5], [undefined]])(
      'rechaza %j',
      (cuerpo) => {
        expect(esValido(cuerpo)).toBe(false);
      },
    );
  });

  describe('strict: claves extra', () => {
    it('rechaza una clave extra en la raíz', () => {
      expect(rutasConError({ revisado: {}, extra: 1 })).toContain('');
    });

    it('rechaza fecha en una marca de revisado (la pone el back)', () => {
      expect(
        esValido({
          revisado: { 'R-01': { huella: HUELLA, fecha: '2026-12-07' } },
        }),
      ).toBe(false);
    });

    it('rechaza una clave extra en un pendiente', () => {
      expect(
        esValido({
          pendiente: {
            'S-01': { huella: HUELLA, decision: 'confirmado', otra: 1 },
          },
        }),
      ).toBe(false);
    });

    it('rechaza una clave extra en un punto', () => {
      expect(
        esValido({
          posiciones: { 'estados/Cuenta': { A: { x: 1, y: 2, z: 3 } } },
        }),
      ).toBe(false);
    });

    it('rechaza un punto sin x o sin y', () => {
      expect(
        esValido({ posiciones: { 'estados/Cuenta': { A: { x: 1 } } } }),
      ).toBe(false);
      expect(
        esValido({ posiciones: { 'estados/Cuenta': { A: { y: 1 } } } }),
      ).toBe(false);
    });
  });

  describe('huella', () => {
    it.each([
      ['corta', 'abc1234'],
      ['larga', 'abc123456'],
      ['con mayúsculas', 'ABCDEF12'],
      ['no hexadecimal', 'ghijklmn'],
      ['con espacios', 'abc123 4'],
      ['vacía', ''],
    ])('rechaza una huella %s', (_nombre, valor) => {
      expect(
        rutasConError({ revisado: { 'R-01': { huella: valor } } }),
      ).toEqual(['revisado.R-01.huella']);
      expect(
        rutasConError({
          pendiente: { 'S-01': { huella: valor, decision: 'confirmado' } },
        }),
      ).toEqual(['pendiente.S-01.huella']);
    });

    it.each([[123], [null], [undefined]])(
      'rechaza una huella %j que no es texto',
      (valor) => {
        expect(esValido({ revisado: { 'R-01': { huella: valor } } })).toBe(
          false,
        );
      },
    );

    it('rechaza una marca de revisado sin huella', () => {
      expect(esValido({ revisado: { 'R-01': {} } })).toBe(false);
    });

    it('acepta los extremos del patrón: 00000000 y ffffffff', () => {
      expect(
        esValido({
          revisado: {
            'R-01': { huella: '00000000' },
            'R-02': { huella: 'ffffffff' },
          },
        }),
      ).toBe(true);
    });
  });

  describe('decision y texto', () => {
    it('rechaza una decisión desconocida con la ruta de la decisión', () => {
      expect(
        rutasConError({
          pendiente: { 'S-01': { huella: HUELLA, decision: 'aceptado' } },
        }),
      ).toEqual(['pendiente.S-01.decision']);
    });

    it('rechaza un pendiente sin decisión', () => {
      expect(esValido({ pendiente: { 'S-01': { huella: HUELLA } } })).toBe(
        false,
      );
    });

    it('rechaza un texto que no es string', () => {
      expect(
        esValido({
          pendiente: {
            'S-01': { huella: HUELLA, decision: 'corregido', texto: 5 },
          },
        }),
      ).toBe(false);
    });

    it('admite un texto vacío (el schema no le pone mínimo)', () => {
      expect(
        esValido({
          pendiente: {
            'S-01': { huella: HUELLA, decision: 'respondido', texto: '' },
          },
        }),
      ).toBe(true);
    });
  });

  describe('coordenadas', () => {
    it.each([
      ['decimal', 1.5],
      ['texto', '1'],
      ['NaN', Number.NaN],
      ['Infinity', Number.POSITIVE_INFINITY],
      ['null', null],
    ])('rechaza x %s', (_nombre, x) => {
      expect(
        esValido({ posiciones: { 'estados/Cuenta': { A: { x, y: 1 } } } }),
      ).toBe(false);
    });

    it('la ruta del error apunta a la coordenada', () => {
      expect(
        rutasConError({
          posiciones: { 'estados/Cuenta': { A: { x: 1.5, y: 'a' } } },
        }),
      ).toEqual([
        'posiciones.estados/Cuenta.A.x',
        'posiciones.estados/Cuenta.A.y',
      ]);
    });
  });

  describe('varios errores a la vez', () => {
    it('devuelve un error por campo malo, de mapas distintos', () => {
      const rutas = rutasConError({
        revisado: { 'R-01': { huella: 'mal' } },
        pendiente: { 'S-01': { huella: HUELLA, decision: 'nada' } },
        posiciones: { 'estados/Cuenta': { A: { x: 1.5, y: 2 } } },
        extra: true,
      });
      expect(rutas).toEqual(
        expect.arrayContaining([
          'revisado.R-01.huella',
          'pendiente.S-01.decision',
          'posiciones.estados/Cuenta.A.x',
          '',
        ]),
      );
      expect(rutas).toHaveLength(4);
    });
  });

  /**
   * Las claves valen lo mismo que `propertyNames` del `$defs/vista` del schema
   * real: se comprueban con el validador del schema y con Zod.
   */
  describe('patrones de clave frente a schema/spec.schema.json', () => {
    const validador = new SpecValidatorService();

    const errorSchemaVista = (
      mapa: 'revisado' | 'pendiente' | 'posiciones',
      clave: string,
      valor: unknown,
    ): boolean => {
      const spec = {
        ...FIXTURE,
        vista: {
          [mapa]: Object.defineProperty({}, clave, {
            value: valor,
            enumerable: true,
          }),
        },
      };
      return validador.validar(spec).length > 0;
    };

    const marcaSchema = { huella: HUELLA, fecha: '2026-12-07' };
    const pendienteSchema = { huella: HUELLA, decision: 'confirmado' };
    const posicionesSchema = { A: { x: 1, y: 2 } };

    it('el fixture sin tocar es válido para el schema', () => {
      expect(validador.validar(FIXTURE)).toEqual([]);
    });

    const revisadoValidas = [
      'seccion:Resumen',
      'seccion:Problema',
      'actor:Cliente',
      'entidad:Cuenta',
      'accion:Cuenta.Borrar',
      'estados:Cuenta',
      'flujo:CU-01',
      'diagrama:entidades',
      'diagrama:entidades/Cuentas y transferencias',
      'diagrama:pantallas',
      'diagrama:pantallas/Principal',
      'R-01',
      'RES-02',
      'CC-03',
      'VAL-09',
      'RN-10',
      'RUI-11',
      'CU-04',
      'ESC-05',
      'P-06',
    ];
    const revisadoInvalidas = [
      '',
      'S-01',
      'Q-01',
      'R-1',
      'R-001',
      'r-01',
      'X-01',
      'seccion:',
      'actor:',
      'seccion',
      'diagrama:estados',
      'diagrama:entidades/',
      'diagrama:otro/x',
      'diagramas-entidades',
      'Cuenta',
      ' R-01',
      'R-01 ',
    ];

    it.each(revisadoValidas)(
      'revisado: acepta la clave %j (Zod y schema)',
      (clave) => {
        expect(esValido({ revisado: { [clave]: { huella: HUELLA } } })).toBe(
          true,
        );
        expect(errorSchemaVista('revisado', clave, marcaSchema)).toBe(false);
      },
    );

    it.each(revisadoInvalidas)(
      'revisado: rechaza la clave %j (Zod y schema)',
      (clave) => {
        expect(
          rutasConError({ revisado: { [clave]: { huella: HUELLA } } }),
        ).toEqual([`revisado.${clave}`]);
        expect(errorSchemaVista('revisado', clave, marcaSchema)).toBe(true);
      },
    );

    const pendienteValidas = ['S-01', 'S-99', 'Q-00', 'Q-12'];
    const pendienteInvalidas = [
      '',
      'S-1',
      'Q-001',
      'R-01',
      's-01',
      'S01',
      'S-01 ',
      'CU-01',
    ];

    it.each(pendienteValidas)(
      'pendiente: acepta la clave %j (Zod y schema)',
      (clave) => {
        expect(
          esValido({
            pendiente: { [clave]: { huella: HUELLA, decision: 'confirmado' } },
          }),
        ).toBe(true);
        expect(errorSchemaVista('pendiente', clave, pendienteSchema)).toBe(
          false,
        );
      },
    );

    it.each(pendienteInvalidas)(
      'pendiente: rechaza la clave %j (Zod y schema)',
      (clave) => {
        expect(
          rutasConError({
            pendiente: { [clave]: { huella: HUELLA, decision: 'confirmado' } },
          }),
        ).toEqual([`pendiente.${clave}`]);
        expect(errorSchemaVista('pendiente', clave, pendienteSchema)).toBe(
          true,
        );
      },
    );

    const posicionesValidas = [
      'diagramas-entidades',
      'diagramas-entidades/Cuentas y transferencias',
      'diagramas-pantallas',
      'diagramas-pantallas/Principal',
      'estados/Cuenta',
    ];
    const posicionesInvalidas = [
      '',
      'diagramas-estados',
      'diagramas-entidades/',
      'diagramas-otro/x',
      'estados',
      'estados/',
      'diagrama:entidades',
      'Cuenta',
      'entidades',
      'x/diagramas-entidades',
    ];

    it.each(posicionesValidas)(
      'posiciones: acepta la clave %j (Zod y schema)',
      (clave) => {
        expect(esValido({ posiciones: { [clave]: posicionesSchema } })).toBe(
          true,
        );
        expect(errorSchemaVista('posiciones', clave, posicionesSchema)).toBe(
          false,
        );
      },
    );

    it.each(posicionesInvalidas)(
      'posiciones: rechaza la clave %j (Zod y schema)',
      (clave) => {
        expect(
          rutasConError({ posiciones: { [clave]: posicionesSchema } }),
        ).toEqual([`posiciones.${clave}`]);
        expect(errorSchemaVista('posiciones', clave, posicionesSchema)).toBe(
          true,
        );
      },
    );
  });
});
