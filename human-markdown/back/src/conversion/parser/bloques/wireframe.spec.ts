import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sinLineas } from '../../../../test/helpers/sin-lineas.js';
import { ErrorConversion } from '../helpers.js';
import { parseSpec } from '../parse-spec.js';
import { parseWireframe } from './wireframe.js';

const FIXTURES = join(
  import.meta.dirname,
  '../../../../test/fixtures/banco-cuentas',
);
const LINEAS_SPEC = readFileSync(join(FIXTURES, 'spec.md'), 'utf8').split('\n');

/**
 * Bloque de código del fixture (```tipo) cuya primera línea es `titulo`.
 * Devuelve sus líneas (sin las vallas) y la línea de `spec.md` de la primera.
 */
function bloque(
  tipo: string,
  titulo: string,
): { lines: string[]; linea: number } {
  const i = LINEAS_SPEC.findIndex(
    (l, n) => l === titulo && LINEAS_SPEC[n - 1] === '```' + tipo,
  );
  if (i < 0)
    throw new Error(`No hay un bloque ${tipo} «${titulo}» en el fixture`);
  const fin = LINEAS_SPEC.indexOf('```', i);
  return { lines: LINEAS_SPEC.slice(i, fin), linea: i + 1 };
}

/** Error que lanza `fn` (falla el test si no lanza). */
function error(fn: () => unknown): ErrorConversion {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorConversion);
    return e as ErrorConversion;
  }
  throw new Error('No ha lanzado ningún error');
}

/** Pantallas del prototipo sobre el fixture (sin `_txt` y sin el `affs` que les añade `indexModel`). */
const PROTOTIPO = JSON.parse(
  readFileSync(join(FIXTURES, 'prototipo-bloques.json'), 'utf8'),
) as { pantallas: { id: string; nombre: string }[] };

/** Pantalla sin `acciones`, que no existía en el prototipo. */
const sinAcciones = (p: object) =>
  Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'acciones'));

const parseDelFixture = (cabecera: string) => {
  const { lines, linea } = bloque('wireframe', cabecera);
  return parseWireframe(lines, linea);
};

describe('parseWireframe: bloques reales de banco-cuentas (modelo del prototipo, sin _txt)', () => {
  it('las ocho pantallas del fixture salen igual que en el prototipo', () => {
    expect(PROTOTIPO.pantallas).toHaveLength(8);
    for (const esperada of PROTOTIPO.pantallas)
      expect(
        sinLineas(
          sinAcciones(parseDelFixture(`${esperada.id} ${esperada.nombre}`)),
        ),
        esperada.id,
      ).toEqual(esperada);
  });

  it('P-01: sin pestañas, con datos, filas con varios componentes y dos reglas ui', () => {
    const p = parseDelFixture('P-01 Mis cuentas');
    expect(p.datos).toEqual(['Cuenta']);
    expect(p.dialogo).toBeNull();
    expect(p.sistema).toBeNull();
    expect(p.pestanas).toEqual([]);
    expect(p).not.toHaveProperty('filasComunes');
    expect(p.filas).toHaveLength(4);
    expect(p.filas[0]).toEqual([
      [
        {
          tipo: 'titulo',
          textos: ['Mis cuentas'],
          alto: 0,
          destino: null,
          linea: 858,
        },
        {
          tipo: 'boton',
          textos: ['Abrir cuenta'],
          alto: 0,
          destino: 'P-03',
          linea: 858,
        },
      ],
    ]);
    expect(p.filas[1][0][0]).toEqual({
      tipo: 'tarjeta',
      textos: ['ES91 1234 … 3456', 'Saldo 1.200,00 €', 'Disponible 900,00 €'],
      alto: 0,
      destino: 'P-02',
      linea: 859,
    });
    expect(p.ui.map((r) => [r.id, r.tipo, r.pantalla])).toEqual([
      ['RUI-01', 'RUI', 'P-01'],
      ['RUI-02', 'RUI', 'P-01'],
    ]);
    expect(p.ui[1]).toEqual({
      id: 'RUI-02',
      tipo: 'RUI',
      texto: 'Las cuentas cerradas se ven en gris, al final de la lista (S-02)',
      ejemplos: [],
      requisitos: [],
      pantalla: 'P-01',
      linea: 863,
      nombre:
        'Las cuentas cerradas se ven en gris, al final de la lista (S-02)',
    });
  });

  it('P-02: con pestañas, filasComunes y filas = comunes + la primera pestaña', () => {
    const p = parseDelFixture('P-02 Detalle de cuenta');
    expect(p.pestanas.map((x) => x.nombre)).toEqual([
      'Movimientos',
      'Retenciones',
      'Transferencias',
      'Tarjetas',
    ]);
    expect(p.filasComunes).toHaveLength(3);
    expect(p.pestanas.map((x) => x.filas.length)).toEqual([2, 2, 1, 1]);
    expect(p.filas).toEqual([
      ...(p.filasComunes ?? []),
      ...p.pestanas[0].filas,
    ]);
    expect(p.filas).toHaveLength(5);
    expect(p.pestanas[0].filas[1][0][0]).toEqual({
      tipo: 'tabla',
      textos: ['Fecha', 'Concepto', 'Importe', 'Saldo'],
      alto: 5,
      destino: 'P-06',
      linea: 875,
    });
    expect(p.ui.map((r) => r.id)).toEqual(['RUI-03', 'RUI-04', 'RUI-05']);
  });

  it('P-03: diálogo', () => {
    const p = parseDelFixture('P-03 Abrir cuenta');
    expect(p.dialogo).toBe('Abrir una cuenta nueva');
    expect(p.datos).toEqual(['Cuenta', 'Movimiento']);
    expect(p.ui).toEqual([]);
  });

  it('P-04: una fila con dos columnas separadas por |', () => {
    const p = parseDelFixture('P-04 Nueva transferencia');
    expect(p.filas[3]).toEqual([
      [
        {
          tipo: 'campo',
          textos: ['Nombre del destinatario'],
          alto: 0,
          destino: null,
          linea: 905,
        },
      ],
      [
        {
          tipo: 'campo',
          textos: ['Importe'],
          alto: 0,
          destino: null,
          linea: 905,
        },
      ],
    ]);
  });

  it('P-08: sistema (cola de peticiones)', () => {
    const p = parseDelFixture('P-08 Cola de peticiones de VISA');
    expect(p.sistema).toBe('VISA');
    expect(p.filas[0][0][0].tipo).toBe('cola');
    expect(p.filas[0][0][0].textos).toHaveLength(4);
  });
});

describe('parseWireframe: casos límite', () => {
  it('solo la cabecera: pantalla vacía', () => {
    expect(parseWireframe(['P-09 Vacía'], 1)).toEqual({
      id: 'P-09',
      nombre: 'Vacía',
      dialogo: null,
      sistema: null,
      datos: [],
      filas: [],
      ui: [],
      pestanas: [],
      acciones: [],
      linea: 1,
      lineaSistema: undefined,
      lineaDatos: undefined,
    });
  });

  it('las líneas en blanco y la sangría no importan', () => {
    const p = parseWireframe(['', 'P-09 V', '', '   datos: A, B', ''], 1);
    expect(p.datos).toEqual(['A', 'B']);
  });

  it('un componente sin textos ni destino y otro con alto', () => {
    const p = parseWireframe(['P-09 V', 'fila: [boton] [tabla "A" alto=3]'], 1);
    expect(p.filas[0][0]).toEqual([
      { tipo: 'boton', textos: [], alto: 0, destino: null, linea: 2 },
      { tipo: 'tabla', textos: ['A'], alto: 3, destino: null, linea: 2 },
    ]);
  });

  it('una pestaña sin filas y filasComunes vacías', () => {
    const p = parseWireframe(['P-09 V', 'pestana: Uno', 'pestana: Dos'], 1);
    expect(p.filasComunes).toEqual([]);
    expect(p.filas).toEqual([]);
    expect(p.pestanas).toEqual([
      { nombre: 'Uno', filas: [] },
      { nombre: 'Dos', filas: [] },
    ]);
  });
});

describe('parseWireframe: casos límite adicionales', () => {
  it('dialogo, sistema y datos juntos en una misma pantalla, cada uno en su campo', () => {
    const p = parseWireframe(
      [
        'P-09 V',
        'dialogo:  Confirmar ',
        'sistema: VISA',
        'datos: A, B(x, y), C',
      ],
      1,
    );
    expect(p.dialogo).toBe('Confirmar');
    expect(p.sistema).toBe('VISA');
    expect(p.datos).toEqual(['A', 'B(x, y)', 'C']);
  });

  it('dialogo y sistema sin valor quedan como cadena vacía, no como null', () => {
    const p = parseWireframe(['P-09 V', 'dialogo:', 'sistema:'], 1);
    expect(p.dialogo).toBe('');
    expect(p.sistema).toBe('');
  });

  it('con pestañas: dialogo, datos y ui van a la pantalla, no a la pestaña, y las filas siguen a la última pestana', () => {
    const p = parseWireframe(
      [
        'P-09 V',
        'fila: [titulo "T"]',
        'pestana: Uno',
        'fila: [boton "A"]',
        'datos: X',
        'ui: RUI-01 · Algo',
        'pestana: Dos',
        'fila: [boton "B"]',
        'fila: [boton "C"]',
      ],
      1,
    );
    expect(p.datos).toEqual(['X']);
    expect(p.ui.map((r) => r.id)).toEqual(['RUI-01']);
    expect(p.filasComunes).toHaveLength(1);
    expect(p.pestanas.map((x) => x.filas.length)).toEqual([1, 2]);
    expect(p.filas).toHaveLength(2);
  });

  it('una fila con tres columnas y varios componentes por columna', () => {
    const p = parseWireframe(
      ['P-09 V', 'fila: [a "1"] [b "2"] | [c "3"] | [d "4" -> P-02] [e]'],
      1,
    );
    expect(p.filas[0].map((col) => col.map((c) => c.tipo))).toEqual([
      ['a', 'b'],
      ['c'],
      ['d', 'e'],
    ]);
    expect(p.filas[0][2][0].destino).toBe('P-02');
  });

  it('una regla ui lleva el id de su pantalla y el texto sin el id', () => {
    const p = parseWireframe(['P-07 V', 'ui: RUI-12 · Si pasa A · se ve B'], 1);
    expect(p.ui).toEqual([
      {
        id: 'RUI-12',
        tipo: 'RUI',
        texto: 'Si pasa A · se ve B',
        ejemplos: [],
        requisitos: [],
        pantalla: 'P-07',
        nombre: 'Si pasa A · se ve B',
        linea: 2,
      },
    ]);
  });
});

describe('parseWireframe: errores adicionales', () => {
  it('cabecera con P-nn mal formado o sin nombre', () => {
    expect(error(() => parseWireframe(['P-1 A'], 3)).linea).toBe(3);
    expect(error(() => parseWireframe(['P-01'], 4)).linea).toBe(4);
    expect(error(() => parseWireframe(['p-01 A'], 5)).linea).toBe(5);
  });

  it('un atributo colgando de una regla ui es una línea no reconocida, en su línea', () => {
    const e = error(() =>
      parseWireframe(
        ['P-01 A', 'ui: RUI-01 · Algo', '  mensaje: «x»', 'datos: X'],
        10,
      ),
    );
    expect(e.linea).toBe(12);
    expect(e.mensaje).toMatch(/mensaje:/);
  });

  it('ui con un id de otro tipo o sin dos dígitos no es una regla RUI', () => {
    expect(
      error(() => parseWireframe(['P-01 A', 'ui: VAL-01 · x'], 5)).linea,
    ).toBe(6);
    expect(
      error(() => parseWireframe(['P-01 A', 'ui: RUI-1 · x'], 5)).linea,
    ).toBe(6);
    expect(error(() => parseWireframe(['P-01 A', 'ui:'], 5)).linea).toBe(6);
  });

  it('fila vacía o con un corchete sin cerrar: sin componentes', () => {
    const vacia = error(() => parseWireframe(['P-01 A', 'fila:'], 5));
    expect(vacia.linea).toBe(6);
    expect(vacia.mensaje).toMatch(/sin componentes/);
    const abierta = error(() =>
      parseWireframe(['P-01 A', 'fila: [boton "X"'], 5),
    );
    expect(abierta.linea).toBe(6);
  });

  it('la primera columna sin componentes también falla', () => {
    const e = error(() =>
      parseWireframe(['P-01 A', 'fila: texto | [boton "X"]'], 5),
    );
    expect(e.linea).toBe(6);
    expect(e.mensaje).toMatch(/texto/);
  });

  it('un error en una fila de una pestaña apunta a la línea de esa fila', () => {
    const e = error(() =>
      parseWireframe(
        ['P-01 A', 'pestana: Uno', 'fila: [b "X"]', 'fila: ["Y"]'],
        20,
      ),
    );
    expect(e.linea).toBe(23);
  });

  it('un error de línea no reconocida apunta a la línea aunque haya líneas en blanco antes', () => {
    const e = error(() =>
      parseWireframe(['', 'P-01 A', '', '', 'dialog: Hola'], 1),
    );
    expect(e.linea).toBe(5);
  });
});

describe('parseWireframe: errores', () => {
  it('bloque vacío: en la línea inicial', () => {
    const e = error(() => parseWireframe(['', '  '], 42));
    expect(e.linea).toBe(42);
    expect(e.mensaje).toMatch(/vacío/i);
  });

  it('cabecera sin P-nn: en la línea de la cabecera', () => {
    const e = error(() => parseWireframe(['', 'Mis cuentas', 'datos: A'], 10));
    expect(e.linea).toBe(11);
    expect(e.mensaje).toMatch(/P-nn Nombre/);
  });

  it('línea de un tipo desconocido: en su línea', () => {
    const e = error(() =>
      parseWireframe(['P-01 A', 'datos: X', '', 'filas: [boton "X"]'], 20),
    );
    expect(e.linea).toBe(23);
    expect(e.mensaje).toMatch(/filas:/);
  });

  it('pestaña sin nombre', () => {
    expect(error(() => parseWireframe(['P-01 A', 'pestana:  '], 5)).linea).toBe(
      6,
    );
  });

  it('ui que no es una regla RUI', () => {
    const e = error(() => parseWireframe(['P-01 A', 'ui: algo se ve'], 5));
    expect(e.linea).toBe(6);
    expect(e.mensaje).toMatch(/RUI-nn · texto/);
  });

  it('fila con una columna sin componentes', () => {
    const e = error(() =>
      parseWireframe(['P-01 A', 'fila: [boton "X"] | texto suelto'], 5),
    );
    expect(e.linea).toBe(6);
    expect(e.mensaje).toMatch(/sin componentes/);
  });

  it('componente que no empieza por su tipo', () => {
    const e = error(() => parseWireframe(['P-01 A', 'fila: ["X"]'], 5));
    expect(e.linea).toBe(6);
    expect(e.mensaje).toMatch(/tipo/);
  });

  it('en el fixture: una línea rota apunta a su línea real de spec.md', () => {
    const { lines, linea } = bloque('wireframe', 'P-02 Detalle de cuenta');
    const roto = [...lines];
    roto[10] = 'pestan: Tarjetas';
    const e = error(() => parseWireframe(roto, linea));
    expect(e.linea).toBe(linea + 10);
    expect(e.mensaje).toMatch(/pestan:/);
  });
});

describe('parseWireframe: acciones de pantalla', () => {
  const acciones = (...filas: string[]) =>
    parseWireframe(['P-09 V', ...filas], 1).acciones;

  it('sin lanza= ni accion: no hay acciones', () => {
    expect(acciones('fila: [boton "A" -> P-02]')).toEqual([]);
  });

  it('lanza= en un componente: la operación, el cuándo de su tipo y la línea de la fila', () => {
    expect(acciones('fila: [boton "Buscar" lanza=Movimiento.Leer]')).toEqual([
      {
        entidad: 'Movimiento',
        nombre: 'Leer',
        cuando: 'al pulsar «Buscar»',
        linea: 2,
      },
    ]);
  });

  it('lanza= no cambia el resto del componente', () => {
    const p = parseWireframe(
      ['P-09 V', 'fila: [tabla "A" "B" lanza=Retencion.Leer -> P-07 alto=3]'],
      1,
    );
    expect(p.filas[0][0][0]).toEqual({
      tipo: 'tabla',
      textos: ['A', 'B'],
      alto: 3,
      destino: 'P-07',
      linea: 2,
    });
  });

  it('lanza= en cualquier posición después del tipo', () => {
    for (const comp of [
      '[boton lanza=Cuenta.Cerrar "X" -> P-02]',
      '[boton "X" lanza=Cuenta.Cerrar -> P-02]',
      '[boton "X" -> P-02 lanza=Cuenta.Cerrar]',
      '[boton "X" alto=2 lanza=Cuenta.Cerrar]',
    ])
      expect(acciones(`fila: ${comp}`), comp).toEqual([
        {
          entidad: 'Cuenta',
          nombre: 'Cerrar',
          cuando: 'al pulsar «X»',
          linea: 2,
        },
      ]);
  });

  it('el cuándo de cada tipo, con texto (el primero) y sin él', () => {
    const casos: [string, string, string][] = [
      ['boton', 'al pulsar «X»', 'al pulsar'],
      ['enlace', 'al pulsar «X»', 'al pulsar'],
      ['menu', 'al pulsar «X»', 'al pulsar'],
      ['titulo', 'al pulsar «X»', 'al pulsar'],
      ['texto', 'al pulsar «X»', 'al pulsar'],
      ['nota', 'al pulsar «X»', 'al pulsar'],
      ['dato', 'al pulsar «X»', 'al pulsar'],
      ['imagen', 'al pulsar «X»', 'al pulsar'],
      ['campo', 'al cambiar «X»', 'al cambiar'],
      ['area', 'al cambiar «X»', 'al cambiar'],
      ['editor', 'al cambiar «X»', 'al cambiar'],
      ['selector', 'al cambiar «X»', 'al cambiar'],
      ['check', 'al cambiar «X»', 'al cambiar'],
      ['dialogo', 'al abrir «X»', 'al abrir'],
    ];
    for (const [tipo, conTexto, sinTexto] of casos) {
      expect(
        acciones(`fila: [${tipo} "X" "Y" lanza=A.B]`)[0].cuando,
        tipo,
      ).toBe(conTexto);
      expect(acciones(`fila: [${tipo} lanza=A.B]`)[0].cuando, tipo).toBe(
        sinTexto,
      );
    }
  });

  it('tabla, lista, tarjeta, pestanas y cola nunca nombran un texto', () => {
    const casos: [string, string][] = [
      ['tabla', 'al pulsar un elemento'],
      ['lista', 'al pulsar un elemento'],
      ['tarjeta', 'al pulsar un elemento'],
      ['pestanas', 'al cambiar de pestaña'],
      ['cola', 'al llegar una petición'],
    ];
    for (const [tipo, cuando] of casos) {
      expect(acciones(`fila: [${tipo} "X" "Y" lanza=A.B]`)[0].cuando).toBe(
        cuando,
      );
      expect(acciones(`fila: [${tipo} lanza=A.B]`)[0].cuando).toBe(cuando);
    }
  });

  it('línea accion: con su cuándo, que puede llevar «·»; la operación puede llevar espacios', () => {
    expect(
      acciones(
        'accion: Cuenta.Leer · al cargar',
        'accion:  Cuenta.Dar de baja  ·  al volver · desde P-03 ',
      ),
    ).toEqual([
      { entidad: 'Cuenta', nombre: 'Leer', cuando: 'al cargar', linea: 2 },
      {
        entidad: 'Cuenta',
        nombre: 'Dar de baja',
        cuando: 'al volver · desde P-03',
        linea: 3,
      },
    ]);
  });

  it('las acciones salen en orden: de arriba abajo, de izquierda a derecha, filas y accion: mezcladas', () => {
    const r = acciones(
      'fila: [titulo "T"] [boton "A" lanza=E.Uno] | [boton "B" lanza=E.Dos]',
      'accion: E.Tres · al cargar',
      'fila: [campo "C" lanza=E.Cuatro]',
    );
    expect(r.map((a) => [a.nombre, a.linea])).toEqual([
      ['Uno', 2],
      ['Dos', 2],
      ['Tres', 3],
      ['Cuatro', 4],
    ]);
  });

  it('una misma operación puede salir varias veces', () => {
    expect(
      acciones('fila: [boton "A" lanza=E.X]', 'accion: E.X · al cargar').map(
        (a) => a.cuando,
      ),
    ).toEqual(['al pulsar «A»', 'al cargar']);
  });

  it('en una pestaña: la acción es de la pantalla, no de la pestaña', () => {
    const p = parseWireframe(
      [
        'P-09 V',
        'fila: [titulo "T"]',
        'pestana: Uno',
        'fila: [boton "A" lanza=E.Uno]',
        'pestana: Dos',
        'accion: E.Dos · al cargar la pestaña',
        'fila: [boton "B" lanza=E.Tres]',
      ],
      1,
    );
    expect(p.acciones.map((a) => a.nombre)).toEqual(['Uno', 'Dos', 'Tres']);
    expect(p.pestanas[0]).not.toHaveProperty('acciones');
  });

  it('vale en un diálogo y en una cola de peticiones', () => {
    const d = parseWireframe(
      ['P-09 V', 'dialogo: Confirmar', 'fila: [boton "Sí" lanza=E.Borrar]'],
      1,
    );
    expect(d.acciones.map((a) => a.nombre)).toEqual(['Borrar']);
    const s = parseWireframe(
      [
        'P-09 V',
        'sistema: VISA',
        'fila: [cola "Retener" "Cobrar" lanza=Retencion.Crear]',
        'accion: Retencion.Cobrar · al llegar una petición de cobro',
      ],
      1,
    );
    expect(s.acciones.map((a) => [a.nombre, a.cuando])).toEqual([
      ['Crear', 'al llegar una petición'],
      ['Cobrar', 'al llegar una petición de cobro'],
    ]);
  });

  it('error: un componente con dos lanza=', () => {
    const e = error(() =>
      parseWireframe(['P-01 A', 'fila: [boton "X" lanza=A.B lanza=A.C]'], 5),
    );
    expect(e.linea).toBe(6);
    expect(e.mensaje).toMatch(/más de un «lanza=»/);
  });

  it('error: lanza= que no es Entidad.Operación', () => {
    for (const malo of [
      'lanza=',
      'lanza=Cuenta',
      'lanza=cuenta.Leer',
      'lanza=Cuenta.leer',
      'lanza=Cuenta.Leer->P-02',
      'lanza=[Cuenta.Leer',
    ]) {
      const e = error(() =>
        parseWireframe(['P-01 A', 'datos: X', `fila: [boton "X" ${malo}]`], 5),
      );
      expect(e.linea, malo).toBe(7);
      expect(e.mensaje, malo).toMatch(/lanza=Entidad\.Operación/);
    }
  });

  it('error: accion: sin cuándo o con el cuándo vacío', () => {
    for (const malo of [
      'accion: Cuenta.Leer',
      'accion: Cuenta.Leer ·',
      'accion: Cuenta.Leer ·   ',
      'accion:',
    ]) {
      const e = error(() => parseWireframe(['P-01 A', malo], 5));
      expect(e.linea, malo).toBe(6);
      expect(e.mensaje, malo).toMatch(/falta cuándo/);
    }
  });

  it('error: accion: que no es Entidad.Operación', () => {
    for (const malo of [
      'accion: Cuenta · al cargar',
      'accion: · al cargar',
      'accion: [Cuenta.Leer] · al cargar',
      'accion: cuenta.leer · al cargar',
    ]) {
      const e = error(() => parseWireframe(['P-01 A', malo], 5));
      expect(e.linea, malo).toBe(6);
      expect(e.mensaje, malo).toMatch(/Entidad\.Operación/);
    }
  });

  it('el error de línea no reconocida nombra accion:', () => {
    const e = error(() => parseWireframe(['P-01 A', 'acciones: X'], 5));
    expect(e.mensaje).toMatch(/accion:/);
  });
});

describe('parseSpec con el registro por defecto: wireframe', () => {
  it('una pantalla llega a modelo.pantallas', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```wireframe\nP-01 A\nfila: [boton "X" -> P-02]\n```\n',
    );
    expect(errores).toEqual([]);
    expect(modelo.pantallas).toHaveLength(1);
  });

  it('un wireframe con ui mal escrito sale en errores con su línea y no deja pantalla', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```wireframe\nP-01 A\nui: algo\n```\n',
    );
    expect(modelo.pantallas).toEqual([]);
    expect(errores.map((e) => e.linea)).toEqual([5]);
  });

  it('un wireframe con una línea desconocida sale en errores con su línea', () => {
    const { modelo, errores } = parseSpec(
      '# T\n\n```wireframe\nP-01 A\nfoo: x\n```\n',
    );
    expect(modelo.pantallas).toEqual([]);
    expect(errores.map((e) => e.linea)).toEqual([5]);
  });
});
