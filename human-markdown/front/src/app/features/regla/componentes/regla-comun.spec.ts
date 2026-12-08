import { Regla } from '../../../core/spec/modelo';
import { askDeRegla, CABECERAS_REGLAS } from './regla-comun';

function regla(parcial: Partial<Regla>): Regla {
  return { id: 'VAL-01', tipo: 'VAL', texto: 'El saldo es suficiente', ejemplos: [], requisitos: [], raw: { id: 'VAL-01', texto: '' }, ...parcial };
}

describe('askDeRegla', () => {
  it('lleva el nombre del tipo en minúsculas, el id y el texto entre comillas', () => {
    expect(askDeRegla(regla({ id: 'VAL-04', texto: 'Hay saldo' }))).toBe('validación VAL-04 «Hay saldo»');
  });

  it.each([
    ['RN', 'regla de negocio'],
    ['RES', 'restricción'],
    ['CC', 'campo calculado'],
    ['RUI', 'regla de pantalla'],
  ] as const)('el de un %s usa «%s»', (tipo, nombre) => {
    expect(askDeRegla(regla({ id: `${tipo}-02`, tipo, texto: 'X' }))).toBe(`${nombre} ${tipo}-02 «X»`);
  });

  it('con un tipo desconocido usa el propio tipo en minúsculas', () => {
    expect(askDeRegla(regla({ id: 'ZZ-01', tipo: 'ZZ' as Regla['tipo'], texto: 'X' }))).toBe('zz ZZ-01 «X»');
  });
});

describe('CABECERAS_REGLAS', () => {
  it('tiene una cabecera para val, rn, res y cc', () => {
    expect(Object.keys(CABECERAS_REGLAS)).toEqual(['val', 'rn', 'res', 'cc']);
  });

  it.each([
    ['val', '✋ Antes comprueba', 'si algo falla, no cambia nada y se ve el mensaje', 'peligro'],
    ['rn', '⚙ Después hace', 'automáticamente, una vez aceptada', 'acento'],
    ['res', '🔒 Siempre se cumple', 'en todas sus acciones', 'neutro'],
    ['cc', '🧮 Lo calcula el sistema', 'nadie lo escribe', 'neutro'],
  ] as const)('la de %s tiene el título «%s», su nota y el tono %s', (tipo, titulo, nota, tono) => {
    expect(CABECERAS_REGLAS[tipo]).toEqual({ titulo, nota, tono });
  });
});
