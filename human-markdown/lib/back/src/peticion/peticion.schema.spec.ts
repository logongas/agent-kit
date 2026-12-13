import { peticionSchema } from './peticion.schema.js';

describe('peticionSchema', () => {
  it('acepta un mensaje y lo devuelve sin espacios a los lados', () => {
    expect(peticionSchema.parse({ mensaje: '  Cambia el R-01\n' })).toEqual({
      mensaje: 'Cambia el R-01',
    });
  });

  it('conserva los saltos de línea de dentro del mensaje', () => {
    expect(peticionSchema.parse({ mensaje: 'a\n\nb' })).toEqual({
      mensaje: 'a\n\nb',
    });
  });

  it('no es estricto: ignora el panel y cualquier otra clave', () => {
    expect(
      peticionSchema.parse({ mensaje: 'hola', panel: 'w9:p9', otra: 1 }),
    ).toEqual({ mensaje: 'hola' });
  });

  it.each([
    ['vacío', ''],
    ['solo espacios', '   \n\t '],
  ])('rechaza un mensaje %s con la ruta mensaje', (_n, mensaje) => {
    const resultado = peticionSchema.safeParse({ mensaje });

    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues.map((i) => i.path.join('.'))).toEqual([
      'mensaje',
    ]);
  });

  it.each([
    ['sin mensaje', {}],
    ['mensaje no texto', { mensaje: 3 }],
    ['mensaje null', { mensaje: null }],
    ['un texto', 'hola'],
    ['null', null],
    ['un array', [{ mensaje: 'hola' }]],
  ])('rechaza el cuerpo %s', (_n, cuerpo) => {
    expect(peticionSchema.safeParse(cuerpo).success).toBe(false);
  });
});
