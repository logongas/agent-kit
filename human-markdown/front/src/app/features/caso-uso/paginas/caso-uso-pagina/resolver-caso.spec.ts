import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { resolverCaso, resumenDeCaso } from './resolver-caso';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [
    {
      id: 'CU-01',
      nombre: 'Consultar mis cuentas',
      actor: 'Cliente',
      actores: ['Cliente'],
      pantallas: [],
      pasos: [
        { n: '1', texto: 'Entra' },
        { n: '2', texto: 'Ve sus cuentas' },
        { n: '3', texto: 'Sale' },
      ],
      alternativas: [{ n: '2a', texto: 'No tiene cuentas' }],
      escenarios: [
        { id: 'ESC-01', nombre: 'Ve sus cuentas', tipo: 'feliz', pasos: [], espera: [] },
        { id: 'ESC-02', nombre: 'No tiene cuentas', tipo: 'alternativa', pasos: [], espera: [] },
      ],
    },
    {
      id: 'CU-02',
      nombre: 'Abrir cuenta',
      actor: 'Cliente',
      actores: ['Cliente'],
      pantallas: [],
      pasos: [{ n: '1', texto: 'Entra' }],
      escenarios: [{ id: 'ESC-03', nombre: 'Abre una', tipo: 'feliz', pasos: [], espera: [] }],
    },
    { id: 'CU-03', nombre: 'Cerrar cuenta', actor: 'Cliente', actores: ['Cliente'], pantallas: [], pasos: [] },
  ],
  pantallas: { lista: [] },
};

describe('resolverCaso', () => {
  const m = new Especificacion(json);

  it('un CU sin pestaña devuelve su caso y pestaña null (la recordada)', () => {
    const r = resolverCaso(m, 'CU-02', null);
    expect(r.caso!.id).toBe('CU-02');
    expect(r.pestana).toBeNull();
    expect(r.destacar).toBeNull();
  });

  it('un CU con undefined como pestaña también devuelve null', () => {
    expect(resolverCaso(m, 'CU-02', undefined).pestana).toBeNull();
  });

  it.each(['flujo', 'escenarios'] as const)('un CU con la pestaña «%s» de la URL la respeta', (pestana) => {
    const r = resolverCaso(m, 'CU-01', pestana);
    expect(r.caso!.id).toBe('CU-01');
    expect(r.pestana).toBe(pestana);
    expect(r.destacar).toBeNull();
  });

  it('una pestaña desconocida se trata como si no hubiera', () => {
    expect(resolverCaso(m, 'CU-01', 'otra').pestana).toBeNull();
  });

  it('un ESC elige el caso del escenario, la pestaña escenarios y lo destaca', () => {
    expect(resolverCaso(m, 'ESC-03', null)).toMatchObject({ pestana: 'escenarios', destacar: 'ESC-03' });
    expect(resolverCaso(m, 'ESC-03', null).caso!.id).toBe('CU-02');
    expect(resolverCaso(m, 'ESC-02', null).caso!.id).toBe('CU-01');
  });

  it('un ESC fuerza la pestaña escenarios aunque la URL traiga otra', () => {
    expect(resolverCaso(m, 'ESC-01', 'flujo').pestana).toBe('escenarios');
  });

  it('un id desconocido elige el primer caso, con la pestaña de la URL y sin destacar', () => {
    const r = resolverCaso(m, 'CU-99', 'escenarios');
    expect(r.caso!.id).toBe('CU-01');
    expect(r.pestana).toBe('escenarios');
    expect(r.destacar).toBeNull();
    expect(resolverCaso(m, 'ESC-99', null)).toMatchObject({ pestana: null, destacar: null });
  });

  it.each([undefined, null, ''])('sin id (%s) elige el primer caso', (id) => {
    const r = resolverCaso(m, id, null);
    expect(r.caso!.id).toBe('CU-01');
    expect(r.pestana).toBeNull();
    expect(r.destacar).toBeNull();
  });

  it('sin casos, el caso es undefined', () => {
    const vacio = new Especificacion({ ...json, casosUso: [] });
    expect(resolverCaso(vacio, 'CU-01', null).caso).toBeUndefined();
    expect(resolverCaso(vacio, undefined, null).caso).toBeUndefined();
  });
});

describe('resumenDeCaso', () => {
  const m = new Especificacion(json);

  it('cuenta pasos, alternativas y escenarios en plural', () => {
    expect(resumenDeCaso(m, m.caso('CU-01')!)).toBe('3 pasos · 1 alternativa · 2 escenarios');
  });

  it('usa el singular cuando hay uno', () => {
    expect(resumenDeCaso(m, m.caso('CU-02')!)).toBe('1 paso · 0 alternativas · 1 escenario');
  });

  it('con cero de todo usa el plural', () => {
    expect(resumenDeCaso(m, m.caso('CU-03')!)).toBe('0 pasos · 0 alternativas · 0 escenarios');
  });
});
