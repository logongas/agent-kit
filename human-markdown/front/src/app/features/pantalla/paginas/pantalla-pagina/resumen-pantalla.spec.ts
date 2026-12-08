import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { resumenDePantalla } from './resumen-pantalla';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [
    { id: 'CU-01', nombre: 'Abrir cuenta', actor: 'Cliente', actores: ['Cliente'], pantallas: ['P-01'], pasos: [{ n: '1', texto: 'Entra', pantalla: 'P-01' }] },
    { id: 'CU-02', nombre: 'Cerrar cuenta', actor: 'Cliente', actores: ['Cliente'], pantallas: ['P-01', 'P-02'], pasos: [{ n: '1', texto: 'Entra', pantalla: 'P-01' }] },
    { id: 'CU-03', nombre: 'Otro', actor: 'Cliente', actores: ['Cliente'], pantallas: [], pasos: [{ n: '1', texto: 'Hace' }] },
  ],
  pantallas: {
    lista: [
      { id: 'P-01', nombre: 'Mis cuentas', filas: [[[{ tipo: 'titulo', textos: ['Mis cuentas'] }]]] },
      { id: 'P-02', nombre: 'Detalle', filas: [[[{ tipo: 'titulo', textos: ['Detalle'] }]]] },
      { id: 'P-03', nombre: 'Huérfana', filas: [[[{ tipo: 'titulo', textos: ['Huérfana'] }]]] },
    ],
  },
};

describe('resumenDePantalla', () => {
  const m = new Especificacion(json);
  const pantalla = (id: string) => m.pantalla(id)!;

  it('con varios casos de uso, sus ids separados por coma y en orden', () => {
    expect(resumenDePantalla(m, pantalla('P-01'))).toBe('CU-01, CU-02');
  });

  it('con un solo caso de uso, solo su id', () => {
    expect(resumenDePantalla(m, pantalla('P-02'))).toBe('CU-02');
  });

  it('sin casos de uso dice «ningún caso de uso»', () => {
    expect(resumenDePantalla(m, pantalla('P-03'))).toBe('ningún caso de uso');
  });
});
