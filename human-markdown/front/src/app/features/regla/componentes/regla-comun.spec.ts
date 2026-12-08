import { Regla } from '../../../core/spec/modelo';
import { askDeRegla, CABECERAS_REGLAS, rutaPropietario, tituloPropietario } from './regla-comun';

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

describe('rutaPropietario', () => {
  it('la de una regla de una operación lleva a su entidad', () => {
    expect(rutaPropietario(regla({ entidad: 'Cuenta', accion: 'Crear' }))).toEqual(['/entidades', 'Cuenta']);
  });

  it('la de una regla de entidad lleva a la entidad', () => {
    expect(rutaPropietario(regla({ id: 'RES-01', tipo: 'RES', entidad: 'Cuenta' }))).toEqual(['/entidades', 'Cuenta']);
  });

  it('la de una regla de pantalla lleva a la pantalla', () => {
    expect(rutaPropietario(regla({ id: 'RUI-01', tipo: 'RUI', pantalla: 'P-03' }))).toEqual(['/pantallas', 'P-03']);
  });

  it('si tiene pantalla y entidad, gana la pantalla', () => {
    expect(rutaPropietario(regla({ pantalla: 'P-03', entidad: 'Cuenta' }))).toEqual(['/pantallas', 'P-03']);
  });

  it('sin pantalla ni entidad lleva a una entidad sin nombre', () => {
    expect(rutaPropietario(regla({}))).toEqual(['/entidades', '']);
  });
});

describe('tituloPropietario', () => {
  it('el de una regla de una operación o de una entidad nombra la entidad', () => {
    expect(tituloPropietario(regla({ entidad: 'Cuenta', accion: 'Crear' }))).toBe('Ver la entidad Cuenta');
    expect(tituloPropietario(regla({ id: 'RES-01', tipo: 'RES', entidad: 'Cuenta' }))).toBe('Ver la entidad Cuenta');
  });

  it('el de una regla de pantalla es «Ver la pantalla»', () => {
    expect(tituloPropietario(regla({ id: 'RUI-01', tipo: 'RUI', pantalla: 'P-03' }))).toBe('Ver la pantalla');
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
