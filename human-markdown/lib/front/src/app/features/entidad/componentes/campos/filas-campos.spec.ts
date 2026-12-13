import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { filasDeCampos } from './filas-campos';

function crear(): Especificacion {
  const json: SpecJson = {
    formato: 'human-spec/spec@1',
    meta: { proyecto: 'Banco', modulo: 'Cuentas' },
    titulo: 'Banco',
    resumen: '',
    problema: '',
    actores: [],
    requisitos: [],
    datos: {
      entidades: [
        {
          nombre: 'Cuenta',
          campos: [
            { nombre: 'iban', tipo: 'texto', tamano: 24, condiciones: ['requerido', '> 0'], nota: 'Ver VAL-01' },
            { nombre: 'saldo', tipo: 'decimal', nota: 'Siempre positivo (RES-01)' },
            { nombre: 'estado', tipo: 'enum', valores: ['ABIERTA', 'CERRADA', 'BLOQUEADA'], condiciones: ['requerido'] },
            { nombre: 'codigo', tipo: 'texto', calculado: true, condiciones: ['requerido'] },
          ],
          relaciones: [
            { verbo: 'tiene', cardinalidad: '1', destino: 'Titular' },
            { verbo: 'tiene', cardinalidad: '0..1', destino: 'Gestor' },
            { verbo: 'origina', cardinalidad: '0..N', destino: 'Movimiento' },
            { verbo: 'retiene', cardinalidad: '1..N', destino: 'Retencion' },
            { verbo: 'comparte', cardinalidad: '1..3', destino: 'Autorizado' },
            { verbo: 'tiene', cardinalidad: '2', destino: 'Firmante' },
          ],
          restricciones: [
            { id: 'RES-01', texto: 'No negativo', campo: 'saldo' },
            { id: 'RES-02', texto: 'IBAN con 24 caracteres', campo: 'iban' },
            { id: 'RES-03', texto: 'Una cuenta por IBAN' },
            { id: 'RES-04', texto: 'El código tiene el formato esperado', campo: 'codigo' },
          ],
          operaciones: [{ nombre: 'Crear', valida: [{ id: 'VAL-01', texto: 'IBAN válido', campo: 'iban' }, { id: 'VAL-02', texto: 'IBAN único', campo: 'iban' }] }],
        },
        { nombre: 'Titular', campos: [{ nombre: 'nombre', tipo: 'texto' }] },
      ],
    },
    estados: [
      {
        entidad: 'Cuenta',
        transiciones: [
          { desde: '[*]', hasta: 'Abierta' },
          { desde: 'Abierta', hasta: 'Cerrada' },
          { desde: 'Abierta', hasta: 'Bloqueada' },
        ],
      },
    ],
    casosUso: [],
    pantallas: { lista: [] },
  };
  return new Especificacion(json);
}

describe('filasDeCampos', () => {
  const m = crear();
  const cuenta = m.entidad('Cuenta')!;
  const filas = filasDeCampos(m, cuenta);
  const fila = (nombre: string) => filas.find((f) => f.nombre === nombre)!;

  it('primero los campos y después las relaciones, una fila por cada uno', () => {
    expect(filas).toHaveLength(10);
    expect(filas.slice(0, 4).map((f) => f.relacion)).toEqual([false, false, false, false]);
    expect(filas.slice(4).every((f) => f.relacion)).toBe(true);
  });

  it('un campo normal lleva nombre, tipo, restricciones y nota libre', () => {
    expect(fila('iban')).toMatchObject({ nombre: 'iban', tipo: 'texto(24)', restricciones: 'requerido · > 0', notas: 'Ver VAL-01', calculado: false, relacion: false });
    expect(fila('iban').tipoEnlace).toBeUndefined();
    expect(fila('iban').tipoTexto).toBeUndefined();
  });

  it('un campo normal no lleva «mods», que son de las relaciones', () => {
    expect(fila('iban').mods).toBe('');
  });

  it('un campo sin restricciones tiene restricciones vacío', () => {
    expect(fila('saldo').restricciones).toBe('');
  });

  it('las RES de campo del campo van en reglasCampo, estén o no en la nota', () => {
    expect(fila('iban').reglasCampo.map((r) => r.id)).toEqual(['RES-02']);
    expect(fila('saldo').reglasCampo.map((r) => r.id)).toEqual(['RES-01']);
    expect(fila('saldo').notas).toBe('Siempre positivo (RES-01)');
  });

  it('un campo sin RES de campo tiene reglasCampo vacío', () => {
    expect(fila('estado').reglasCampo).toEqual([]);
  });

  it('el campo de estado enlaza a su diagrama y enseña sus valores en las restricciones, no en las notas', () => {
    expect(fila('estado')).toMatchObject({
      tipo: 'enum',
      tipoEnlace: ['/estados', 'Cuenta'],
      tipoTexto: 'Enumerado EstadoCuenta',
      notas: '',
      restricciones: 'requerido · Valores: ABIERTA · CERRADA · BLOQUEADA',
      relacion: false,
    });
  });

  it('un enum que no es el estado no enlaza, pero también enseña sus valores', () => {
    const sinEstados = new Especificacion({ ...m.json, estados: [] });
    const f = filasDeCampos(sinEstados, sinEstados.entidad('Cuenta')!).find((x) => x.nombre === 'estado')!;
    expect(f.tipoEnlace).toBeUndefined();
    expect(f.tipo).toBe('enum');
    expect(f.notas).toBe('');
    expect(f.restricciones).toBe('requerido · Valores: ABIERTA · CERRADA · BLOQUEADA');
  });

  it('un enum sin condiciones solo dice sus valores', () => {
    const sinCondiciones = new Especificacion({
      ...m.json,
      datos: { entidades: [{ nombre: 'Cuenta', campos: [{ nombre: 'tipo', tipo: 'enum', valores: ['A', 'B'] }] }] },
    });
    expect(filasDeCampos(sinCondiciones, sinCondiciones.entidad('Cuenta')!)[0].restricciones).toBe('Valores: A · B');
  });

  it('un campo calculado también lleva sus condiciones y sus RES: son el contrato de su CC', () => {
    expect(fila('codigo')).toMatchObject({ calculado: true, restricciones: 'requerido' });
    expect(fila('codigo').reglasCampo.map((r) => r.id)).toEqual(['RES-04']);
    expect(fila('iban').calculado).toBe(false);
  });

  describe('relaciones', () => {
    it('cardinalidad 1: obligatoria, con el nombre de la entidad en minúscula inicial', () => {
      expect(fila('titular')).toMatchObject({ tipo: 'Titular', tipoTexto: 'Titular', mods: 'obligatorio', notas: '', relacion: true, restricciones: '', calculado: false, reglasCampo: [] });
    });

    it('cardinalidad 0..1: opcional', () => {
      expect(fila('gestor')).toMatchObject({ tipo: 'Gestor', mods: 'opcional' });
    });

    it('cardinalidad 0..N: lista en plural y «0 o más»', () => {
      expect(fila('movimientos')).toMatchObject({ nombre: 'movimientos', tipo: 'Lista de Movimientos', tipoTexto: 'Lista de Movimientos', mods: '0 o más' });
    });

    it('cardinalidad 1..N: lista y «1 o más» (plural en «es» tras consonante)', () => {
      expect(fila('retenciones')).toMatchObject({ tipo: 'Lista de Retenciones', mods: '1 o más' });
    });

    it('cardinalidad con tope (1..3): lista y «1 a 3»', () => {
      expect(fila('autorizados')).toMatchObject({ tipo: 'Lista de Autorizados', mods: '1 a 3' });
    });

    it('cardinalidad fija mayor que uno (2) sin «N»: se trata como un solo destino y se deja tal cual', () => {
      expect(fila('firmante')).toMatchObject({ tipo: 'Firmante', mods: '2' });
    });

    it('lleva la entidad destino, que es la que pinta su chip', () => {
      expect(fila('titular').destino).toBe(m.entidad('Titular'));
      expect(fila('titular').tipoEnlace).toBeUndefined();
    });

    it('si el destino no existe no lleva entidad', () => {
      expect(fila('gestor').destino).toBeUndefined();
    });
  });

  it('con una lista de campos pinta esos y las relaciones de la entidad', () => {
    expect(filasDeCampos(m, cuenta, [cuenta.campos[1]]).map((f) => f.nombre)).toEqual([
      'saldo',
      'titular',
      'gestor',
      'movimientos',
      'retenciones',
      'autorizados',
      'firmante',
    ]);
  });

  it('una entidad sin relaciones solo tiene campos', () => {
    const filasTitular = filasDeCampos(m, m.entidad('Titular')!);
    expect(filasTitular.map((f) => f.nombre)).toEqual(['nombre']);
  });
});
