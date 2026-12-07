import { SpecJson } from '../../api/spec/spec.model';
import { Especificacion } from './modelo';
import { diagramaActivo, elegir } from './seleccion';

/** SpecJson mínimo con 3 entidades, 3 pantallas y dos diagramas declarados de cada tipo, con elementos solapados. */
function crear(conDiagramas = true): Especificacion {
  const j = {
    formato: 'human-spec/spec@1',
    meta: { proyecto: 'Banco', modulo: 'Cuentas' },
    titulo: 'Banco',
    actores: [],
    requisitos: [],
    datos: {
      entidades: [{ nombre: 'Cuenta', campos: [] }, { nombre: 'Movimiento', campos: [] }, { nombre: 'Titular', campos: [] }],
      ...(conDiagramas
        ? {
            diagramas: [
              { nombre: 'Núcleo', entidades: ['Cuenta', 'Movimiento'] },
              { nombre: 'Personas', entidades: ['Titular', 'Cuenta'] },
            ],
          }
        : {}),
    },
    casosUso: [],
    pantallas: {
      lista: [
        { id: 'P-01', nombre: 'Lista', filas: [] },
        { id: 'P-02', nombre: 'Detalle', filas: [] },
        { id: 'P-03', nombre: 'Alta', filas: [] },
      ],
      ...(conDiagramas
        ? {
            diagramas: [
              { nombre: 'Consulta', pantallas: ['P-01', 'P-02'] },
              { nombre: 'Edición', pantallas: ['P-02', 'P-03'] },
            ],
          }
        : {}),
    },
  } as unknown as SpecJson;
  return new Especificacion(j);
}

describe('elegir', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const claveDe = (x: { id: string }) => x.id;

  it('devuelve el elemento con esa clave', () => {
    expect(elegir(items, 'b', claveDe)).toBe(items[1]);
  });

  it('sin clave (undefined, null o vacía) devuelve el primero', () => {
    expect(elegir(items, undefined, claveDe)).toBe(items[0]);
    expect(elegir(items, null, claveDe)).toBe(items[0]);
    expect(elegir(items, '', claveDe)).toBe(items[0]);
  });

  it('con una clave que no existe devuelve el primero', () => {
    expect(elegir(items, 'z', claveDe)).toBe(items[0]);
  });

  it('con la lista vacía devuelve undefined', () => {
    expect(elegir([], 'a', claveDe)).toBeUndefined();
    expect(elegir([], undefined, claveDe)).toBeUndefined();
  });
});

describe('diagramaActivo', () => {
  const m = crear();

  it('sin nombre ni elemento devuelve el primer diagrama', () => {
    expect(diagramaActivo(m, 'entidades').nombre).toBe('Núcleo');
    expect(diagramaActivo(m, 'pantallas').nombre).toBe('Consulta');
    expect(diagramaActivo(m, 'entidades', null, null).nombre).toBe('Núcleo');
    expect(diagramaActivo(m, 'entidades', '', '').nombre).toBe('Núcleo');
  });

  it('con nombre devuelve ese diagrama', () => {
    expect(diagramaActivo(m, 'entidades', 'Personas').nombre).toBe('Personas');
    expect(diagramaActivo(m, 'pantallas', 'Edición').nombre).toBe('Edición');
  });

  it('con el nombre del diagrama completo devuelve el completo', () => {
    const d = diagramaActivo(m, 'entidades', 'Diagrama completo');
    expect(d.completo).toBe(true);
    expect(d.items).toEqual(['Cuenta', 'Movimiento', 'Titular']);
  });

  it('con un nombre desconocido devuelve el primero', () => {
    expect(diagramaActivo(m, 'entidades', 'Nada').nombre).toBe('Núcleo');
  });

  it('con nombre y un elemento que sale en él, devuelve ese diagrama', () => {
    expect(diagramaActivo(m, 'entidades', 'Personas', 'Cuenta').nombre).toBe('Personas');
    expect(diagramaActivo(m, 'pantallas', 'Edición', 'P-02').nombre).toBe('Edición');
  });

  it('con nombre y un elemento que no sale en él, devuelve el primer diagrama que lo tiene', () => {
    expect(diagramaActivo(m, 'entidades', 'Núcleo', 'Titular').nombre).toBe('Personas');
    expect(diagramaActivo(m, 'pantallas', 'Consulta', 'P-03').nombre).toBe('Edición');
  });

  it('sin nombre y con un elemento devuelve el primer diagrama declarado que lo tiene', () => {
    expect(diagramaActivo(m, 'entidades', undefined, 'Cuenta').nombre).toBe('Núcleo');
    expect(diagramaActivo(m, 'entidades', undefined, 'Titular').nombre).toBe('Personas');
  });

  it('con el completo nombrado y el elemento en él devuelve el completo; sin nombre prefiere un declarado que lo tenga', () => {
    expect(diagramaActivo(m, 'pantallas', 'Diagrama completo', 'P-03').nombre).toBe('Diagrama completo');
    expect(diagramaActivo(m, 'pantallas', undefined, 'P-03').completo).toBe(false);
  });

  it('con un elemento que no sale en ningún diagrama cae al nombrado o al primero', () => {
    expect(diagramaActivo(m, 'entidades', 'Personas', 'Fantasma').nombre).toBe('Personas');
    expect(diagramaActivo(m, 'entidades', undefined, 'Fantasma').nombre).toBe('Núcleo');
    expect(diagramaActivo(m, 'entidades', 'Nada', 'Fantasma').nombre).toBe('Núcleo');
  });

  it('sin diagramas declarados solo existe el completo y siempre es el devuelto', () => {
    const v = crear(false);
    expect(diagramaActivo(v, 'entidades').nombre).toBe('Todas las entidades');
    expect(diagramaActivo(v, 'entidades', 'Otro', 'Cuenta').completo).toBe(true);
    expect(diagramaActivo(v, 'pantallas', undefined, 'P-02').nombre).toBe('Todas las pantallas');
  });
});
