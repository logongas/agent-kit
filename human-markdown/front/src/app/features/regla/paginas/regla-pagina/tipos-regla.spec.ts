import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { gruposDeReglas, resolverGrupoRegla } from './tipos-regla';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'saldo', tipo: 'decimal' }],
        restricciones: [{ id: 'RES-01', texto: 'El saldo no es negativo' }],
        calculados: [{ id: 'CC-01', texto: 'saldoTotal' }],
        operaciones: [
          {
            nombre: 'Retirar',
            valida: [
              { id: 'VAL-01', texto: 'Hay saldo' },
              { id: 'VAL-02', texto: 'El importe es positivo' },
            ],
            hace: [{ id: 'RN-01', texto: 'Resta el importe' }],
          },
        ],
      },
    ],
  },
  casosUso: [],
  pantallas: { lista: [{ id: 'P-01', nombre: 'Mis cuentas', ui: [{ id: 'RUI-01', texto: 'Se oculta el saldo' }] }] },
};

describe('gruposDeReglas', () => {
  const m = new Especificacion(json);

  it('devuelve los cinco grupos en el orden VAL, RN, RES, CC, RUI', () => {
    expect(gruposDeReglas(m).map((g) => g.tipo)).toEqual(['VAL', 'RN', 'RES', 'CC', 'RUI']);
  });

  it('cada grupo trae su nombre y lo que significa', () => {
    expect(gruposDeReglas(m).map((g) => [g.nombre, g.que])).toEqual([
      ['Validaciones', 'se comprueban antes; si fallan, no cambia nada'],
      ['Reglas de negocio', 'lo que el sistema hace después'],
      ['Restricciones', 'se cumplen siempre'],
      ['Campos calculados', 'los pone el sistema'],
      ['Reglas de pantalla', 'solo cambian lo que se ve'],
    ]);
  });

  it('cada grupo trae las reglas de su tipo', () => {
    const ids = gruposDeReglas(m).map((g) => g.reglas.map((r) => r.id));
    expect(ids).toEqual([['VAL-01', 'VAL-02'], ['RN-01'], ['RES-01'], ['CC-01'], ['RUI-01']]);
  });

  it('con una spec sin reglas devuelve los cinco grupos vacíos', () => {
    const vacio = new Especificacion({ ...json, datos: { entidades: [] }, pantallas: { lista: [] } });
    const grupos = gruposDeReglas(vacio);
    expect(grupos).toHaveLength(5);
    expect(grupos.every((g) => g.reglas.length === 0)).toBe(true);
  });
});

describe('resolverGrupoRegla', () => {
  const m = new Especificacion(json);

  it.each([undefined, null, ''])('sin id (%s) elige el primer grupo y no destaca', (id) => {
    const r = resolverGrupoRegla(m, id);
    expect(r.grupo.tipo).toBe('VAL');
    expect(r.destacar).toBeNull();
  });

  it.each(['VAL', 'RN', 'RES', 'CC', 'RUI'] as const)('el tipo %s elige su grupo sin destacar nada', (tipo) => {
    const r = resolverGrupoRegla(m, tipo);
    expect(r.grupo.tipo).toBe(tipo);
    expect(r.destacar).toBeNull();
  });

  it('el id de una regla elige el grupo de su tipo y la destaca', () => {
    expect(resolverGrupoRegla(m, 'RES-01')).toMatchObject({ destacar: 'RES-01' });
    expect(resolverGrupoRegla(m, 'RES-01').grupo.tipo).toBe('RES');
    expect(resolverGrupoRegla(m, 'VAL-02').grupo.tipo).toBe('VAL');
    expect(resolverGrupoRegla(m, 'RUI-01').grupo.tipo).toBe('RUI');
  });

  it('un id desconocido elige el primer grupo y no destaca', () => {
    const r = resolverGrupoRegla(m, 'VAL-99');
    expect(r.grupo.tipo).toBe('VAL');
    expect(r.destacar).toBeNull();
  });

  it('el grupo devuelto trae sus reglas', () => {
    expect(resolverGrupoRegla(m, 'RN').grupo.reglas.map((r) => r.id)).toEqual(['RN-01']);
  });
});
