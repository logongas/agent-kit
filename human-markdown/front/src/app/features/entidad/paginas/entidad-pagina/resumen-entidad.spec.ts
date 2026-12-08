import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { resumenDeEntidad } from './resumen-entidad';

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
          { nombre: 'titular', tipo: 'texto' },
          { nombre: 'saldo', tipo: 'decimal' },
        ],
        relaciones: [{ verbo: 'tiene', cardinalidad: '0..N', destino: 'Movimiento' }],
        operaciones: [
          { nombre: 'Crear', actor: 'Cliente', actores: ['Cliente'] },
          { nombre: 'Cerrar', actor: 'Gestor', actores: ['Gestor'] },
          { nombre: 'Borrar', noSePermite: 'las cuentas no se borran' },
        ],
      },
      { nombre: 'Movimiento', campos: [{ nombre: 'importe', tipo: 'decimal' }], operaciones: [{ nombre: 'Crear', actor: 'Cliente', actores: ['Cliente'] }] },
      { nombre: 'Vacia', campos: [] },
    ],
  },
  casosUso: [],
  pantallas: { lista: [] },
};

describe('resumenDeEntidad', () => {
  const m = new Especificacion(json);
  const entidad = (nombre: string) => m.entidades.find((e) => e.nombre === nombre)!;

  it('cuenta los campos más las relaciones y las operaciones permitidas', () => {
    // 2 campos + 1 relación; 2 operaciones permitidas (Borrar «no se permite» no cuenta)
    expect(resumenDeEntidad(m, entidad('Cuenta'))).toBe('3 campos · 2 operaciones');
  });

  it('usa el singular con uno', () => {
    expect(resumenDeEntidad(m, entidad('Movimiento'))).toBe('1 campo · 1 operación');
  });

  it('una entidad sin nada dice «0 campos · 0 operaciones»', () => {
    expect(resumenDeEntidad(m, entidad('Vacia'))).toBe('0 campos · 0 operaciones');
  });
});
