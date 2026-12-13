import { SpecJson } from '../../api/spec/spec.model';
import { componentesDe, CRUD, Especificacion, propietarioDeRegla, vistasDePestanas } from './modelo';

/** SpecJson mínimo: 3 actores, 5 requisitos, 2 entidades con operaciones y reglas, 3 casos de uso y 2 pantallas. */
function jsonMinimo(): SpecJson {
  return {
    formato: 'human-spec/spec@1',
    meta: { proyecto: 'Banco', modulo: 'Cuentas' },
    titulo: 'Banco',
    resumen: 'Primer párrafo.\n\nSegundo párrafo.',
    problema: 'Duele.',
    actores: [
      { nombre: 'Cliente', icono: 'persona', puede: ['CU-01', 'CU-02', 'Ver sus datos libres', 'R-01'] },
      { nombre: 'Banco', icono: 'empresa', puede: ['CU-02'] },
      { nombre: 'Sistema', icono: 'sistema' },
    ],
    requisitos: [
      { id: 'R-01', texto: 'Crear cuentas', prioridad: 'imprescindible' },
      { id: 'R-02', texto: 'Nada lo cubre', prioridad: 'imprescindible' },
      { id: 'R-03', texto: 'Deseable sin cubrir', prioridad: 'deseable' },
      { id: 'R-04', texto: 'Cerrar cuentas', prioridad: 'imprescindible' },
      { id: 'R-05', texto: 'Saldo no negativo', prioridad: 'imprescindible' },
    ],
    datos: {
      entidades: [
        {
          nombre: 'Cuenta',
          descripcion: 'Una cuenta',
          campos: [
            { nombre: 'iban', tipo: 'texto', tamano: 24 },
            { nombre: 'saldo', tipo: 'decimal' },
            { nombre: 'estado', tipo: 'enum', valores: ['ABIERTA', 'CERRADA'] },
          ],
          relaciones: [{ verbo: 'origina', cardinalidad: '0..N', destino: 'Transferencia' }],
          restricciones: [{ id: 'RES-01', texto: 'El saldo no es negativo', campo: 'saldo', requisitos: ['R-05'] }],
          calculados: [{ id: 'CC-01', texto: 'saldo', calculo: 'suma' }],
          operaciones: [
            { nombre: 'Crear', actor: 'Cliente', actores: ['Cliente'], requisitos: ['R-01'], valida: [{ id: 'VAL-01', texto: 'IBAN válido', campo: 'iban' }] },
            { nombre: 'Borrar', noSePermite: 'Nunca se borra' },
            { nombre: 'Cerrar', actor: 'Cliente', actores: ['Cliente'], hace: [{ id: 'RN-01', texto: 'Cierra la cuenta', requisitos: ['R-04'] }] },
          ],
        },
        {
          nombre: 'Transferencia',
          campos: [{ nombre: 'importe', tipo: 'decimal' }],
          relaciones: [{ verbo: 'sale de', cardinalidad: '1', destino: 'Cuenta' }],
          operaciones: [
            { nombre: 'Enviar', actor: 'Cliente', actores: ['Cliente'] },
            { nombre: 'Revisar', actor: 'Banco', actores: ['Banco'] },
          ],
        },
      ],
      diagramas: [{ nombre: 'Cuentas', entidades: ['Cuenta', 'Fantasma'] }],
    },
    estados: [
      {
        entidad: 'Cuenta',
        transiciones: [
          { desde: '[*]', hasta: 'Abierta' },
          { desde: 'Abierta', hasta: 'Cerrada', etiqueta: 'Cerrar' },
        ],
      },
    ],
    casosUso: [
      {
        id: 'CU-01',
        nombre: 'Cerrar cuenta',
        actor: 'Cliente',
        actores: ['Cliente'],
        requisitos: ['R-04'],
        pantallas: ['P-01', 'P-02'],
        pasos: [
          { n: '1', texto: 'Pulsa Cerrar', pantalla: 'P-02', ocurreEn: 'P-01', esAccion: true, operacion: { entidad: 'Cuenta', operacion: 'Cerrar' }, reglas: ['RN-01'] },
          { n: '2', texto: 'Ve la cuenta cerrada', pantalla: 'P-02', ocurreEn: 'P-02' },
          { n: '3', texto: 'Revisa el saldo', ocurreEn: 'P-02' },
        ],
        alternativas: [{ n: '1b', texto: 'Saldo pendiente -> P-01 muestra error', pantalla: 'P-01', ocurreEn: 'P-01', reglas: ['RES-01'] }],
        escenarios: [{ id: 'ESC-01', nombre: 'Feliz', tipo: 'feliz', prueba: ['RN-01'], pasos: [], espera: [{ texto: 'Cerrada' }] }],
      },
      { id: 'CU-02', nombre: 'Supervisar', actor: 'Banco', actores: ['Banco'], pantallas: ['P-01'], pasos: [{ n: '1', texto: 'Ve la lista', pantalla: 'P-01' }] },
      { id: 'CU-03', nombre: 'Consultar', actor: 'Cliente', actores: ['Cliente'], pantallas: ['P-01'], pasos: [] },
    ],
    pantallas: {
      lista: [
        {
          id: 'P-01',
          nombre: 'Cuentas',
          filas: [[[{ tipo: 'boton', textos: ['Ir'], destino: 'P-02' }, { tipo: 'campo', textos: ['IBAN'] }], [{ tipo: 'tabla', textos: ['a'] }]]],
          ui: [{ id: 'RUI-01', texto: 'Se oculta' }],
          acciones: [
            { entidad: 'Cuenta', nombre: 'Cerrar', cuando: 'al cargar' },
            { entidad: 'Cuenta', nombre: 'Crear', cuando: 'al pulsar «Ir»' },
            { entidad: 'Transferencia', nombre: 'Enviar', cuando: 'al pulsar un elemento' },
            { entidad: 'Cuenta', nombre: 'Crear', cuando: 'al cambiar «IBAN»' },
          ],
          affordances: [{ nombre: 'Ir', destino: 'P-02' }],
        },
        {
          id: 'P-02',
          nombre: 'Detalle',
          datos: ['Cuenta'],
          filas: [[[{ tipo: 'pestanas', textos: ['Datos', 'Movs'] }]]],
          pestanas: [
            { nombre: 'Datos', filas: [[[{ tipo: 'campo', textos: ['saldo'] }]]] },
            { nombre: 'Movs', filas: [[[{ tipo: 'lista', textos: ['m'] }]]] },
          ],
        },
      ],
    },
    supuestos: [{ id: 'S-01', texto: 'La P-02 se abre sin confirmar' }],
    preguntas: [{ id: 'Q-01', texto: '¿Qué pasa en Detalle si no hay saldo?' }, { id: 'Q-02', texto: 'Otra cosa' }],
  };
}

function crear(modificar?: (j: SpecJson) => void): Especificacion {
  const j = jsonMinimo();
  modificar?.(j);
  return new Especificacion(j);
}

const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
const keys = (xs: { key: string }[]) => xs.map((x) => x.key);

describe('Especificacion · índices y búsquedas', () => {
  const m = crear();

  it('parte el resumen en párrafos y descarta los vacíos', () => {
    expect(m.texto.resumen).toEqual(['Primer párrafo.', 'Segundo párrafo.']);
    expect(m.texto.problema).toEqual(['Duele.']);
  });

  it('byId resuelve todos los tipos de id', () => {
    for (const id of ['R-01', 'RES-01', 'CC-01', 'VAL-01', 'RN-01', 'RUI-01', 'CU-01', 'ESC-01', 'P-01', 'S-01', 'Q-01']) {
      expect(m.byId[id], id).toBeDefined();
    }
    expect(m.byId['R-99']).toBeUndefined();
  });

  it('entidad, pantalla, caso, escenario, regla y requisito devuelven undefined si el tipo no coincide', () => {
    expect(m.entidad('Cuenta')?.nombre).toBe('Cuenta');
    expect(m.entidad('Nada')).toBeUndefined();
    expect(m.pantalla('P-01')?.nombre).toBe('Cuentas');
    expect(m.pantalla('CU-01')).toBeUndefined();
    expect(m.caso('CU-01')?.nombre).toBe('Cerrar cuenta');
    expect(m.caso('P-01')).toBeUndefined();
    expect(m.escenario('ESC-01')?.caso).toBe('CU-01');
    expect(m.escenario('CU-01')).toBeUndefined();
    expect(m.regla('VAL-01')?.tipo).toBe('VAL');
    expect(m.regla('R-01')).toBeUndefined();
    expect(m.requisito('R-01')?.texto).toBe('Crear cuentas');
    expect(m.requisito('RN-01')).toBeUndefined();
  });

  it('reunifica las reglas de entidades, operaciones y pantallas con su propietario', () => {
    expect(m.reglas.map((r) => r.id).sort()).toEqual(['CC-01', 'RES-01', 'RN-01', 'RUI-01', 'VAL-01']);
    expect(m.regla('RES-01')).toMatchObject({ entidad: 'Cuenta' });
    expect(m.regla('VAL-01')).toMatchObject({ entidad: 'Cuenta', accion: 'Crear' });
    expect(m.regla('RUI-01')).toMatchObject({ pantalla: 'P-01' });
    expect(m.regla('CC-01')?.campo).toBe('saldo');
  });

  it('accion, accionesDe y accionDeRegla', () => {
    expect(m.accion('Cuenta', 'Cerrar')?.key).toBe('Cuenta.Cerrar');
    expect(m.accion('Cuenta', 'Nada')).toBeUndefined();
    expect(keys(m.accionesDe('Transferencia'))).toEqual(['Transferencia.Enviar', 'Transferencia.Revisar']);
    expect(m.accionDeRegla(m.regla('VAL-01')!)?.key).toBe('Cuenta.Crear');
    expect(m.accionDeRegla(m.regla('RES-01')!)).toBeUndefined();
  });

  it('operacionesDe pone primero las cuatro básicas (las no declaradas son implícitas) y luego las propias', () => {
    const ops = m.operacionesDe('Transferencia');
    expect(ops.map((o) => o.nombre)).toEqual([...CRUD, 'Enviar', 'Revisar']);
    expect(ops.slice(0, 4).every((o) => o.implicita)).toBe(true);
    expect(ops[4].implicita).toBe(false);
    const cuenta = m.operacionesDe('Cuenta');
    expect(cuenta.map((o) => o.nombre)).toEqual([...CRUD, 'Cerrar']);
    expect(cuenta.find((o) => o.nombre === 'Crear')!.implicita).toBe(false);
    expect(cuenta.find((o) => o.nombre === 'Leer')!.implicita).toBe(true);
  });

  it('escenariosDe y escenariosDeRegla', () => {
    expect(ids(m.escenariosDe('CU-01'))).toEqual(['ESC-01']);
    expect(m.escenariosDe('CU-02')).toEqual([]);
    expect(ids(m.escenariosDeRegla('RN-01'))).toEqual(['ESC-01']);
    expect(m.escenariosDeRegla('VAL-01')).toEqual([]);
  });

  it('cada campo sabe de qué entidad es', () => {
    expect(m.entidades.map((e) => e.campos.map((c) => c.entidad))).toEqual([['Cuenta', 'Cuenta', 'Cuenta'], ['Transferencia']]);
  });

  it('campoMencionado devuelve el campo de la entidad', () => {
    expect(m.campoMencionado('Cuenta', 'saldo')).toBe(m.entidad('Cuenta')!.campos[1]);
    expect(m.campoMencionado('Transferencia', 'importe')).toBe(m.entidad('Transferencia')!.campos[0]);
  });

  it.each([
    ['una relación', 'Transferencia', 'cuenta'],
    ['un campo de otra entidad', 'Transferencia', 'saldo'],
    ['de una entidad que no existe', 'Nada', 'saldo'],
  ])('campoMencionado de %s devuelve uno solo con la entidad y el nombre', (_caso, entidad, nombre) => {
    expect(m.campoMencionado(entidad, nombre)).toMatchObject({ entidad, nombre, tipo: '', mods: [], nota: '', calculado: false });
  });

  it('reglasDe filtra por entidad y campo; restriccionesDeCampo da solo las RES de campo de un campo', () => {
    expect(ids(m.reglasDe('Cuenta')).sort()).toEqual(['CC-01', 'RES-01', 'RN-01', 'VAL-01']);
    expect(ids(m.reglasDe('Cuenta', 'saldo'))).toEqual(['RES-01', 'CC-01']);
    expect(ids(m.reglasDe('Cuenta', 'iban'))).toEqual(['VAL-01']);
    expect(ids(m.restriccionesDeCampo('Cuenta', 'saldo'))).toEqual(['RES-01']);
    expect(m.restriccionesDeCampo('Cuenta', 'iban')).toEqual([]);
    expect(m.restriccionesDeCampo('Cuenta', 'noExiste')).toEqual([]);
    expect(m.restriccionesDeCampo('Nada', 'saldo')).toEqual([]);
  });

  it('separa las RES de entidad (sin campo) de las de campo (con campo), y las dos están en reglas y byId', () => {
    const sep = crear((j) =>
      j.datos.entidades[0].restricciones!.push({ id: 'RES-02', texto: 'Una cuenta por IBAN' }, { id: 'RES-03', texto: 'IBAN de 24', campo: 'iban' }),
    );
    const cuenta = sep.entidad('Cuenta')!;
    expect(ids(cuenta.restricciones)).toEqual(['RES-02']);
    expect(ids(cuenta.restriccionesCampo)).toEqual(['RES-01', 'RES-03']);
    expect(ids(sep.restriccionesDeCampo('Cuenta', 'iban'))).toEqual(['RES-03']);
    expect(ids(sep.restriccionesDeCampo('Cuenta', 'saldo'))).toEqual(['RES-01']);
    expect(sep.restriccionesDeCampo('Cuenta', 'iban')[0].campo).toBe('iban');
    expect(sep.regla('RES-03')).toMatchObject({ entidad: 'Cuenta', campo: 'iban' });
    expect(sep.reglas.map((r) => r.id)).toContain('RES-03');
  });

  it('casosDeReq, accionesDeReq, reglasDeReq y casosDePantalla', () => {
    expect(ids(m.casosDeReq('R-04'))).toEqual(['CU-01']);
    expect(keys(m.accionesDeReq('R-01'))).toEqual(['Cuenta.Crear']);
    expect(ids(m.reglasDeReq('R-04'))).toEqual(['RN-01']);
    expect(ids(m.casosDePantalla('P-01'))).toEqual(['CU-01', 'CU-02', 'CU-03']);
    expect(ids(m.casosDePantalla('P-02'))).toEqual(['CU-01']);
  });

  it('una alternativa «1b» convierte el paso «1» en «1a»', () => {
    expect(m.caso('CU-01')!.pasos.map((p) => p.n)).toEqual(['1a', '2', '3']);
    expect(m.caso('CU-02')!.pasos.map((p) => p.n)).toEqual(['1']);
  });

  it('las operaciones de un paso se resuelven en {entidad, nombre}', () => {
    expect(m.caso('CU-01')!.pasos[0].accion).toEqual({ entidad: 'Cuenta', nombre: 'Cerrar' });
    expect(m.caso('CU-01')!.pasos[1].accion).toBeNull();
  });

  it('un JSON sin estados, supuestos, preguntas ni diagramas se construye', () => {
    const v = crear((j) => {
      delete j.estados;
      delete j.supuestos;
      delete j.preguntas;
      delete j.datos.diagramas;
    });
    expect(v.estados).toEqual([]);
    expect(v.supuestos).toEqual([]);
    expect(v.preguntas).toEqual([]);
    expect(v.diagramas.entidades).toEqual([]);
  });
});

describe('Especificacion · pantallas', () => {
  const m = crear();

  it('los pasos leen ocurreEn de spec.json (null si no viene)', () => {
    const cu01 = m.caso('CU-01')!;
    expect(cu01.pasos.map((p) => p.ocurreEn)).toEqual(['P-01', 'P-02', 'P-02']);
    expect(cu01.alternativas[0].ocurreEn).toBe('P-01');
    expect(m.caso('CU-02')!.pasos[0].ocurreEn).toBeNull();
  });

  it('los pasos leen esAccion de spec.json (false si no viene) y las líneas de lo que se espera no lo son', () => {
    expect(m.caso('CU-01')!.pasos.map((p) => p.esAccion)).toEqual([true, false, false]);
    expect(m.caso('CU-01')!.alternativas[0].esAccion).toBe(false);
    expect(m.escenario('ESC-01')!.espera.map((e) => e.esAccion)).toEqual([false]);
  });

  it('la pantalla lee sus acciones declaradas (vacías si no hay)', () => {
    expect(m.pantalla('P-01')!.acciones).toEqual([
      { entidad: 'Cuenta', nombre: 'Cerrar', cuando: 'al cargar' },
      { entidad: 'Cuenta', nombre: 'Crear', cuando: 'al pulsar «Ir»' },
      { entidad: 'Transferencia', nombre: 'Enviar', cuando: 'al pulsar un elemento' },
      { entidad: 'Cuenta', nombre: 'Crear', cuando: 'al cambiar «IBAN»' },
    ]);
    expect(m.pantalla('P-02')!.acciones).toEqual([]);
  });

  it('breadboard devuelve todas las pantallas', () => {
    expect(m.breadboard().map((p) => p.id)).toEqual(['P-01', 'P-02']);
  });

  it('accionesDePantalla da una por operación, en orden de primera aparición, con todos sus «cuándo»', () => {
    const ops = m.accionesDePantalla('P-01');
    expect(ops.map((x) => x.operacion.key)).toEqual(['Cuenta.Cerrar', 'Cuenta.Crear', 'Transferencia.Enviar']);
    expect(ops.map((x) => x.cuando)).toEqual([['al cargar'], ['al pulsar «Ir»', 'al cambiar «IBAN»'], ['al pulsar un elemento']]);
    expect(m.accionesDePantalla('P-02')).toEqual([]);
    expect(m.accionesDePantalla('P-99')).toEqual([]);
  });

  it('datosDePantalla usa la línea «datos» o, si no, las entidades de las operaciones de sus acciones', () => {
    expect(m.datosDePantalla('P-02').map((e) => e.nombre)).toEqual(['Cuenta']);
    expect(m.datosDePantalla('P-01').map((e) => e.nombre)).toEqual(['Cuenta', 'Transferencia']);
  });

  it('pendienteDePantalla busca por id y por nombre', () => {
    expect(m.pendienteDePantalla('P-02').map((x) => x.id).sort()).toEqual(['Q-01', 'S-01']);
    expect(m.pendienteDePantalla('P-01')).toEqual([]);
    expect(m.pendienteDePantalla('P-99')).toEqual([]);
  });

  it('el boceto con pestañas coge lo común y la primera pestaña, y conBoceto lo refleja', () => {
    const p2 = m.pantalla('P-02')!;
    expect(p2.pestanas.map((t) => t.nombre)).toEqual(['Datos', 'Movs']);
    expect(p2.filas).toHaveLength(2);
    expect(p2.filasComunes).toHaveLength(1);
    expect(p2.conBoceto).toBe(true);
    expect(crear((j) => { j.pantallas.lista[0].filas = undefined; }).pantalla('P-01')!.conBoceto).toBe(false);
  });

  it('componentesDe aplana las filas y vistasDePestanas da un boceto por pestaña', () => {
    expect(componentesDe(m.pantalla('P-01')!.filas).map((c) => c.tipo)).toEqual(['boton', 'campo', 'tabla']);
    const sin = m.pantalla('P-01')!;
    expect(vistasDePestanas(sin)).toEqual([sin]);
    const vistas = vistasDePestanas(m.pantalla('P-02')!);
    expect(vistas.map((v) => v.pestana)).toEqual(['Datos', 'Movs']);
    expect(vistas.map((v) => v.filas[0][0][0].activa)).toEqual([0, 1]);
    expect(vistas[1].filas[1][0][0].tipo).toBe('lista');
  });
});

describe('Especificacion · campoDeEstado', () => {
  it('es el enum cuyos valores son los estados del diagrama (sin mayúsculas ni tildes)', () => {
    expect(crear().campoDeEstado('Cuenta')).toBe('estado');
    const v = crear((j) => {
      j.estados![0].transiciones = [{ desde: '[*]', hasta: 'Ábierta' }, { desde: 'Ábierta', hasta: 'cerrada' }];
    });
    expect(v.campoDeEstado('Cuenta')).toBe('estado');
  });

  it('es null si la entidad no tiene estados o no existe', () => {
    const m = crear();
    expect(m.campoDeEstado('Transferencia')).toBeNull();
    expect(m.campoDeEstado('Nada')).toBeNull();
  });

  it('es null si ningún enum coincide con los estados', () => {
    const v = crear((j) => {
      j.estados![0].transiciones = [{ desde: '[*]', hasta: 'Abierta' }, { desde: 'Abierta', hasta: 'Pausada' }];
    });
    expect(v.campoDeEstado('Cuenta')).toBeNull();
  });
});

describe('Especificacion · actores', () => {
  const m = crear();

  it('casosDeActor une los de `puede` y los suyos, en el orden del modelo y sin duplicados', () => {
    expect(ids(m.casosDeActor('Cliente'))).toEqual(['CU-01', 'CU-02', 'CU-03']);
    expect(ids(m.casosDeActor('Banco'))).toEqual(['CU-02']);
  });

  it('casosDeActor ignora lo que no es un caso de uso y devuelve [] sin casos o actor desconocido', () => {
    expect(ids(m.casosDeActor('Sistema'))).toEqual([]);
    expect(m.casosDeActor('Nadie')).toEqual([]);
  });

  it('puedeLibreDeActor solo devuelve lo que no es ningún id conocido', () => {
    expect(m.puedeLibreDeActor('Cliente')).toEqual(['Ver sus datos libres']);
    expect(m.puedeLibreDeActor('Banco')).toEqual([]);
    expect(m.puedeLibreDeActor('Sistema')).toEqual([]);
    expect(m.puedeLibreDeActor('Nadie')).toEqual([]);
  });

  it('operacionesSueltasDeActor excluye las que lanza algún paso de sus casos de uso', () => {
    expect(keys(m.operacionesSueltasDeActor('Cliente'))).toEqual(['Cuenta.Crear', 'Transferencia.Enviar']);
    expect(keys(m.operacionesSueltasDeActor('Banco'))).toEqual(['Transferencia.Revisar']);
    expect(m.operacionesSueltasDeActor('Sistema')).toEqual([]);
  });

  it('una operación lanzada por un caso que el actor no tiene sigue estando suelta', () => {
    const v = crear((j) => {
      j.casosUso[1].pasos = [{ n: '1', texto: 'Ve', pantalla: 'P-01', operacion: { entidad: 'Transferencia', operacion: 'Revisar' } }];
    });
    expect(v.operacionesSueltasDeActor('Banco')).toEqual([]);
    expect(keys(v.operacionesSueltasDeActor('Cliente'))).toContain('Transferencia.Enviar');
  });

  it('casosDeActor y operacionesSueltasDeActor miran `actores`: un `actor` que vale por dos sale en los dos', () => {
    const dos = ['Cliente particular', 'Cliente empresa'];
    const v = crear((j) => {
      j.actores = dos.map((nombre) => ({ nombre, icono: 'persona' as const }));
      j.casosUso.forEach((c) => (c.actores = c.actor === 'Cliente' ? dos : []));
      j.datos.entidades.flatMap((e) => e.operaciones ?? []).forEach((o) => {
        if (o.actor === 'Cliente') o.actores = dos;
      });
    });
    for (const nombre of dos) {
      expect(ids(v.casosDeActor(nombre)), nombre).toEqual(['CU-01', 'CU-03']);
      expect(keys(v.operacionesSueltasDeActor(nombre)), nombre).toEqual(['Cuenta.Crear', 'Transferencia.Enviar']);
    }
    // el texto de `actor` no es el nombre de ningún actor
    expect(v.casosDeActor('Cliente')).toEqual([]);
    expect(v.operacionesSueltasDeActor('Cliente')).toEqual([]);
  });

  it('actoresDe da los actores declarados con esos nombres, en ese orden, y se salta el que no está', () => {
    expect(m.actoresDe(['Banco', 'Nadie', 'Cliente']).map((a) => a.nombre)).toEqual(['Banco', 'Cliente']);
    expect(m.actoresDe([])).toEqual([]);
  });

  it('las operaciones no permitidas y las implícitas no tienen actores', () => {
    expect(m.accion('Cuenta', 'Borrar')!.actores).toEqual([]);
    expect(m.operacionesDe('Cuenta').find((o) => o.implicita)!.actores).toEqual([]);
  });

  it('los actores llevan `puede` siempre como lista', () => {
    expect(m.actores.find((a) => a.nombre === 'Sistema')!.puede).toEqual([]);
  });
});

describe('Especificacion · requisitos', () => {
  const m = crear();

  it('coberturaDeReq junta casos, operaciones y reglas', () => {
    const c = m.coberturaDeReq('R-04');
    expect(ids(c.casos)).toEqual(['CU-01']);
    expect(c.operaciones).toEqual([]);
    expect(ids(c.reglas)).toEqual(['RN-01']);
  });

  it('coberturaDeReq de uno cubierto solo por una operación', () => {
    const c = m.coberturaDeReq('R-01');
    expect(c.casos).toEqual([]);
    expect(keys(c.operaciones)).toEqual(['Cuenta.Crear']);
    expect(c.reglas).toEqual([]);
  });

  it('coberturaDeReq de uno que nadie cubre está vacía', () => {
    expect(m.coberturaDeReq('R-02')).toEqual({ casos: [], operaciones: [], reglas: [] });
    expect(m.coberturaDeReq('R-99')).toEqual({ casos: [], operaciones: [], reglas: [] });
  });

  it('requisitosSinCubrir solo da los imprescindibles que nada cubre (una operación basta, una regla también)', () => {
    expect(ids(m.requisitosSinCubrir())).toEqual(['R-02']);
  });

  it('un imprescindible cubierto solo por una operación no está sin cubrir', () => {
    expect(ids(m.requisitosSinCubrir())).not.toContain('R-01');
    expect(ids(m.requisitosSinCubrir())).not.toContain('R-05');
  });

  it('un deseable sin cubrir no cuenta', () => {
    expect(ids(m.requisitosSinCubrir())).not.toContain('R-03');
  });
});

describe('Especificacion · reglas y operaciones', () => {
  const m = crear();

  it('reglasDeTipo filtra por tipo', () => {
    expect(ids(m.reglasDeTipo('VAL'))).toEqual(['VAL-01']);
    expect(ids(m.reglasDeTipo('RN'))).toEqual(['RN-01']);
    expect(ids(m.reglasDeTipo('CC'))).toEqual(['CC-01']);
    expect(ids(m.reglasDeTipo('RUI'))).toEqual(['RUI-01']);
  });

  it('reglasDeTipo(RES) solo da las RES de entidad: RES-01 lleva campo y no sale', () => {
    expect(m.reglasDeTipo('RES')).toEqual([]);
    const con = crear((j) => j.datos.entidades[0].restricciones!.push({ id: 'RES-02', texto: 'Una cuenta por IBAN' }));
    expect(ids(con.reglasDeTipo('RES'))).toEqual(['RES-02']);
    expect(ids(con.reglas.filter((r) => r.tipo === 'RES')).sort()).toEqual(['RES-01', 'RES-02']);
  });

  it('reglasDeTipo es [] si no hay ninguna de ese tipo', () => {
    const v = crear((j) => {
      j.pantallas.lista[0].ui = [];
    });
    expect(v.reglasDeTipo('RUI')).toEqual([]);
  });

  it('operacionesPermitidasDe excluye las declaradas con «no» y las implícitas', () => {
    expect(m.operacionesDe('Cuenta').find((o) => o.nombre === 'Borrar')!.no).toBe('Nunca se borra');
    expect(m.operacionesPermitidasDe('Cuenta').map((o) => o.nombre)).toEqual(['Crear', 'Cerrar']);
    expect(m.operacionesPermitidasDe('Transferencia').map((o) => o.nombre)).toEqual(['Enviar', 'Revisar']);
  });

  it('operacionesPermitidasDe de una entidad desconocida es []', () => {
    expect(m.operacionesPermitidasDe('Nada')).toEqual([]);
  });

  it('propietarioDeRegla: operación, entidad y pantalla', () => {
    expect(propietarioDeRegla(m.regla('VAL-01')!)).toBe('Cuenta › Crear');
    expect(propietarioDeRegla(m.regla('RES-01')!)).toBe('Cuenta');
    expect(propietarioDeRegla(m.regla('RUI-01')!)).toBe('P-01');
    expect(m.ruleOwner(m.regla('RN-01')!)).toBe('Cuenta › Cerrar');
  });

  it('propietarioDeRegla de una regla sin dueño es la cadena vacía', () => {
    const suelta = { ...m.regla('RES-01')!, entidad: undefined };
    expect(propietarioDeRegla(suelta)).toBe('');
  });
});

describe('Especificacion · diagramasDe', () => {
  it('entidades con diagramas declarados: solo los declarados, con lo que falta', () => {
    const d = crear().diagramasDe('entidades');
    expect(d).toHaveLength(1);
    expect(d[0]).toEqual({ nombre: 'Cuentas', items: ['Cuenta'], faltan: ['Fantasma'], completo: false });
  });

  it('entidades sin diagramas declarados: solo «Todas las entidades»', () => {
    const d = crear((j) => {
      delete j.datos.diagramas;
    }).diagramasDe('entidades');
    expect(d).toEqual([{ nombre: 'Todas las entidades', items: ['Cuenta', 'Transferencia'], faltan: [], completo: true }]);
  });

  it('pantallas sin declarar: «Todas las pantallas» con los ids', () => {
    const d = crear().diagramasDe('pantallas');
    expect(d).toEqual([{ nombre: 'Todas las pantallas', items: ['P-01', 'P-02'], faltan: [], completo: true }]);
  });

  it('pantallas declaradas: se marcan las que faltan', () => {
    const d = crear((j) => {
      j.pantallas.diagramas = [{ nombre: 'Flujo', pantallas: ['P-02', 'P-99'] }];
    }).diagramasDe('pantallas');
    expect(d.map((x) => x.nombre)).toEqual(['Flujo']);
    expect(d[0]).toMatchObject({ items: ['P-02'], faltan: ['P-99'], completo: false });
  });

  it('un declarado vacío tiene «0 entidades»', () => {
    const d = crear((j) => {
      j.datos.diagramas = [{ nombre: 'Vacío', entidades: [] }];
    }).diagramasDe('entidades');
    expect(d[0]).toMatchObject({ items: [], faltan: [] });
  });
});

describe('Especificacion · revisables', () => {
  const m = crear();

  it('hay un revisable por artefacto y los hijos referencian a otros', () => {
    for (const k of ['seccion:Resumen', 'actor:Cliente', 'R-01', 'CC-01', 'VAL-01', 'RN-01', 'entidad:Cuenta', 'accion:Cuenta.Crear', 'estados:Cuenta', 'P-01', 'CU-01', 'flujo:CU-01', 'ESC-01', 'diagrama:pantallas', 'diagrama:entidades/Cuentas']) {
      expect(m.revisables.has(k), k).toBe(true);
    }
    expect(m.revisables.get('CU-01')!.hijos).toEqual(['flujo:CU-01', 'ESC-01']);
  });

  it('una RES de campo no tiene clave de revisión propia ni sale en los hijos de su entidad; una de entidad sí', () => {
    expect(m.regla('RES-01')!.campo).toBe('saldo');
    expect(m.revisables.has('RES-01')).toBe(false);
    expect(m.revisables.get('entidad:Cuenta')!.hijos).toEqual(['CC-01', 'accion:Cuenta.Crear', 'accion:Cuenta.Leer', 'accion:Cuenta.Modificar', 'accion:Cuenta.Borrar', 'accion:Cuenta.Cerrar']);
    const con = crear((j) => j.datos.entidades[0].restricciones!.push({ id: 'RES-02', texto: 'Una cuenta por IBAN' }));
    expect(con.revisables.has('RES-02')).toBe(true);
    expect(con.revisables.get('entidad:Cuenta')!.hijos).toContain('RES-02');
    expect(con.revisables.get('entidad:Cuenta')!.hijos).not.toContain('RES-01');
  });

  it('el texto, el mensaje o el ejemplo de una RES de campo cambian la huella de su entidad y no la de las demás', () => {
    const huellaCuenta = m.revisables.get('entidad:Cuenta')!.huella;
    const cambios: ((r: { texto: string; mensaje?: string; ejemplos?: string[] }) => void)[] = [
      (r) => (r.texto = 'El saldo nunca es negativo'),
      (r) => (r.mensaje = 'El saldo no puede ser negativo'),
      (r) => (r.ejemplos = ['-5 no vale']),
    ];
    for (const cambia of cambios) {
      const otro = crear((j) => cambia(j.datos.entidades[0].restricciones![0]));
      expect(otro.revisables.get('entidad:Cuenta')!.huella).not.toBe(huellaCuenta);
      expect(otro.revisables.get('entidad:Transferencia')!.huella).toBe(m.revisables.get('entidad:Transferencia')!.huella);
      expect(otro.revisables.has('RES-01')).toBe(false);
    }
  });

  it('cambiar una RES de entidad no cambia la huella de su entidad (tiene la suya)', () => {
    const base = crear((j) => j.datos.entidades[0].restricciones!.push({ id: 'RES-02', texto: 'Una cuenta por IBAN' }));
    const otro = crear((j) => j.datos.entidades[0].restricciones!.push({ id: 'RES-02', texto: 'Otro texto' }));
    expect(otro.revisables.get('entidad:Cuenta')!.huella).toBe(base.revisables.get('entidad:Cuenta')!.huella);
    expect(otro.revisables.get('RES-02')!.huella).not.toBe(base.revisables.get('RES-02')!.huella);
  });

  it('la huella cambia cuando cambia el contenido del artefacto', () => {
    const otro = crear((j) => {
      j.requisitos[0].texto = 'Otro texto';
    });
    expect(otro.revisables.get('R-01')!.huella).not.toBe(m.revisables.get('R-01')!.huella);
    expect(otro.revisables.get('R-02')!.huella).toBe(m.revisables.get('R-02')!.huella);
  });

  it('cambiar ocurreEn (lo calcula el back) no cambia la huella del caso de uso ni del escenario, pero sí la del dibujo', () => {
    const otro = crear((j) => {
      j.casosUso[0].pasos[2].ocurreEn = 'P-01';
      j.casosUso[0].alternativas![0].ocurreEn = 'P-02';
      j.casosUso[0].escenarios![0].pasos = [{ n: '1', texto: 'Pulsa Cerrar', ocurreEn: 'P-02' }];
    });
    const conEscenario = crear((j) => {
      j.casosUso[0].escenarios![0].pasos = [{ n: '1', texto: 'Pulsa Cerrar', ocurreEn: 'P-01' }];
    });
    expect(otro.revisables.get('CU-01')!.huella).toBe(m.revisables.get('CU-01')!.huella);
    expect(otro.revisables.get('ESC-01')!.huella).toBe(conEscenario.revisables.get('ESC-01')!.huella);
    expect(otro.revisables.get('flujo:CU-01')!.huella).not.toBe(m.revisables.get('flujo:CU-01')!.huella);
  });

  it('cambiar esAccion (lo calcula el back) no cambia la huella del caso de uso ni del escenario, pero sí la del dibujo', () => {
    const otro = crear((j) => {
      delete j.casosUso[0].pasos[0].esAccion;
      j.casosUso[0].pasos[2].esAccion = true;
      j.casosUso[0].alternativas![0].esAccion = true;
      j.casosUso[0].escenarios![0].pasos = [{ n: '1', texto: 'Pulsa Cerrar', esAccion: true }];
    });
    const conEscenario = crear((j) => {
      j.casosUso[0].escenarios![0].pasos = [{ n: '1', texto: 'Pulsa Cerrar' }];
    });
    expect(otro.revisables.get('CU-01')!.huella).toBe(m.revisables.get('CU-01')!.huella);
    expect(otro.revisables.get('ESC-01')!.huella).toBe(conEscenario.revisables.get('ESC-01')!.huella);
    expect(otro.revisables.get('flujo:CU-01')!.huella).not.toBe(m.revisables.get('flujo:CU-01')!.huella);
  });

  it('los `actores` (los calcula el back) no cuentan en ninguna huella', () => {
    const huellas = (e: Especificacion) => [...e.revisables.values()].map((r) => [r.key, r.huella]);
    const sin = crear((j) => {
      j.casosUso.forEach((c) => delete (c as Partial<typeof c>).actores);
      j.datos.entidades.flatMap((e) => e.operaciones ?? []).forEach((o) => delete o.actores);
    });
    const otros = crear((j) => {
      j.casosUso.forEach((c) => (c.actores = ['Banco', 'Sistema']));
      j.datos.entidades.flatMap((e) => e.operaciones ?? []).forEach((o) => {
        if (o.noSePermite === undefined) o.actores = ['Banco', 'Sistema'];
      });
    });
    expect(huellas(m)).toEqual(huellas(sin));
    expect(huellas(otros)).toEqual(huellas(sin));
  });

  it('las acciones que declara la pantalla cuentan en su huella y lo dice el texto del check', () => {
    const otro = crear((j) => {
      j.pantallas.lista[0].acciones![0].cuando = 'al pulsar «Ir»';
    });
    expect(otro.revisables.get('P-01')!.huella).not.toBe(m.revisables.get('P-01')!.huella);
    expect(m.revisables.get('P-01')!.que).toContain('qué acciones declara y cuándo');
  });
});
