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
        restricciones: [
          { id: 'RES-01', texto: 'El saldo no es negativo' },
          { id: 'RES-02', texto: 'El saldo tiene dos decimales', campo: 'saldo' },
        ],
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

  it('cada grupo trae su nombre', () => {
    expect(gruposDeReglas(m).map((g) => g.nombre)).toEqual(['Validaciones', 'Reglas de negocio', 'Restricciones', 'Campos calculados', 'Reglas de pantalla']);
  });

  it('cada grupo trae las reglas de su tipo', () => {
    const ids = gruposDeReglas(m).map((g) => g.reglas.map((r) => r.id));
    expect(ids).toEqual([['VAL-01', 'VAL-02'], ['RN-01'], ['RES-01'], ['CC-01'], ['RUI-01']]);
  });

  it('el grupo RES solo trae las RES de entidad, no las de campo', () => {
    expect(gruposDeReglas(m).find((g) => g.tipo === 'RES')!.reglas.map((r) => r.id)).toEqual(['RES-01']);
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

  it('el id de una RES de campo no destaca nada y pide redirigir a esa regla', () => {
    const r = resolverGrupoRegla(m, 'RES-02');
    expect(r.destacar).toBeNull();
    expect(r.redirigir).toMatchObject({ id: 'RES-02', entidad: 'Cuenta', campo: 'saldo' });
    expect(r.grupo.reglas.map((x) => x.id)).toEqual(['RES-01']);
  });

  it('el resto de ids y los tipos no piden redirigir', () => {
    for (const id of ['RES', 'RES-01', 'VAL-01', 'XX-99', undefined]) expect(resolverGrupoRegla(m, id).redirigir).toBeNull();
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
