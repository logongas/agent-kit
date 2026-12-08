import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { resumenDeActor } from './resumen-actor';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [
    { nombre: 'Cliente', icono: 'persona' },
    { nombre: 'Gestor', icono: 'persona' },
    { nombre: 'Analista', icono: 'persona' },
    { nombre: 'Auditor', icono: 'persona' },
    { nombre: 'Pasarela', icono: 'sistema', externo: true },
  ],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'titular', tipo: 'texto' }],
        operaciones: [
          { nombre: 'Crear', actor: 'Cliente', actores: ['Cliente'] },
          { nombre: 'Cerrar', actor: 'Cliente', actores: ['Cliente'] },
          { nombre: 'Revisar', actor: 'Gestor', actores: ['Gestor'] },
          { nombre: 'Auditar', actor: 'Auditor', actores: ['Auditor'] },
          { nombre: 'Exportar', actor: 'Auditor', actores: ['Auditor'] },
        ],
      },
    ],
  },
  casosUso: [
    {
      id: 'CU-01',
      nombre: 'Abrir cuenta',
      actor: 'Cliente',
      actores: ['Cliente'],
      pantallas: [],
      pasos: [{ n: '1', texto: 'Se crea', operacion: { entidad: 'Cuenta', operacion: 'Crear' } }],
    },
    { id: 'CU-02', nombre: 'Analizar', actor: 'Analista', actores: ['Analista'], pantallas: [], pasos: [{ n: '1', texto: 'Mira' }] },
    { id: 'CU-03', nombre: 'Auditar uno', actor: 'Auditor', actores: ['Auditor'], pantallas: [], pasos: [{ n: '1', texto: 'Mira' }] },
    { id: 'CU-04', nombre: 'Auditar dos', actor: 'Auditor', actores: ['Auditor'], pantallas: [], pasos: [{ n: '1', texto: 'Mira' }] },
  ],
  pantallas: { lista: [] },
};

describe('resumenDeActor', () => {
  const m = new Especificacion(json);

  it('con casos de uso y operaciones sueltas dice las dos cosas', () => {
    // Cliente: CU-01 (que lanza Crear) y Cerrar, que no lanza ningún paso
    expect(resumenDeActor(m, { nombre: 'Cliente' })).toBe('1 caso de uso · 1 operación');
  });

  it('solo con casos de uso, dice solo los casos', () => {
    expect(resumenDeActor(m, { nombre: 'Analista' })).toBe('1 caso de uso');
  });

  it('solo con operaciones, dice solo las operaciones', () => {
    expect(resumenDeActor(m, { nombre: 'Gestor' })).toBe('1 operación');
  });

  it('usa el plural con varios', () => {
    expect(resumenDeActor(m, { nombre: 'Auditor' })).toBe('2 casos de uso · 2 operaciones');
  });

  it('sin casos ni operaciones dice «sin casos de uso»', () => {
    expect(resumenDeActor(m, { nombre: 'Pasarela' })).toBe('sin casos de uso');
  });

  it('un actor que no existe dice «sin casos de uso»', () => {
    expect(resumenDeActor(m, { nombre: 'Nadie' })).toBe('sin casos de uso');
  });

  it('una operación lanzada por un paso de sus casos no cuenta como suelta', () => {
    const solo: SpecJson = { ...json, datos: { entidades: [{ ...json.datos.entidades[0], operaciones: [{ nombre: 'Crear', actor: 'Cliente', actores: ['Cliente'] }] }] } };
    expect(resumenDeActor(new Especificacion(solo), { nombre: 'Cliente' })).toBe('1 caso de uso');
  });
});
