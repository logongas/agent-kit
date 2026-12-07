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
            { nombre: 'iban', tipo: 'texto', tamano: 24, obligatorio: true, unico: true, nota: 'Ver VAL-01' },
            { nombre: 'saldo', tipo: 'decimal', nota: 'Siempre positivo (RES-01)' },
            { nombre: 'estado', tipo: 'enum', valores: ['ABIERTA', 'CERRADA', 'BLOQUEADA'], obligatorio: true },
          ],
          relaciones: [
            { verbo: 'tiene', cardinalidad: '1', destino: 'Titular' },
            { verbo: 'tiene', cardinalidad: '0..1', destino: 'Gestor' },
            { verbo: 'origina', cardinalidad: '0..N', destino: 'Movimiento' },
            { verbo: 'retiene', cardinalidad: '1..N', destino: 'Retencion' },
            { verbo: 'comparte', cardinalidad: '1..3', destino: 'Autorizado' },
            { verbo: 'tiene', cardinalidad: '2', destino: 'Firmante' },
          ],
          restricciones: [{ id: 'RES-01', texto: 'No negativo', campo: 'saldo' }],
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
  const filas = filasDeCampos(m, cuenta, null);
  const fila = (nombre: string) => filas.find((f) => f.nombre === nombre)!;

  it('primero los campos y después las relaciones, una fila por cada uno', () => {
    expect(filas).toHaveLength(9);
    expect(filas.slice(0, 3).map((f) => f.relacion)).toEqual([false, false, false]);
    expect(filas.slice(3).every((f) => f.relacion)).toBe(true);
  });

  it('un campo normal lleva nombre, tipo, modificadores y nota', () => {
    expect(fila('iban')).toMatchObject({ nombre: 'iban', tipo: 'texto(24)', mods: 'obligatorio · único', notas: 'Ver VAL-01', relacion: false });
    expect(fila('iban').tipoEnlace).toBeUndefined();
    expect(fila('iban').tipoTexto).toBeUndefined();
  });

  it('un campo sin modificadores tiene mods vacío', () => {
    expect(fila('saldo').mods).toBe('');
  });

  it('las reglas del campo que no aparecen en la nota van en reglasExtra', () => {
    expect(fila('iban').reglasExtra).toEqual(['VAL-02']);
    expect(fila('saldo').reglasExtra).toEqual([]);
  });

  it('un campo sin reglas tiene reglasExtra vacío', () => {
    expect(fila('estado').reglasExtra).toEqual([]);
  });

  it('el campo de estado enlaza a su diagrama y enseña los valores como nota', () => {
    expect(fila('estado')).toMatchObject({
      tipo: 'enum(ABIERTA, CERRADA, BLOQUEADA)',
      tipoEnlace: ['/estados', 'Cuenta'],
      tipoTexto: 'Enumerado EstadoCuenta',
      notas: 'ABIERTA, CERRADA, BLOQUEADA',
      mods: 'obligatorio',
      relacion: false,
    });
  });

  it('un enum que no es el estado no enlaza', () => {
    const sinEstados = new Especificacion({ ...m.json, estados: [] });
    const f = filasDeCampos(sinEstados, sinEstados.entidad('Cuenta')!, null).find((x) => x.nombre === 'estado')!;
    expect(f.tipoEnlace).toBeUndefined();
    expect(f.notas).toBe('');
  });

  describe('relaciones', () => {
    it('cardinalidad 1: obligatoria, con el nombre de la entidad en minúscula inicial', () => {
      expect(fila('titular')).toMatchObject({ tipo: 'Titular', tipoTexto: 'Titular', mods: 'obligatorio', notas: '', relacion: true, reglasExtra: [] });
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

    it('el tipo enlaza a la ficha de la entidad destino', () => {
      expect(fila('titular').tipoEnlace).toEqual(['/entidades', 'Titular']);
    });

    it('con diagrama enlaza al diagrama con el destino como parámetro', () => {
      const conDiagrama = filasDeCampos(m, cuenta, 'Cuentas');
      const titular = conDiagrama.find((f) => f.nombre === 'titular')!;
      const movimientos = conDiagrama.find((f) => f.nombre === 'movimientos')!;
      expect(titular.tipoEnlace).toEqual(['/diagramas-entidades', 'Cuentas']);
      expect(titular.tipoParametros).toEqual({ entidad: 'Titular' });
      expect(movimientos.tipoEnlace).toEqual(['/diagramas-entidades', 'Cuentas']);
      expect(movimientos.tipoParametros).toEqual({ entidad: 'Movimiento' });
    });

    it('sin diagrama la relación no lleva parámetros', () => {
      expect(fila('titular').tipoParametros).toBeUndefined();
    });

    it('diagrama no cambia el enlace del campo de estado', () => {
      expect(filasDeCampos(m, cuenta, 'Cuentas').find((f) => f.nombre === 'estado')!.tipoEnlace).toEqual(['/estados', 'Cuenta']);
    });
  });

  it('una entidad sin relaciones solo tiene campos', () => {
    const filasTitular = filasDeCampos(m, m.entidad('Titular')!, null);
    expect(filasTitular.map((f) => f.nombre)).toEqual(['nombre']);
  });
});
