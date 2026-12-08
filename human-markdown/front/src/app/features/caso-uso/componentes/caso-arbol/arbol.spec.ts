import { SpecCasoUso, SpecJson, SpecPaso } from '../../../../api/spec/spec.model';
import { Especificacion, Filas, Paso } from '../../../../core/spec/modelo';
import {
  bifurca,
  calcularFlecha,
  componentesDeBoceto,
  ComponenteWf,
  construirArbol,
  objetivosDelPaso,
  pestanaDelPaso,
  Rect,
  unirRects,
} from './arbol';

const pasoModelo = (texto: string): Paso => ({ n: '1', text: texto, llevaA: null, rules: [], accion: null, ocurreEn: null, esAccion: false });

const paso = (n: string, texto: string, pantalla?: string): SpecPaso => ({ n, texto, ...(pantalla ? { pantalla } : {}) });

/** Paso con el `ocurreEn` que manda el back escrito a mano: la regla está solo en el back (ADR-05). */
const pasoEn = (ocurreEn: string, n: string, texto: string, pantalla?: string): SpecPaso => ({ ...paso(n, texto, pantalla), ocurreEn });

/** Paso que el back marca como acción de la persona (`esAccion`), con su `ocurreEn`: el front no lo deduce del texto. */
const accionEn = (ocurreEn: string, n: string, texto: string, pantalla?: string): SpecPaso => ({ ...pasoEn(ocurreEn, n, texto, pantalla), esAccion: true });

function crear(casos: SpecCasoUso[]): Especificacion {
  const json: SpecJson = {
    formato: 'human-spec/spec@1',
    meta: { proyecto: 'Banco', modulo: 'Cuentas' },
    titulo: 'Banco',
    resumen: '',
    problema: '',
    actores: [],
    requisitos: [],
    datos: { entidades: [] },
    casosUso: casos,
    pantallas: {
      lista: [
        { id: 'P-01', nombre: 'Cuentas', filas: [[[{ tipo: 'boton', textos: ['Abrir'], destino: 'P-02' }]]] },
        {
          id: 'P-02',
          nombre: 'Detalle',
          pestanas: [
            { nombre: 'Datos', filas: [] },
            { nombre: 'Retenciones', filas: [] },
            { nombre: 'Movimientos', filas: [] },
          ],
        },
        { id: 'P-03', nombre: 'Confirmación' },
      ],
    },
  };
  return new Especificacion(json);
}

const caso = (id: string, pantallas: string[], pasos: SpecPaso[], alternativas: SpecPaso[] = []): SpecCasoUso => ({
  id,
  nombre: id,
  actor: 'Cliente',
  actores: ['Cliente'],
  pantallas,
  pasos,
  alternativas,
});

describe('pestanaDelPaso', () => {
  const m = crear([]);

  it('si el paso nombra exactamente una pestaña, devuelve su nombre', () => {
    expect(pestanaDelPaso(m, 'P-02', pasoModelo('Selecciona la pestaña Retenciones'))).toBe('Retenciones');
  });

  it('ignora mayúsculas y tildes', () => {
    expect(pestanaDelPaso(m, 'P-02', pasoModelo('va a la pestaña RETENCIONES'))).toBe('Retenciones');
  });

  it('si nombra dos pestañas, null', () => {
    expect(pestanaDelPaso(m, 'P-02', pasoModelo('Pasa de Datos a Retenciones'))).toBeNull();
  });

  it('si no nombra ninguna, null', () => {
    expect(pestanaDelPaso(m, 'P-02', pasoModelo('Pulsa Guardar'))).toBeNull();
  });

  it('solo cuenta la palabra entera', () => {
    expect(pestanaDelPaso(m, 'P-02', pasoModelo('Mira los Datosx'))).toBeNull();
  });

  it('una pantalla sin pestañas o desconocida da null', () => {
    expect(pestanaDelPaso(m, 'P-01', pasoModelo('Selecciona Datos'))).toBeNull();
    expect(pestanaDelPaso(m, 'P-99', pasoModelo('Selecciona Datos'))).toBeNull();
  });
});

describe('construirArbol', () => {
  it('caso lineal en una pantalla: un nodo con una nota por paso y sin ramas', () => {
    const m = crear([caso('CU-01', ['P-01'], [accionEn('P-01', '1', 'Escribe el nombre'), accionEn('P-01', '2', 'Pulsa Guardar'), pasoEn('P-01', '3', 'Ve el aviso')])]);
    const raiz = construirArbol(m, m.caso('CU-01')!);
    expect(raiz.pantalla).toBe('P-01');
    expect(raiz.pestana).toBeNull();
    expect(raiz.ramas).toEqual([]);
    expect(raiz.notas.map((n) => n.paso.n)).toEqual(['1', '2', '3']);
    expect(raiz.notas.map((n) => n.entera)).toEqual([false, false, true]);
    expect(raiz.notas.map((n) => n.destino)).toEqual(['P-01', 'P-01', null]);
    expect(raiz.notas.every((n) => !n.alternativa)).toBe(true);
    expect(bifurca(raiz)).toBe(false);
  });

  it('un paso que lleva a otra pantalla abre una rama con ese paso', () => {
    const m = crear([caso('CU-01', ['P-01', 'P-02'], [accionEn('P-01', '1', 'Pulsa Abrir', 'P-02'), pasoEn('P-02', '2', 'Ve el detalle', 'P-02')])]);
    const raiz = construirArbol(m, m.caso('CU-01')!);
    expect(raiz.pantalla).toBe('P-01');
    expect(raiz.notas).toHaveLength(1);
    expect(raiz.notas[0]).toMatchObject({ entera: false, destino: 'P-02', alternativa: false });
    expect(raiz.ramas).toHaveLength(1);
    expect(raiz.ramas[0].paso?.n).toBe('1');
    expect(raiz.ramas[0].alternativa).toBe(false);
    const hijo = raiz.ramas[0].nodo;
    expect(hijo.pantalla).toBe('P-02');
    expect(hijo.notas.map((n) => [n.paso.n, n.entera])).toEqual([['2', true]]);
  });

  it('un paso de lo que se ve en otra pantalla abre una rama sin paso', () => {
    const m = crear([caso('CU-01', ['P-01', 'P-02'], [pasoEn('P-01', '1', 'Ve la lista', 'P-01'), pasoEn('P-02', '2', 'Ve el detalle', 'P-02')])]);
    const raiz = construirArbol(m, m.caso('CU-01')!);
    expect(raiz.ramas).toHaveLength(1);
    expect(raiz.ramas[0].paso).toBeNull();
    expect(raiz.ramas[0].nodo.pantalla).toBe('P-02');
  });

  it('un paso que no es acción es una nota «entera» sin destino', () => {
    const m = crear([caso('CU-01', ['P-01'], [pasoEn('P-01', '1', 'La cuenta se crea')])]);
    expect(construirArbol(m, m.caso('CU-01')!).notas[0]).toMatchObject({ entera: true, destino: null });
  });

  it('el último paso de acción sin siguiente apunta a su pantalla (o a donde está)', () => {
    const m = crear([
      caso('CU-01', ['P-01'], [accionEn('P-01', '1', 'Pulsa Abrir', 'P-02')]),
      caso('CU-02', ['P-01'], [accionEn('P-01', '1', 'Pulsa Guardar')]),
    ]);
    const a = construirArbol(m, m.caso('CU-01')!);
    expect(a.notas[0].destino).toBe('P-02');
    expect(a.ramas[0].nodo.pantalla).toBe('P-02');
    const b = construirArbol(m, m.caso('CU-02')!);
    expect(b.notas[0].destino).toBe('P-01');
    expect(b.ramas).toEqual([]);
  });

  it('un caso sin pasos es un solo nodo en su primera pantalla', () => {
    const m = crear([caso('CU-01', ['P-03'], [])]);
    const raiz = construirArbol(m, m.caso('CU-01')!);
    expect(raiz).toEqual({ pantalla: 'P-03', pestana: null, notas: [], ramas: [] });
  });

  describe('esAccion', () => {
    it('manda esAccion y no el texto', () => {
      const m = crear([caso('CU-01', ['P-01'], [accionEn('P-01', '1', 'Ve la lista', 'P-02'), pasoEn('P-02', '2', 'Pulsa Guardar', 'P-03')])]);
      const raiz = construirArbol(m, m.caso('CU-01')!);
      // «Ve la lista» con esAccion es una acción: apunta a donde lleva y abre una rama
      expect(raiz.notas[0]).toMatchObject({ entera: false, destino: 'P-02' });
      expect(raiz.ramas.map((r) => [r.paso?.n, r.nodo.pantalla])).toEqual([['1', 'P-02']]);
      // «Pulsa Guardar» sin esAccion es lo que se ve: nota entera, sin destino ni rama
      const hijo = raiz.ramas[0].nodo;
      expect(hijo.notas[0]).toMatchObject({ entera: true, destino: null });
      expect(hijo.ramas).toEqual([]);
    });
  });

  describe('ocurreEn', () => {
    it('manda ocurreEn aunque el texto diga otra cosa', () => {
      // Por el texto («Pulsa …») ocurriría en P-01, pero el back dice que en P-02
      const m = crear([caso('CU-01', ['P-01', 'P-02'], [accionEn('P-02', '1', 'Pulsa Abrir', 'P-02')])]);
      const raiz = construirArbol(m, m.caso('CU-01')!);
      expect(raiz.pantalla).toBe('P-02');
      expect(raiz.notas.map((n) => n.paso.n)).toEqual(['1']);
      expect(raiz.ramas).toEqual([]);
    });

    it('un paso sin ocurreEn se queda en la pantalla en la que se está', () => {
      const m = crear([caso('CU-01', ['P-01', 'P-02'], [pasoEn('P-01', '1', 'Ve la lista'), paso('2', 'Ve el total'), pasoEn('P-02', '3', 'Ve el detalle')])]);
      const raiz = construirArbol(m, m.caso('CU-01')!);
      expect(raiz.notas.map((n) => n.paso.n)).toEqual(['1', '2']);
      expect(raiz.ramas[0].nodo.pantalla).toBe('P-02');
    });

    it('sin ocurreEn en el primer paso, la raíz es la primera pantalla del caso', () => {
      const m = crear([caso('CU-01', ['P-03'], [paso('1', 'Ve la confirmación')])]);
      expect(construirArbol(m, m.caso('CU-01')!).pantalla).toBe('P-03');
    });

    it('una acción sin ocurreEn en el paso siguiente apunta a donde lleva', () => {
      const m = crear([caso('CU-01', ['P-01'], [accionEn('P-01', '1', 'Pulsa Abrir', 'P-02'), paso('2', 'Ve el detalle')])]);
      const raiz = construirArbol(m, m.caso('CU-01')!);
      expect(raiz.notas[0].destino).toBe('P-02');
      expect(raiz.ramas[0].nodo.notas.map((n) => n.paso.n)).toEqual(['2']);
    });
  });

  describe('alternativas', () => {
    const base = [accionEn('P-01', '1', 'Pulsa Abrir', 'P-02'), accionEn('P-02', '2', 'Pulsa Confirmar', 'P-03'), pasoEn('P-03', '3', 'Ve la confirmación', 'P-03')];

    it('una alternativa a otra pantalla va en las ramas antes que la normal, y deja su nota', () => {
      const m = crear([caso('CU-01', ['P-01', 'P-02', 'P-03'], base, [paso('2b', 'Saldo insuficiente -> P-01', 'P-01')])]);
      const raiz = construirArbol(m, m.caso('CU-01')!);
      const detalle = raiz.ramas[0].nodo;
      expect(detalle.pantalla).toBe('P-02');
      expect(detalle.ramas.map((r) => [r.alternativa, r.nodo.pantalla])).toEqual([
        [true, 'P-01'],
        [false, 'P-03'],
      ]);
      expect(detalle.ramas[0].paso?.n).toBe('2b');
      const nota = detalle.notas.find((n) => n.alternativa)!;
      expect(nota).toMatchObject({ entera: false, destino: 'P-01' });
      expect(bifurca(detalle)).toBe(true);
    });

    it('una alternativa que se queda en la misma pantalla solo añade una nota', () => {
      const m = crear([caso('CU-01', ['P-01', 'P-02', 'P-03'], base, [paso('2b', 'Falta el importe', 'P-02')])]);
      const detalle = construirArbol(m, m.caso('CU-01')!).ramas[0].nodo;
      expect(detalle.ramas).toHaveLength(1);
      expect(detalle.notas.filter((n) => n.alternativa).map((n) => n.destino)).toEqual(['P-02']);
      expect(bifurca(detalle)).toBe(false);
    });

    it('una alternativa sin pantalla se queda en la del paso', () => {
      const m = crear([caso('CU-01', ['P-01', 'P-02', 'P-03'], base, [paso('2c', 'Cancela')])]);
      const detalle = construirArbol(m, m.caso('CU-01')!).ramas[0].nodo;
      expect(detalle.notas.find((n) => n.alternativa)!.destino).toBe('P-02');
      expect(detalle.ramas).toHaveLength(1);
    });

    it('una alternativa de un paso que no existe cuelga de la raíz', () => {
      const m = crear([caso('CU-01', ['P-01'], [accionEn('P-01', '1', 'Pulsa Guardar')], [paso('9z', 'Raro -> P-03', 'P-03')])]);
      const raiz = construirArbol(m, m.caso('CU-01')!);
      expect(raiz.ramas.map((r) => [r.alternativa, r.nodo.pantalla])).toEqual([[true, 'P-03']]);
    });
  });

  describe('pestañas', () => {
    it('elegir otra pestaña de la misma pantalla abre una rama con la pestaña', () => {
      const m = crear([caso('CU-01', ['P-02'], [accionEn('P-02', '1', 'Selecciona la pestaña Retenciones'), pasoEn('P-02', '2', 'Ve las retenciones')])]);
      const raiz = construirArbol(m, m.caso('CU-01')!);
      expect(raiz.pantalla).toBe('P-02');
      expect(raiz.pestana).toBeNull();
      expect(raiz.ramas).toHaveLength(1);
      expect(raiz.ramas[0].paso?.n).toBe('1');
      const hijo = raiz.ramas[0].nodo;
      expect(hijo).toMatchObject({ pantalla: 'P-02', pestana: 'Retenciones' });
      expect(hijo.notas.map((n) => n.paso.n)).toEqual(['2']);
    });

    it('elegir la primera pestaña estando ya en ella no abre rama', () => {
      const m = crear([caso('CU-01', ['P-02'], [accionEn('P-02', '1', 'Selecciona la pestaña Datos'), pasoEn('P-02', '2', 'Ve los datos')])]);
      expect(construirArbol(m, m.caso('CU-01')!).ramas).toEqual([]);
    });

    it('volver a la primera pestaña deja pestaña null en el nodo', () => {
      const m = crear([
        caso('CU-01', ['P-02'], [
          accionEn('P-02', '1', 'Selecciona la pestaña Retenciones'),
          accionEn('P-02', '2', 'Selecciona la pestaña Datos'),
          pasoEn('P-02', '3', 'Ve los datos'),
        ]),
      ]);
      const segunda = construirArbol(m, m.caso('CU-01')!).ramas[0].nodo;
      expect(segunda.pestana).toBe('Retenciones');
      expect(segunda.ramas[0].nodo).toMatchObject({ pantalla: 'P-02', pestana: null });
    });

    it('seguir en la pestaña ya elegida no abre otra rama', () => {
      const m = crear([
        caso('CU-01', ['P-02'], [accionEn('P-02', '1', 'Selecciona la pestaña Retenciones'), accionEn('P-02', '2', 'Marca retenciones en Retenciones')]),
      ]);
      const segunda = construirArbol(m, m.caso('CU-01')!).ramas[0].nodo;
      expect(segunda.ramas).toEqual([]);
    });
  });
});

describe('componentesDeBoceto', () => {
  const filas: Filas = [
    [
      [
        { tipo: 'boton', textos: ['Abrir'], destino: 'P-02' },
        { tipo: 'campo', textos: ['Nombre'] },
      ],
      [{ tipo: 'tabla', textos: ['a', 'b'] }],
    ],
    [[{ tipo: 'titulo', textos: ['T'] }]],
  ];

  it('numera con «fila.columna.índice» empezando en 0', () => {
    expect(componentesDeBoceto(filas).map((c) => c.id)).toEqual(['0.0.0', '0.0.1', '0.1.0', '1.0.0']);
  });

  it('conserva tipo, textos y destino', () => {
    const [primero, segundo] = componentesDeBoceto(filas);
    expect(primero).toEqual({ id: '0.0.0', tipo: 'boton', textos: ['Abrir'], destino: 'P-02' });
    expect(segundo.destino).toBeUndefined();
  });

  it('sin filas es []', () => {
    expect(componentesDeBoceto([])).toEqual([]);
  });
});

describe('objetivosDelPaso', () => {
  const comp = (id: string, tipo: string, textos: string[], destino?: string): ComponenteWf => ({ id, tipo, textos, destino });

  it('un campo se reconoce por la primera palabra de su etiqueta', () => {
    const cs = [comp('0.0.0', 'campo', ['Nombre del destinatario']), comp('0.0.1', 'campo', ['IBAN'])];
    expect(objetivosDelPaso('Escribe el nombre', cs, null)).toEqual([{ id: '0.0.0' }]);
    expect(objetivosDelPaso('Escribe el iban', cs, null)).toEqual([{ id: '0.0.1' }]);
  });

  it('área, selector y check también usan la primera palabra', () => {
    const cs = [comp('a', 'area', ['Observaciones extra']), comp('b', 'selector', ['Moneda local']), comp('c', 'check', ['Acepto condiciones'])];
    expect(objetivosDelPaso('Rellena observaciones, elige moneda y marca acepto', cs, null).map((o) => o.id)).toEqual(['a', 'b', 'c']);
  });

  it('un botón se reconoce por su etiqueta completa', () => {
    const cs = [comp('0.0.0', 'boton', ['Guardar cambios'])];
    expect(objetivosDelPaso('Pulsa Guardar cambios', cs, null)).toEqual([{ id: '0.0.0' }]);
    expect(objetivosDelPaso('Pulsa Guardar', cs, null)).toEqual([]);
  });

  it('una pestaña o un menú señala el elemento, con su `item`', () => {
    const cs = [comp('0.0.0', 'pestanas', ['Datos', 'Movimientos']), comp('0.1.0', 'menu', ['Inicio', 'Cuentas'])];
    expect(objetivosDelPaso('Selecciona la pestaña Movimientos', cs, null)).toEqual([{ id: '0.0.0', item: 1 }]);
    expect(objetivosDelPaso('Va a Cuentas', cs, null)).toEqual([{ id: '0.1.0', item: 1 }]);
  });

  it('puede señalar varios elementos a la vez', () => {
    const cs = [comp('a', 'campo', ['Nombre']), comp('b', 'campo', ['Importe'])];
    expect(objetivosDelPaso('Escribe nombre e importe', cs, null).map((o) => o.id)).toEqual(['a', 'b']);
  });

  it('ignora mayúsculas y tildes', () => {
    const cs = [comp('a', 'boton', ['Confirmación'])];
    expect(objetivosDelPaso('PULSA CONFIRMACION', cs, null)).toEqual([{ id: 'a' }]);
  });

  it('las etiquetas de menos de 3 letras se ignoran', () => {
    const cs = [comp('a', 'boton', ['Ir']), comp('b', 'campo', ['De origen'])];
    expect(objetivosDelPaso('Pulsa Ir y escribe de origen', cs, null)).toEqual([]);
  });

  it('ignora los tipos que no son «calientes»', () => {
    const cs = [comp('a', 'titulo', ['Cuentas']), comp('b', 'texto', ['Cuentas'])];
    expect(objetivosDelPaso('Mira Cuentas', cs, null)).toEqual([]);
  });

  it('ignora lo que no tiene etiqueta', () => {
    expect(objetivosDelPaso('Pulsa algo', [comp('a', 'boton', [])], null)).toEqual([]);
  });

  it('solo cuenta la palabra entera', () => {
    expect(objetivosDelPaso('Pulsa Guardarlo', [comp('a', 'boton', ['Guardar'])], null)).toEqual([]);
  });

  it('si no nombra nada, usa como último recurso el componente que lleva a la pantalla destino', () => {
    const cs = [comp('a', 'boton', ['Ir'], 'P-03'), comp('b', 'boton', ['Ir'], 'P-02')];
    expect(objetivosDelPaso('Pulsa el botón', cs, 'P-02')).toEqual([{ id: 'b' }]);
  });

  it('el destino no se usa si el paso ya nombra algo', () => {
    const cs = [comp('a', 'campo', ['Nombre']), comp('b', 'boton', ['Ir'], 'P-02')];
    expect(objetivosDelPaso('Escribe el nombre', cs, 'P-02')).toEqual([{ id: 'a' }]);
  });

  it('sin destino o sin componente que lleve a él, []', () => {
    const cs = [comp('a', 'boton', ['Ir'], 'P-03')];
    expect(objetivosDelPaso('Pulsa el botón', cs, null)).toEqual([]);
    expect(objetivosDelPaso('Pulsa el botón', cs, 'P-99')).toEqual([]);
    expect(objetivosDelPaso('Pulsa el botón', [], 'P-02')).toEqual([]);
  });
});

describe('unirRects', () => {
  it('con uno es él mismo', () => {
    expect(unirRects([{ l: 1, r: 2, t: 3, b: 4 }])).toEqual({ l: 1, r: 2, t: 3, b: 4 });
  });

  it('con varios es el rectángulo más pequeño que los contiene', () => {
    expect(
      unirRects([
        { l: 10, r: 20, t: 30, b: 40 },
        { l: 5, r: 15, t: 35, b: 60 },
        { l: 12, r: 50, t: 0, b: 10 },
      ]),
    ).toEqual({ l: 5, r: 50, t: 0, b: 60 });
  });
});

describe('calcularFlecha', () => {
  const nota: Rect = { l: 0, r: 100, t: 0, b: 200 };

  it('sin objetivos es null', () => {
    expect(calcularFlecha(nota, [], 'izquierda')).toBeNull();
    expect(calcularFlecha(nota, [], 'derecha')).toBeNull();
  });

  it('nota a la izquierda: sale de su borde derecho y llega 3 px antes del objetivo', () => {
    expect(calcularFlecha(nota, [{ l: 300, r: 400, t: 90, b: 110 }], 'izquierda')).toEqual({ x0: 100, y0: 100, x1: 297, y1: 100 });
  });

  it('nota a la derecha: sale de su borde izquierdo y llega 3 px después del objetivo', () => {
    const derecha: Rect = { l: 500, r: 600, t: 0, b: 200 };
    expect(calcularFlecha(derecha, [{ l: 100, r: 300, t: 90, b: 110 }], 'derecha')).toEqual({ x0: 500, y0: 100, x1: 303, y1: 100 });
  });

  it('el punto de salida se acota a ±12 px de los bordes de la nota (abajo)', () => {
    expect(calcularFlecha(nota, [{ l: 300, r: 400, t: 490, b: 510 }], 'izquierda')).toEqual({ x0: 100, y0: 188, x1: 297, y1: 500 });
  });

  it('el punto de salida se acota a ±12 px de los bordes de la nota (arriba)', () => {
    expect(calcularFlecha(nota, [{ l: 300, r: 400, t: -60, b: -40 }], 'izquierda')).toEqual({ x0: 100, y0: 12, x1: 297, y1: -50 });
  });

  it('con una nota desplazada, el acotado es relativo a ella', () => {
    const baja: Rect = { l: 0, r: 100, t: 300, b: 400 };
    expect(calcularFlecha(baja, [{ l: 300, r: 400, t: 0, b: 20 }], 'izquierda')!.y0).toBe(312);
  });

  it('con dos objetivos apunta al centro de su unión', () => {
    const f = calcularFlecha(
      nota,
      [
        { l: 300, r: 350, t: 20, b: 40 },
        { l: 360, r: 420, t: 80, b: 100 },
      ],
      'izquierda',
    );
    expect(f).toEqual({ x0: 100, y0: 60, x1: 297, y1: 60 });
    const g = calcularFlecha(
      nota,
      [
        { l: 300, r: 350, t: 20, b: 40 },
        { l: 360, r: 420, t: 80, b: 100 },
      ],
      'derecha',
    );
    expect(g!.x1).toBe(423);
  });
});
