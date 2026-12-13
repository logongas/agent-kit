import { SpecJson } from '../../api/spec/spec.model';
import { Especificacion } from '../spec/modelo';
import { gruposProgreso } from './progreso-grupos';

function jsonCompleto(): SpecJson {
  return {
    formato: 'human-spec/spec@1',
    meta: { proyecto: 'Banco', modulo: 'Cuentas' },
    titulo: 'Banco',
    resumen: 'Resumen',
    problema: 'Problema',
    actores: [{ nombre: 'Cliente', icono: 'persona' }, { nombre: 'Banco', icono: 'empresa' }],
    requisitos: [{ id: 'R-01', texto: 'Uno', prioridad: 'imprescindible' }],
    datos: {
      entidades: [
        {
          nombre: 'Cuenta',
          campos: [{ nombre: 'saldo', tipo: 'decimal' }, { nombre: 'estado', tipo: 'enum', valores: ['A', 'B'] }],
          restricciones: [{ id: 'RES-01', texto: 'a' }],
          calculados: [{ id: 'CC-01', texto: 'saldo' }],
          operaciones: [
            { nombre: 'Crear', valida: [{ id: 'VAL-01', texto: 'v' }] },
            { nombre: 'Cerrar', hace: [{ id: 'RN-01', texto: 'n' }] },
          ],
        },
      ],
      diagramas: [{ nombre: 'Solo cuenta', entidades: ['Cuenta'] }],
    },
    estados: [{ entidad: 'Cuenta', transiciones: [{ desde: 'A', hasta: 'B' }] }],
    casosUso: [
      {
        id: 'CU-01',
        nombre: 'Cerrar',
        actor: 'Cliente',
        actores: ['Cliente'],
        pantallas: ['P-01'],
        pasos: [],
        escenarios: [{ id: 'ESC-01', nombre: 'Feliz', tipo: 'feliz', pasos: [], espera: [] }],
      },
    ],
    pantallas: { lista: [{ id: 'P-01', nombre: 'Cuentas', ui: [{ id: 'RUI-01', texto: 'u' }] }] },
    supuestos: [{ id: 'S-01', texto: 's' }],
    preguntas: [{ id: 'Q-01', texto: 'q' }],
  };
}

const modelo = (modificar?: (j: SpecJson) => void) => {
  const j = jsonCompleto();
  modificar?.(j);
  return new Especificacion(j);
};

const tipos = (m: Especificacion) => Object.fromEntries(gruposProgreso(m).flatMap((g) => g.tipos.map((t) => [t.nombre, t])));

describe('gruposProgreso', () => {
  it('los grupos salen en el orden de la vista Progreso', () => {
    expect(gruposProgreso(modelo()).map((g) => g.nombre)).toEqual(['Contexto', 'Entidades', 'Pantallas', 'Casos de uso', 'Pendiente']);
  });

  it('los tipos de cada grupo, en orden', () => {
    const g = gruposProgreso(modelo());
    expect(g[0].tipos.map((t) => t.nombre)).toEqual(['Contexto', 'Actores', 'Requisitos']);
    expect(g[1].tipos.map((t) => t.nombre)).toEqual([
      'Entidades',
      'Restricciones (RES)',
      'Campos calculados (CC)',
      'Operaciones',
      'Validaciones (VAL)',
      'Reglas de negocio (RN)',
      'Estados',
      'Diagramas de entidades',
    ]);
    expect(g[2].tipos.map((t) => t.nombre)).toEqual(['Pantallas', 'Comportamiento de la vista (RUI)', 'Diagramas de pantallas']);
    expect(g[3].tipos.map((t) => t.nombre)).toEqual(['Casos de uso', 'Dibujos de flujo', 'Escenarios']);
    expect(g[4].tipos.map((t) => t.nombre)).toEqual(['Supuestos y preguntas']);
  });

  it('las claves de cada tipo', () => {
    const t = tipos(modelo());
    expect(t['Contexto'].claves).toEqual(['seccion:Resumen', 'seccion:Problema']);
    expect(t['Actores'].claves).toEqual(['actor:Cliente', 'actor:Banco']);
    expect(t['Requisitos'].claves).toEqual(['R-01']);
    expect(t['Entidades'].claves).toEqual(['entidad:Cuenta']);
    expect(t['Restricciones (RES)'].claves).toEqual(['RES-01']);
    expect(t['Campos calculados (CC)'].claves).toEqual(['CC-01']);
    expect(t['Validaciones (VAL)'].claves).toEqual(['VAL-01']);
    expect(t['Reglas de negocio (RN)'].claves).toEqual(['RN-01']);
    expect(t['Estados'].claves).toEqual(['estados:Cuenta']);
    expect(t['Pantallas'].claves).toEqual(['P-01']);
    expect(t['Comportamiento de la vista (RUI)'].claves).toEqual(['RUI-01']);
    expect(t['Casos de uso'].claves).toEqual(['CU-01']);
    expect(t['Dibujos de flujo'].claves).toEqual(['flujo:CU-01']);
    expect(t['Escenarios'].claves).toEqual(['ESC-01']);
    expect(t['Supuestos y preguntas'].claves).toEqual(['S-01', 'Q-01']);
  });

  it('Restricciones (RES) cuenta solo las de entidad, no las de campo (que se revisan con su entidad)', () => {
    const m = modelo((j) => {
      j.datos.entidades[0].restricciones!.push({ id: 'RES-02', texto: 'Saldo >= 0', campo: 'saldo' });
    });
    expect(m.reglasDeTipo('RES').map((r) => r.id)).toEqual(['RES-01']);
    expect(tipos(m)['Restricciones (RES)'].claves).toEqual(['RES-01']);
  });

  it('sin RES de entidad no sale el tipo aunque haya RES de campo', () => {
    const t = tipos(
      modelo((j) => {
        j.datos.entidades[0].restricciones = [{ id: 'RES-02', texto: 'Saldo >= 0', campo: 'saldo' }];
      }),
    );
    expect(t['Restricciones (RES)']).toBeUndefined();
  });

  it('las operaciones incluyen las cuatro básicas (también las implícitas) y las propias', () => {
    expect(tipos(modelo())['Operaciones'].claves).toEqual([
      'accion:Cuenta.Crear',
      'accion:Cuenta.Leer',
      'accion:Cuenta.Modificar',
      'accion:Cuenta.Borrar',
      'accion:Cuenta.Cerrar',
    ]);
  });

  it('los diagramas usan la clave de revisado: los declarados con su nombre y, sin ninguno, la del que lo tiene todo', () => {
    const t = tipos(modelo());
    expect(t['Diagramas de entidades'].claves).toEqual(['diagrama:entidades/Solo cuenta']);
    expect(t['Diagramas de pantallas'].claves).toEqual(['diagrama:pantallas']);
  });

  it('cada tipo apunta a la vista que lo enseña', () => {
    const t = tipos(modelo());
    expect(t['Contexto'].vista).toBe('contexto');
    expect(t['Actores'].vista).toBe('actores');
    expect(t['Requisitos'].vista).toBe('requisitos');
    expect(t['Entidades'].vista).toBe('entidades');
    expect(t['Operaciones'].vista).toBe('entidades');
    expect(t['Restricciones (RES)'].vista).toBe('reglas');
    expect(t['Campos calculados (CC)'].vista).toBe('reglas');
    expect(t['Validaciones (VAL)'].vista).toBe('reglas');
    expect(t['Reglas de negocio (RN)'].vista).toBe('reglas');
    expect(t['Comportamiento de la vista (RUI)'].vista).toBe('reglas');
    expect(t['Estados'].vista).toBe('estados');
    expect(t['Diagramas de entidades'].vista).toBe('diagramas-entidades');
    expect(t['Pantallas'].vista).toBe('pantallas');
    expect(t['Diagramas de pantallas'].vista).toBe('diagramas-pantallas');
    expect(t['Casos de uso'].vista).toBe('casos');
    expect(t['Dibujos de flujo'].vista).toBe('casos');
    expect(t['Escenarios'].vista).toBe('casos');
    expect(t['Supuestos y preguntas'].vista).toBe('pendiente');
  });

  it('solo el tipo de supuestos y preguntas es «pendiente»', () => {
    const todos = gruposProgreso(modelo()).flatMap((g) => g.tipos);
    expect(todos.filter((t) => t.pendiente).map((t) => t.nombre)).toEqual(['Supuestos y preguntas']);
  });

  it('descarta los tipos sin claves', () => {
    const t = tipos(
      modelo((j) => {
        j.problema = '';
        j.estados = [];
        delete j.datos.entidades[0].restricciones;
        delete j.datos.entidades[0].calculados;
      }),
    );
    expect(t['Contexto'].claves).toEqual(['seccion:Resumen']);
    expect(t['Estados']).toBeUndefined();
    expect(t['Restricciones (RES)']).toBeUndefined();
    expect(t['Campos calculados (CC)']).toBeUndefined();
    expect(t['Validaciones (VAL)']).toBeDefined();
  });

  it('descarta los grupos sin tipos', () => {
    const grupos = gruposProgreso(
      modelo((j) => {
        j.supuestos = [];
        j.preguntas = [];
        j.casosUso = [];
      }),
    );
    expect(grupos.map((g) => g.nombre)).toEqual(['Contexto', 'Entidades', 'Pantallas']);
  });

  it('un contexto sin resumen ni problema desaparece pero sigue el grupo si hay actores', () => {
    const grupos = gruposProgreso(
      modelo((j) => {
        j.resumen = '';
        j.problema = '';
      }),
    );
    expect(grupos[0].tipos.map((t) => t.nombre)).toEqual(['Actores', 'Requisitos']);
  });

  it('una spec casi vacía solo tiene el diagrama completo de entidades', () => {
    const grupos = gruposProgreso(
      modelo((j) => {
        j.resumen = '';
        j.problema = '';
        j.actores = [];
        j.requisitos = [];
        j.datos = { entidades: [] };
        j.estados = [];
        j.casosUso = [];
        j.pantallas = { lista: [] };
        j.supuestos = [];
        j.preguntas = [];
      }),
    );
    expect(grupos.flatMap((g) => g.tipos.map((t) => t.nombre))).toEqual(['Diagramas de entidades', 'Diagramas de pantallas']);
  });
});
