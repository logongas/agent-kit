import {
  agruparCapas,
  AristaDiagrama,
  Caja,
  calcularDiagrama,
  calcularHuecos,
  calcularLienzo,
  calcularProfundidad,
  calcularResaltado,
  calcularZoom,
  colocarCapas,
  combinarGuardadas,
  cruzaCaja,
  direccionAutoScroll,
  elegirRutas,
  longitudRuta,
  moverCaja,
  normalizarPosiciones,
  centrarPosiciones,
  posicionEtiquetas,
  Posiciones,
  puedeRutaPorDebajo,
  puntoEnRuta,
  relacionCajas,
  repartirPuertos,
  Ruta,
  Segmento,
  trazarRuta,
} from './diagrama-layout';

const caja = (x: number, y: number, w = 100, h = 50): Caja => ({ x, y, w, h });
const arista = (from: string, to: string, extra: Partial<AristaDiagrama> = {}): AristaDiagrama => ({
  from,
  to,
  ...extra,
});
const recta = (x0: number, y0: number, x1: number, y1: number): Segmento => ({
  tipo: 'L',
  p0: { x: x0, y: y0 },
  p1: { x: x1, y: y1 },
});

/** Recorre un valor y comprueba que no contiene `NaN` ni infinitos. */
function sinNumerosRaros(valor: unknown): boolean {
  if (typeof valor === 'number') return Number.isFinite(valor);
  if (valor instanceof Set) return true;
  if (Array.isArray(valor)) return valor.every(sinNumerosRaros);
  if (valor && typeof valor === 'object') return Object.values(valor).every(sinNumerosRaros);
  return true;
}

describe('calcularProfundidad', () => {
  it('una cadena a→b→c da 0, 1, 2', () => {
    const d = calcularProfundidad(['a', 'b', 'c'], [arista('a', 'b'), arista('b', 'c')]);
    expect(d).toEqual({ a: 0, b: 1, c: 2 });
  });

  it('las raíces por defecto son los nodos sin arista entrante, ignorando los bucles', () => {
    const d = calcularProfundidad(['a', 'b'], [arista('a', 'a'), arista('a', 'b')]);
    expect(d).toEqual({ a: 0, b: 1 });
  });

  it('con varias raíces cada una empieza en 0', () => {
    const d = calcularProfundidad(['a', 'b', 'c'], [arista('a', 'c'), arista('b', 'c')]);
    expect(d).toEqual({ a: 0, b: 0, c: 1 });
  });

  it('los nodos no alcanzados valen 0', () => {
    const d = calcularProfundidad(
      ['a', 'b', 'c', 'd'],
      [arista('a', 'b'), arista('c', 'd'), arista('d', 'c')],
    );
    expect(d).toEqual({ a: 0, b: 1, c: 0, d: 0 });
  });

  it('sin raíces posibles (ciclo) todos valen 0', () => {
    const d = calcularProfundidad(['a', 'b'], [arista('a', 'b'), arista('b', 'a')]);
    expect(d).toEqual({ a: 0, b: 0 });
  });

  it('el BFS toma el camino más corto', () => {
    const aristas = [arista('a', 'b'), arista('b', 'c'), arista('a', 'c')];
    expect(calcularProfundidad(['a', 'b', 'c'], aristas)).toEqual({ a: 0, b: 1, c: 1 });
  });

  it('con longest un diamante coloca el nodo final en la capa más profunda', () => {
    const aristas = [arista('a', 'b'), arista('b', 'c'), arista('a', 'c')];
    expect(calcularProfundidad(['a', 'b', 'c'], aristas, { longest: true })).toEqual({ a: 0, b: 1, c: 2 });
    const diamante = [arista('a', 'b'), arista('a', 'c'), arista('b', 'd'), arista('c', 'd'), arista('a', 'd')];
    const d = calcularProfundidad(['a', 'b', 'c', 'd'], diamante, { longest: true });
    expect(d).toEqual({ a: 0, b: 1, c: 1, d: 2 });
  });

  it('longest también propaga por una cadena larga con atajos', () => {
    const aristas = [arista('a', 'd'), arista('c', 'd'), arista('b', 'c'), arista('a', 'b')];
    const d = calcularProfundidad(['a', 'b', 'c', 'd'], aristas, { longest: true });
    expect(d).toEqual({ a: 0, b: 1, c: 2, d: 3 });
  });

  it('longest ignora los bucles', () => {
    const d = calcularProfundidad(['a', 'b'], [arista('a', 'a'), arista('a', 'b')], { longest: true });
    expect(d).toEqual({ a: 0, b: 1 });
  });

  it('roots explícito: lo no alcanzable desde ellas vale 0', () => {
    const aristas = [arista('a', 'b'), arista('b', 'c')];
    expect(calcularProfundidad(['a', 'b', 'c'], aristas, { roots: ['b'] })).toEqual({ a: 0, b: 0, c: 1 });
  });

  it('roots explícito permite recorrer un ciclo', () => {
    const aristas = [arista('a', 'b'), arista('b', 'c'), arista('c', 'a')];
    expect(calcularProfundidad(['a', 'b', 'c'], aristas, { roots: ['a'] })).toEqual({ a: 0, b: 1, c: 2 });
  });

  it('ignora las aristas a nodos que no existen', () => {
    const d = calcularProfundidad(['a'], [arista('a', 'zz')]);
    expect(d).toEqual({ a: 0 });
  });

  it('no muta las entradas', () => {
    const ids = ['a', 'b'];
    const aristas = [arista('a', 'b')];
    const roots = ['a'];
    calcularProfundidad(ids, aristas, { roots, longest: true });
    expect(ids).toEqual(['a', 'b']);
    expect(aristas).toEqual([arista('a', 'b')]);
    expect(roots).toEqual(['a']);
  });
});

describe('agruparCapas', () => {
  it('agrupa por profundidad respetando el orden de ids dentro de cada capa', () => {
    const capas = agruparCapas(['d', 'a', 'c', 'b'], { a: 0, b: 1, c: 0, d: 1 });
    expect(capas).toEqual([
      ['a', 'c'],
      ['d', 'b'],
    ]);
  });

  it('tolera capas vacías (son []) y no genera -Infinity', () => {
    const capas = agruparCapas(['a', 'b', 'c', 'd'], { a: 0, b: 2, c: 0, d: 2 });
    expect(capas).toEqual([['a', 'c'], [], ['b', 'd']]);
  });

  it('sin nodos devuelve ninguna capa', () => {
    expect(agruparCapas([], {})).toEqual([]);
  });

  it('un nodo sin profundidad conocida va a la capa 0', () => {
    expect(agruparCapas(['a'], {})).toEqual([['a']]);
  });
});

describe('calcularHuecos', () => {
  const capas = [['a'], ['b'], ['c']];
  const depth = { a: 0, b: 1, c: 2 };
  const medir = (m: { w: number; h: number }) => () => m;

  it('sin fitLabels cada hueco es colGap', () => {
    const aristas = [arista('a', 'b', { label: 'x' })];
    expect(calcularHuecos(capas, depth, aristas, { colGap: 90 }, medir({ w: 500, h: 500 }))).toEqual([90, 90, 90]);
  });

  it('con fitLabels crece con el ancho de la etiqueta + 50 entre capas contiguas', () => {
    const aristas = [arista('a', 'b', { label: 'x' }), arista('b', 'c')];
    const huecos = calcularHuecos(capas, depth, aristas, { colGap: 90, fitLabels: true }, medir({ w: 100, h: 20 }));
    expect(huecos).toEqual([150, 90, 90]);
  });

  it('con fitLabels no encoge por debajo de colGap', () => {
    const aristas = [arista('a', 'b', { label: 'x' })];
    const huecos = calcularHuecos(capas, depth, aristas, { colGap: 90, fitLabels: true }, medir({ w: 10, h: 10 }));
    expect(huecos[0]).toBe(90);
  });

  it('en vertical usa el alto de la etiqueta + 40', () => {
    const aristas = [arista('a', 'b', { label: 'x' })];
    expect(calcularHuecos(capas, depth, aristas, { colGap: 90, fitLabels: true, vertical: true }, medir({ w: 300, h: 80 }))[0]).toBe(120);
    expect(calcularHuecos(capas, depth, aristas, { colGap: 90, fitLabels: true, vertical: true }, medir({ w: 300, h: 20 }))[0]).toBe(90);
  });

  it('solo cuentan las aristas entre capas contiguas (no las que saltan, vuelven o están en la misma capa)', () => {
    const aristas = [
      arista('a', 'c', { label: 'salta' }),
      arista('c', 'a', { label: 'vuelve' }),
      arista('b', 'b', { label: 'bucle' }),
    ];
    const huecos = calcularHuecos(capas, depth, aristas, { colGap: 90, fitLabels: true }, medir({ w: 400, h: 20 }));
    expect(huecos).toEqual([90, 90, 90]);
  });

  it('una arista sin label no pide espacio (solo los 50 px base)', () => {
    const medirFalla = vi.fn(() => ({ w: 999, h: 999 }));
    const huecos = calcularHuecos(capas, depth, [arista('a', 'b')], { colGap: 10, fitLabels: true }, medirFalla);
    expect(huecos[0]).toBe(50);
    expect(medirFalla).not.toHaveBeenCalled();
  });

  it('toma la etiqueta más grande si hay varias entre las mismas capas', () => {
    const tamanos = new Map<AristaDiagrama, { w: number; h: number }>();
    const e1 = arista('a', 'b', { label: 'x' });
    const e2 = arista('a', 'b', { label: 'y' });
    tamanos.set(e1, { w: 100, h: 10 });
    tamanos.set(e2, { w: 200, h: 10 });
    const huecos = calcularHuecos(capas, depth, [e1, e2], { colGap: 90, fitLabels: true }, (a) => tamanos.get(a)!);
    expect(huecos[0]).toBe(250);
  });
});

describe('colocarCapas', () => {
  const medidas = { a: { w: 100, h: 40 }, b: { w: 80, h: 60 }, c: { w: 60, h: 50 } };
  const capas = [['a', 'b'], ['c']];

  it('horizontal: capas como columnas, cada capa centrada respecto a la más alta', () => {
    const pos = colocarCapas(capas, medidas, [50, 50], { rowGap: 20, pad: 10 });
    expect(pos).toEqual({
      a: { x: 10, y: 10, w: 100, h: 40 },
      b: { x: 20, y: 70, w: 80, h: 60 },
      c: { x: 160, y: 45, w: 60, h: 50 },
    });
  });

  it('vertical: se intercambian los ejes (capas como filas)', () => {
    const pos = colocarCapas(capas, medidas, [50, 50], { rowGap: 20, pad: 10, vertical: true });
    expect(pos).toEqual({
      a: { x: 10, y: 20, w: 100, h: 40 },
      b: { x: 130, y: 10, w: 80, h: 60 },
      c: { x: 80, y: 120, w: 60, h: 50 },
    });
  });

  it('un nodo sin medida ocupa 0x0 y no produce NaN', () => {
    const pos = colocarCapas([['a'], ['x']], { a: { w: 100, h: 40 } }, [90, 90], { rowGap: 28, pad: 30 });
    // la capa de x se centra respecto a la más alta (a, de 40 px): y = 30 + (40 - 0) / 2
    expect(pos['x']).toEqual({ x: 220, y: 50, w: 0, h: 0 });
    expect(sinNumerosRaros(pos)).toBe(true);
  });

  it('una capa vacía no estropea las demás ni da NaN', () => {
    const pos = colocarCapas(
      [['a'], [], ['b']],
      { a: { w: 100, h: 40 }, b: { w: 100, h: 40 } },
      [90, 90, 90],
      { rowGap: 28, pad: 30 },
    );
    expect(pos['a']).toEqual({ x: 30, y: 30, w: 100, h: 40 });
    expect(pos['b']).toEqual({ x: 310, y: 30, w: 100, h: 40 });
    expect(sinNumerosRaros(pos)).toBe(true);
  });

  it('sin capas devuelve un objeto vacío', () => {
    expect(colocarCapas([], {}, [], { rowGap: 1, pad: 1 })).toEqual({});
  });
});

describe('combinarGuardadas', () => {
  const pos: Posiciones = { a: { x: 0, y: 0, w: 10, h: 20 }, b: { x: 50, y: 60, w: 30, h: 40 } };

  it('con {}, null o undefined no hay custom y las posiciones quedan igual', () => {
    for (const g of [{}, null, undefined]) {
      const r = combinarGuardadas(pos, g);
      expect(r.custom).toBe(false);
      expect(r.pos).toEqual(pos);
    }
  });

  it('con claves: custom es verdadero y solo se mezclan x e y (w y h se conservan)', () => {
    const r = combinarGuardadas(pos, { a: { x: 5, y: 6 } });
    expect(r.custom).toBe(true);
    expect(r.pos['a']).toEqual({ x: 5, y: 6, w: 10, h: 20 });
    expect(r.pos['b']).toEqual(pos['b']);
  });

  it('ignora w y h de las guardadas', () => {
    const guardadas = { a: { x: 5, y: 6, w: 999, h: 999 } } as unknown as Record<string, { x: number; y: number }>;
    expect(combinarGuardadas(pos, guardadas).pos['a']).toEqual({ x: 5, y: 6, w: 10, h: 20 });
  });

  it('una guardada de un nodo que no existe no crea cajas, pero cuenta como custom', () => {
    const r = combinarGuardadas(pos, { zz: { x: 1, y: 1 } });
    expect(Object.keys(r.pos)).toEqual(['a', 'b']);
    expect(r.custom).toBe(true);
  });

  it('no muta las entradas y devuelve cajas nuevas', () => {
    const copia = JSON.parse(JSON.stringify(pos));
    const r = combinarGuardadas(pos, { a: { x: 5, y: 6 } });
    expect(pos).toEqual(copia);
    expect(r.pos['b']).not.toBe(pos['b']);
  });
});

describe('relacionCajas', () => {
  const a = caja(0, 0, 100, 50);

  it('right y left cuando hay más de 24 px en horizontal', () => {
    expect(relacionCajas(a, caja(150, 0))).toBe('right');
    expect(relacionCajas(a, caja(-150, 0))).toBe('left');
  });

  it('el umbral es estricto: con 24 px de hueco va por arriba o abajo, con 25 por el lateral', () => {
    expect(relacionCajas(a, caja(124, 0))).toBe('below');
    expect(relacionCajas(a, caja(125, 0))).toBe('right');
    expect(relacionCajas(a, caja(-124, 0))).toBe('below');
    expect(relacionCajas(a, caja(-125, 0))).toBe('left');
  });

  it('si el hueco vertical es mayor que el horizontal va por abajo o por arriba', () => {
    expect(relacionCajas(a, caja(130, 200))).toBe('below');
    expect(relacionCajas(a, caja(130, -200))).toBe('above');
  });

  it('con gx igual a gy gana el lateral (gx >= gy)', () => {
    expect(relacionCajas(a, caja(150, 100))).toBe('right'); // gx 50, gy 50
    expect(relacionCajas(a, caja(150, 101))).toBe('below'); // gx 50, gy 51
  });

  it('cajas solapadas: below si el centro de b no está por encima', () => {
    expect(relacionCajas(a, caja(10, 10))).toBe('below');
    expect(relacionCajas(a, caja(10, -10))).toBe('above');
    expect(relacionCajas(a, caja(0, 0))).toBe('below');
  });
});

describe('cruzaCaja', () => {
  const pos: Posiciones = { a: caja(0, 0, 100, 100), b: caja(200, 0, 100, 100) };

  it('detecta una vertical que atraviesa una caja', () => {
    expect(cruzaCaja(pos, 50, -10, 10, [])).toBe(true);
    expect(cruzaCaja(pos, 50, 10, -10, [])).toBe(true);
  });

  it('un tramo que solo toca el borde o queda fuera no cruza', () => {
    expect(cruzaCaja(pos, 50, 100, 200, [])).toBe(false);
    expect(cruzaCaja(pos, 100, 0, 100, [])).toBe(false);
    expect(cruzaCaja(pos, 150, 0, 100, [])).toBe(false);
  });

  it('ignora las cajas indicadas', () => {
    expect(cruzaCaja(pos, 50, 0, 50, ['a'])).toBe(false);
    expect(cruzaCaja(pos, 250, 0, 50, ['a'])).toBe(true);
  });
});

describe('puedeRutaPorDebajo', () => {
  // A a la derecha, B a la izquierda, la arista A → B va hacia atrás
  const A = caja(300, 0, 100, 50);
  const B = caja(0, 0, 100, 50);
  const pos: Posiciones = { A, B };
  const e = arista('A', 'B');

  it('es posible con colocación automática y backBelow si nada tapa el paso', () => {
    expect(puedeRutaPorDebajo(e, A, B, pos, { custom: false, backBelow: true })).toBe(true);
  });

  it('es falso con custom, sin backBelow o con both', () => {
    expect(puedeRutaPorDebajo(e, A, B, pos, { custom: true, backBelow: true })).toBe(false);
    expect(puedeRutaPorDebajo(e, A, B, pos, { custom: false, backBelow: false })).toBe(false);
    expect(puedeRutaPorDebajo(e, A, B, pos, { custom: false })).toBe(false);
    expect(puedeRutaPorDebajo(arista('A', 'B', { both: true }), A, B, pos, { custom: false, backBelow: true })).toBe(false);
  });

  it('es falso si otra caja tapa la vertical de bajada', () => {
    // la vertical de B está en x = cx(B) + 12 = 62; la caja C la cruza entre el fondo de B y el nivel de la ruta
    const C = caja(40, 60, 60, 40);
    expect(puedeRutaPorDebajo(e, A, B, { A, B, C }, { custom: false, backBelow: true })).toBe(false);
  });
});

describe('elegirRutas', () => {
  const pos: Posiciones = {
    a: caja(0, 0),
    r: caja(300, 0),
    l: caja(-300, 0),
    d: caja(0, 300),
    u: caja(0, -300),
  };
  const sin = { custom: false };

  it('clasifica por lado con sus lados de enganche', () => {
    const rutas = elegirRutas([arista('a', 'r'), arista('a', 'l'), arista('a', 'd'), arista('a', 'u')], pos, sin);
    expect(rutas.map((r) => [r.kind, r.lados])).toEqual([
      ['right', ['R', 'L']],
      ['left', ['L', 'R']],
      ['below', ['B', 'T']],
      ['above', ['T', 'B']],
    ]);
  });

  it('una arista de un nodo a sí mismo es un bucle sin lados', () => {
    const [r] = elegirRutas([arista('a', 'a')], pos, sin);
    expect(r.kind).toBe('loop');
    expect(r.lados).toBeUndefined();
  });

  it('descarta las aristas con una caja inexistente pero conserva el índice de las demás', () => {
    const rutas = elegirRutas([arista('a', 'zz'), arista('zz', 'a'), arista('a', 'r')], pos, sin);
    expect(rutas).toHaveLength(1);
    expect(rutas[0].indice).toBe(2);
  });

  describe('ruta back', () => {
    const p: Posiciones = { A: caja(300, 0, 100, 50), B: caja(0, 0, 100, 50) };
    const kind = (e: AristaDiagrama, op: { custom: boolean; backBelow?: boolean }) => elegirRutas([e], p, op)[0];

    it('solo con backBelow, sin custom y sin both, y para aristas que van hacia la izquierda', () => {
      const back = kind(arista('A', 'B'), { custom: false, backBelow: true });
      expect(back.kind).toBe('back');
      expect(back.lados).toBeUndefined();
      expect(kind(arista('A', 'B'), { custom: false }).kind).toBe('left');
      expect(kind(arista('A', 'B'), { custom: true, backBelow: true }).kind).toBe('left');
      expect(kind(arista('A', 'B', { both: true }), { custom: false, backBelow: true }).kind).toBe('left');
    });

    it('una arista hacia la derecha no es back aunque haya backBelow', () => {
      expect(kind(arista('B', 'A'), { custom: false, backBelow: true }).kind).toBe('right');
    });
  });
});

describe('repartirPuertos', () => {
  it('un solo enganche por lado va en el centro del lado', () => {
    const pos: Posiciones = { a: caja(0, 0, 100, 60), b: caja(200, 0, 100, 60) };
    const [r] = repartirPuertos(elegirRutas([arista('a', 'b')], pos, { custom: false }), pos);
    expect(r.pts).toEqual([
      { x: 100, y: 30 },
      { x: 200, y: 30 },
    ]);
  });

  it('tres enganches en el lado R se reparten con f = (i+0.5)/n y ordenados por el otro extremo', () => {
    const pos: Posiciones = {
      a: caja(0, 0, 100, 100),
      b1: caja(500, 300, 100, 40),
      b2: caja(500, 0, 100, 40),
      b3: caja(500, 150, 100, 40),
    };
    const rutas = repartirPuertos(
      elegirRutas([arista('a', 'b1'), arista('a', 'b2'), arista('a', 'b3')], pos, { custom: false }),
      pos,
    );
    // top = 0 + min(30, 30) = 30; span = 100 - 10 - 30 = 60 → y = 30 + 60 * (1/6, 3/6, 5/6)
    // orden por el centro de y del otro extremo: b2 (20), b3 (170), b1 (320)
    expect(rutas[1].pts![0]).toEqual({ x: 100, y: 40 });
    expect(rutas[2].pts![0]).toEqual({ x: 100, y: 60 });
    expect(rutas[0].pts![0]).toEqual({ x: 100, y: 80 });
    // en el otro extremo cada una es la única en su lado L: centro
    expect(rutas[0].pts![1]).toEqual({ x: 500, y: 320 });
    expect(rutas[1].pts![1]).toEqual({ x: 500, y: 20 });
    expect(rutas[2].pts![1]).toEqual({ x: 500, y: 170 });
  });

  it('en lados L/R el margen superior es min(30, h*0.3)', () => {
    const pos: Posiciones = {
      a: caja(0, 0, 100, 50),
      b1: caja(500, 0, 100, 40),
      b2: caja(500, 100, 100, 40),
    };
    const rutas = repartirPuertos(
      elegirRutas([arista('a', 'b1'), arista('a', 'b2')], pos, { custom: false }),
      pos,
    );
    // h = 50: top = 15, span = 50 - 10 - 15 = 25 → y = 15 + 25 * (0.25, 0.75)
    expect(rutas[0].pts![0].y).toBeCloseTo(21.25, 6);
    expect(rutas[1].pts![0].y).toBeCloseTo(33.75, 6);
  });

  it('en lados T/B se reparten en horizontal con left = x + 20 y span = w - 40', () => {
    const pos: Posiciones = {
      a: caja(0, 0, 100, 50),
      b1: caja(0, 300, 100, 50),
      b2: caja(150, 300, 100, 50),
    };
    const rutas = repartirPuertos(
      elegirRutas([arista('a', 'b1'), arista('a', 'b2')], pos, { custom: false }),
      pos,
    );
    expect(rutas.map((r) => r.kind)).toEqual(['below', 'below']);
    // en B de a: left = 20, span = 60 → x = 20 + 60 * (0.25, 0.75), ordenados por el centro x del otro extremo
    expect(rutas[0].pts![0]).toEqual({ x: 35, y: 50 });
    expect(rutas[1].pts![0]).toEqual({ x: 65, y: 50 });
    // en T de cada destino va solo: centro
    expect(rutas[0].pts![1]).toEqual({ x: 50, y: 300 });
    expect(rutas[1].pts![1]).toEqual({ x: 200, y: 300 });
  });

  it('el orden de los enganches no depende del de las aristas', () => {
    const pos: Posiciones = {
      a: caja(0, 0, 100, 100),
      b1: caja(500, 300, 100, 40),
      b2: caja(500, 0, 100, 40),
    };
    const rutas = repartirPuertos(
      elegirRutas([arista('a', 'b1'), arista('a', 'b2')], pos, { custom: false }),
      pos,
    );
    // b2 está más arriba que b1, así que su enganche queda por encima
    expect(rutas[1].pts![0].y).toBeLessThan(rutas[0].pts![0].y);
  });

  it('los bucles y las rutas back se devuelven sin puntos', () => {
    const pos: Posiciones = { a: caja(0, 0) };
    const [r] = repartirPuertos(elegirRutas([arista('a', 'a')], pos, { custom: false }), pos);
    expect(r.kind).toBe('loop');
    expect(r.pts).toBeUndefined();
  });

  it('no muta las rutas de entrada', () => {
    const pos: Posiciones = { a: caja(0, 0, 100, 60), b: caja(200, 0, 100, 60) };
    const rutas = elegirRutas([arista('a', 'b')], pos, { custom: false });
    repartirPuertos(rutas, pos);
    expect(rutas[0].pts).toBeUndefined();
  });
});

describe('trazarRuta', () => {
  const horizontal: Posiciones = { a: caja(0, 0, 100, 60), b: caja(200, 0, 100, 60) };
  const rutaDe = (e: AristaDiagrama, pos: Posiciones, op = { custom: false, backBelow: false }): Ruta =>
    repartirPuertos(elegirRutas([e], pos, op), pos)[0];

  it('right: cúbica que empieza por M con dx = max(40, |Δx|/2)', () => {
    const t = trazarRuta(rutaDe(arista('a', 'b'), horizontal), horizontal);
    expect(t.d).toBe('M100,30 C150,30 150,30 200,30');
    expect(t.d.startsWith('M')).toBe(true);
    expect(t.segmentos).toHaveLength(1);
    expect(t.segmentos[0].tipo).toBe('C');
    expect(t.maxX).toBeUndefined();
    expect(t.maxY).toBeUndefined();
  });

  it('right con las cajas muy juntas usa dx mínimo de 40', () => {
    const pos: Posiciones = { a: caja(0, 0, 100, 60), b: caja(130, 0, 100, 60) };
    expect(trazarRuta(rutaDe(arista('a', 'b'), pos), pos).d).toBe('M100,30 C140,30 90,30 130,30');
  });

  it('left: las tangentes miran hacia la izquierda', () => {
    const pos: Posiciones = { a: caja(300, 0, 100, 60), b: caja(0, 0, 100, 60) };
    expect(trazarRuta(rutaDe(arista('a', 'b'), pos), pos).d).toBe('M300,30 C200,30 200,30 100,30');
  });

  it('below y above: dy = max(30, |Δy|/2)', () => {
    const abajo: Posiciones = { a: caja(0, 0, 100, 50), b: caja(0, 200, 100, 50) };
    expect(trazarRuta(rutaDe(arista('a', 'b'), abajo), abajo).d).toBe('M50,50 C50,125 50,125 50,200');
    const arriba: Posiciones = { a: caja(0, 200, 100, 50), b: caja(0, 0, 100, 50) };
    expect(trazarRuta(rutaDe(arista('a', 'b'), arriba), arriba).d).toBe('M50,200 C50,125 50,125 50,50');
  });

  it('sin puertos repartidos usa el centro del lado', () => {
    const ruta = elegirRutas([arista('a', 'b')], horizontal, { custom: false })[0];
    expect(ruta.pts).toBeUndefined();
    expect(trazarRuta(ruta, horizontal).d).toBe('M100,30 C150,30 150,30 200,30');
  });

  it('bucle: bajo la caja, con maxY', () => {
    const pos: Posiciones = { a: caja(0, 0, 100, 60) };
    const t = trazarRuta(rutaDe(arista('a', 'a'), pos), pos);
    expect(t.d).toBe('M36,60 C10,106 90,106 64,60');
    expect(t.maxY).toBe(100);
    expect(t.maxX).toBeUndefined();
  });

  it('bucle en vertical: por la derecha, con maxX', () => {
    const pos: Posiciones = { a: caja(0, 0, 100, 60) };
    const t = trazarRuta(rutaDe(arista('a', 'a'), pos), pos, { vertical: true });
    expect(t.d).toBe('M100,20 C150,-10 150,70 100,40');
    expect(t.maxX).toBe(140);
    expect(t.maxY).toBeUndefined();
  });

  describe('ruta back', () => {
    const pos: Posiciones = { A: caja(300, 0, 100, 50), B: caja(0, 0, 100, 50) };
    const back = rutaDe(arista('A', 'B'), pos, { custom: false, backBelow: true });

    it('baja, cruza por debajo con esquinas Q de radio 14 y sube', () => {
      expect(back.kind).toBe('back');
      const t = trazarRuta(back, pos);
      expect(t.d).toBe('M338,50 L338,66 Q338,80 324,80 L76,80 Q62,80 62,66 L62,50');
      expect(t.segmentos.map((s) => s.tipo)).toEqual(['L', 'Q', 'L', 'Q', 'L']);
      expect(t.maxY).toBe(92);
    });

    it('backN escalona las rutas paralelas 18 px cada una', () => {
      const t = trazarRuta(back, pos, { backN: 2 });
      expect(t.d).toBe('M338,50 L338,102 Q338,116 324,116 L76,116 Q62,116 62,102 L62,50');
      expect(t.maxY).toBe(128);
    });

    it('el tramo horizontal queda por debajo de todas las cajas que cruza', () => {
      const conAlta: Posiciones = { ...pos, C: caja(150, 0, 100, 120) };
      const t = trazarRuta(back, conAlta);
      expect(t.maxY).toBe(120 + 30 + 12);
    });
  });
});

describe('longitudRuta y puntoEnRuta', () => {
  it('la longitud de una recta es la distancia entre sus extremos', () => {
    expect(longitudRuta([recta(0, 0, 30, 40)])).toBeCloseTo(50, 9);
  });

  it('suma los tramos de una ruta de varias rectas', () => {
    expect(longitudRuta([recta(0, 0, 10, 0), recta(10, 0, 10, 10)])).toBeCloseTo(20, 9);
  });

  it('una cúbica y una cuadrática alineadas miden la distancia entre sus extremos', () => {
    const c: Segmento = {
      tipo: 'C',
      p0: { x: 0, y: 0 },
      c1: { x: 100 / 3, y: 0 },
      c2: { x: 200 / 3, y: 0 },
      p1: { x: 100, y: 0 },
    };
    const q: Segmento = { tipo: 'Q', p0: { x: 0, y: 0 }, c: { x: 50, y: 0 }, p1: { x: 100, y: 0 } };
    expect(longitudRuta([c])).toBeCloseTo(100, 6);
    expect(longitudRuta([q])).toBeCloseTo(100, 6);
  });

  it('una curva mide más que la cuerda y menos que su polígono de control', () => {
    const c: Segmento = {
      tipo: 'C',
      p0: { x: 0, y: 0 },
      c1: { x: 0, y: 100 },
      c2: { x: 100, y: 100 },
      p1: { x: 100, y: 0 },
    };
    const l = longitudRuta([c]);
    expect(l).toBeGreaterThan(100);
    expect(l).toBeLessThan(300);
  });

  it('una ruta vacía mide 0', () => {
    expect(longitudRuta([])).toBe(0);
  });

  it('el punto a mitad de una recta es su centro, con la normal (la tangente girada 90 grados)', () => {
    const p = puntoEnRuta([recta(0, 0, 30, 40)], 25);
    expect(p.x).toBeCloseTo(15, 9);
    expect(p.y).toBeCloseTo(20, 9);
    expect(p.nx).toBeCloseTo(-0.8, 9);
    expect(p.ny).toBeCloseTo(0.6, 9);
  });

  it('pasa de un tramo al siguiente', () => {
    const p = puntoEnRuta([recta(0, 0, 10, 0), recta(10, 0, 10, 10)], 15);
    expect(p.x).toBeCloseTo(10, 9);
    expect(p.y).toBeCloseTo(5, 9);
    expect(p.nx).toBeCloseTo(-1, 9);
    expect(p.ny).toBeCloseTo(0, 9);
  });

  it('limita la distancia a [0, longitud]', () => {
    const s = [recta(0, 0, 30, 40)];
    expect(puntoEnRuta(s, -10)).toMatchObject({ x: 0, y: 0 });
    const fin = puntoEnRuta(s, 1000);
    expect(fin.x).toBeCloseTo(30, 9);
    expect(fin.y).toBeCloseTo(40, 9);
  });

  it('con una ruta vacía devuelve el origen sin NaN', () => {
    expect(puntoEnRuta([], 10)).toEqual({ x: 0, y: 0, nx: 0, ny: 0 });
  });

  it('el punto medio de una cúbica simétrica es su centro', () => {
    const c: Segmento = {
      tipo: 'C',
      p0: { x: 100, y: 30 },
      c1: { x: 150, y: 30 },
      c2: { x: 150, y: 30 },
      p1: { x: 200, y: 30 },
    };
    const p = puntoEnRuta([c], longitudRuta([c]) / 2);
    expect(p.x).toBeCloseTo(150, 6);
    expect(p.y).toBeCloseTo(30, 6);
  });
});

describe('posicionEtiquetas', () => {
  const ruta = (kind: Ruta['kind']): Ruta => ({ indice: 0, arista: arista('a', 'b'), kind });
  const horizontal = { segmentos: [recta(0, 0, 100, 0)] };

  it('la etiqueta va en el punto medio de la longitud', () => {
    const p = posicionEtiquetas(ruta('right'), horizontal);
    expect(p.etiqueta.x).toBeCloseTo(50, 9);
    expect(p.etiqueta.y).toBeCloseTo(0, 9);
    expect(p.lateral).toBe(false);
  });

  it('las multiplicidades quedan a 16 px de los extremos, desplazadas 11 px por la normal y 3 px hacia arriba', () => {
    const p = posicionEtiquetas(ruta('right'), horizontal);
    // normal de una recta hacia +x: (0, 1). El inicio queda debajo (+11) y el final encima (-11) como en el prototipo
    expect(p.extremos[0].x).toBeCloseTo(16, 9);
    expect(p.extremos[0].y).toBeCloseTo(11 - 3, 9);
    expect(p.extremos[1].x).toBeCloseTo(84, 9);
    expect(p.extremos[1].y).toBeCloseTo(-11 - 3, 9);
  });

  it('en una ruta vertical las multiplicidades se desplazan en horizontal', () => {
    const p = posicionEtiquetas(ruta('below'), { segmentos: [recta(50, 0, 50, 100)] });
    expect(p.etiqueta.x).toBeCloseTo(50, 9);
    expect(p.etiqueta.y).toBeCloseTo(50, 9);
    expect(p.extremos[0].x).toBeCloseTo(50 - 11, 9);
    expect(p.extremos[0].y).toBeCloseTo(16 - 3, 9);
    expect(p.extremos[1].x).toBeCloseTo(50 + 11, 9);
    expect(p.extremos[1].y).toBeCloseTo(84 - 3, 9);
  });

  it('con una cúbica recta calculada de verdad, las multiplicidades siguen a 16 px de cada extremo', () => {
    const pos: Posiciones = { a: caja(0, 0, 100, 60), b: caja(200, 0, 100, 60) };
    const r = repartirPuertos(elegirRutas([arista('a', 'b')], pos, { custom: false }), pos)[0];
    const trazo = trazarRuta(r, pos);
    const p = posicionEtiquetas(r, trazo);
    expect(p.etiqueta.x).toBeCloseTo(150, 6);
    expect(p.etiqueta.y).toBeCloseTo(30, 6);
    expect(p.extremos[0].x).toBeCloseTo(116, 6);
    expect(p.extremos[1].x).toBeCloseTo(184, 6);
  });

  it('un bucle en vertical es lateral y la etiqueta se desplaza 6 px a la derecha', () => {
    const pos: Posiciones = { a: caja(0, 0, 100, 60) };
    const r = elegirRutas([arista('a', 'a')], pos, { custom: false })[0];
    const trazo = trazarRuta(r, pos, { vertical: true });
    const normal = posicionEtiquetas(r, trazo);
    const lateral = posicionEtiquetas(r, trazo, { vertical: true });
    expect(normal.lateral).toBe(false);
    expect(lateral.lateral).toBe(true);
    expect(lateral.etiqueta.x).toBeCloseTo(normal.etiqueta.x + 6, 9);
    expect(lateral.etiqueta.y).toBeCloseTo(normal.etiqueta.y, 9);
  });

  it('un bucle que no es vertical no es lateral', () => {
    const p = posicionEtiquetas(ruta('loop'), horizontal, { vertical: false });
    expect(p.lateral).toBe(false);
  });
});

describe('calcularLienzo', () => {
  const pos: Posiciones = { a: caja(10, 10, 100, 50), b: caja(200, 100, 80, 60) };

  it('es el máximo de x+w e y+h más pad', () => {
    expect(calcularLienzo(pos, [], 30)).toEqual({ ancho: 310, alto: 190 });
  });

  it('tiene en cuenta los maxX y maxY de las rutas, solo si sobresalen', () => {
    expect(calcularLienzo(pos, [{ maxX: 400 }, { maxY: 300 }, {}], 30)).toEqual({ ancho: 430, alto: 330 });
    expect(calcularLienzo(pos, [{ maxX: 5, maxY: 5 }], 30)).toEqual({ ancho: 310, alto: 190 });
  });

  it('sin cajas es solo pad', () => {
    expect(calcularLienzo({}, [], 30)).toEqual({ ancho: 30, alto: 30 });
  });
});

describe('calcularResaltado', () => {
  const aristas = [arista('a', 'b'), arista('b', 'c'), arista('c', 'b', { both: true })];

  it('sin id no hay nada resaltado', () => {
    const r = calcularResaltado(null, aristas);
    expect(r.near.size).toBe(0);
    expect(r.aristas).toEqual([
      { on: false, dir: '' },
      { on: false, dir: '' },
      { on: false, dir: '' },
    ]);
  });

  it('sin id también en modo directional', () => {
    const r = calcularResaltado(null, aristas, { directional: true });
    expect(r.near.size).toBe(0);
    expect(r.aristas.every((x) => !x.on && x.dir === '')).toBe(true);
  });

  it('normal: activa todas las aristas que tocan el nodo y marca sus extremos como cercanos', () => {
    const r = calcularResaltado('a', aristas);
    expect(r.aristas.map((x) => x.on)).toEqual([true, false, false]);
    expect([...r.near].sort()).toEqual(['a', 'b']);

    const rb = calcularResaltado('b', aristas);
    expect(rb.aristas.map((x) => x.on)).toEqual([true, true, true]);
    expect([...rb.near].sort()).toEqual(['a', 'b', 'c']);
    expect(rb.aristas.every((x) => x.dir === '')).toBe(true);
  });

  it('directional: solo las que salen (fwd); las que solo llegan no se activan', () => {
    const r = calcularResaltado('a', [arista('a', 'b'), arista('c', 'a')], { directional: true });
    expect(r.aristas).toEqual([
      { on: true, dir: 'fwd' },
      { on: false, dir: '' },
    ]);
    expect([...r.near].sort()).toEqual(['a', 'b']);
  });

  it('directional: una arista both que llega al nodo se activa con dir rev', () => {
    const r = calcularResaltado('b', aristas, { directional: true });
    expect(r.aristas).toEqual([
      { on: false, dir: '' }, // a→b solo llega
      { on: true, dir: 'fwd' }, // b→c sale
      { on: true, dir: 'rev' }, // c↔b es both y llega a b
    ]);
    expect([...r.near].sort()).toEqual(['b', 'c']);
  });

  it('directional: una arista both que sale del nodo es fwd', () => {
    const r = calcularResaltado('c', aristas, { directional: true });
    expect(r.aristas[2]).toEqual({ on: true, dir: 'fwd' });
  });

  it('un id que no está en ninguna arista solo se marca a sí mismo', () => {
    const r = calcularResaltado('zz', aristas);
    expect([...r.near]).toEqual(['zz']);
    expect(r.aristas.every((x) => !x.on)).toBe(true);
  });

  it('devuelve una entrada por arista, en el mismo orden', () => {
    expect(calcularResaltado('a', aristas).aristas).toHaveLength(aristas.length);
    expect(calcularResaltado('a', []).aristas).toEqual([]);
  });
});

describe('calcularZoom', () => {
  it('es 1 si cabe (también justo)', () => {
    expect(calcularZoom(800, 1000)).toBe(1);
    expect(calcularZoom(1000, 1000)).toBe(1);
  });

  it('es proporcional si no cabe', () => {
    expect(calcularZoom(1250, 1000)).toBeCloseTo(0.8, 9);
    expect(calcularZoom(1500, 1000)).toBeCloseTo(2 / 3, 9);
  });

  it('nunca baja de 0,6', () => {
    expect(calcularZoom(2000, 1000)).toBe(0.6);
    expect(calcularZoom(100000, 1000)).toBe(0.6);
  });

  it('con fit = false es 1 aunque no quepa', () => {
    expect(calcularZoom(5000, 1000, false)).toBe(1);
  });

  it('con un espacio disponible nulo no da 0 ni infinito', () => {
    expect(calcularZoom(500, 0)).toBe(1);
  });
});

describe('moverCaja', () => {
  const pos: Posiciones = { a: caja(100, 100, 50, 40), b: caja(300, 50, 60, 30) };

  it('mueve la caja arrastrada nx = ox + dx/zoom y no toca las demás', () => {
    const r = moverCaja(pos, 'a', { x: 100, y: 100 }, { x: 30, y: -20 }, 1);
    expect(r.pos['a']).toEqual({ x: 130, y: 80, w: 50, h: 40 });
    expect(r.pos['b']).toEqual(pos['b']);
    expect(r.empuje).toEqual({ x: 0, y: 0 });
  });

  it('con zoom distinto de 1 divide el desplazamiento por el zoom', () => {
    expect(moverCaja(pos, 'a', { x: 100, y: 100 }, { x: 30, y: -20 }, 2).pos['a']).toMatchObject({ x: 115, y: 90 });
    expect(moverCaja(pos, 'a', { x: 100, y: 100 }, { x: 10, y: 10 }, 0.5).pos['a']).toMatchObject({ x: 120, y: 120 });
  });

  it('si se sale por la izquierda las demás cajas se apartan y la arrastrada queda en 0', () => {
    const r = moverCaja(pos, 'a', { x: 10, y: 100 }, { x: -40, y: 0 }, 1);
    expect(r.empuje).toEqual({ x: 30, y: 0 });
    expect(r.pos['a']).toMatchObject({ x: 0, y: 100 });
    expect(r.pos['b']).toMatchObject({ x: 330, y: 50 });
  });

  it('si se sale por arriba las demás cajas bajan', () => {
    const r = moverCaja(pos, 'a', { x: 50, y: 10 }, { x: 0, y: -25 }, 1);
    expect(r.empuje).toEqual({ x: 0, y: 15 });
    expect(r.pos['a']).toMatchObject({ x: 50, y: 0 });
    expect(r.pos['b']).toMatchObject({ x: 300, y: 65 });
  });

  it('empuja en los dos ejes a la vez, y el empuje cuenta con el zoom', () => {
    const r = moverCaja(pos, 'a', { x: 5, y: 5 }, { x: -20, y: -20 }, 2);
    // nx = 5 - 10 = -5; ny = -5
    expect(r.empuje).toEqual({ x: 5, y: 5 });
    expect(r.pos['a']).toMatchObject({ x: 0, y: 0 });
    expect(r.pos['b']).toMatchObject({ x: 305, y: 55 });
  });

  it('ninguna caja queda en negativo', () => {
    const r = moverCaja(pos, 'a', { x: 0, y: 0 }, { x: -500, y: -500 }, 1);
    for (const c of Object.values(r.pos)) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
    }
  });

  it('no muta las posiciones de entrada', () => {
    const copia = JSON.parse(JSON.stringify(pos));
    const origen = { x: 10, y: 10 };
    moverCaja(pos, 'a', origen, { x: -40, y: -40 }, 1);
    expect(pos).toEqual(copia);
    expect(origen).toEqual({ x: 10, y: 10 });
  });
});

describe('centrarPosiciones', () => {
  it('mueve todas lo mismo: la de más a la izquierda a pad y la más alta a arriba', () => {
    expect(centrarPosiciones({ A: { x: 200, y: 150 }, B: { x: 410.4, y: 90 } }, 30, 40)).toEqual({
      A: { x: 30, y: 100 },
      B: { x: 240, y: 40 },
    });
  });

  it('también acerca al borde si alguna se ha salido por la izquierda o por arriba', () => {
    expect(centrarPosiciones({ A: { x: -20, y: -10 }, B: { x: 100, y: 50 } })).toEqual({
      A: { x: 30, y: 80 },
      B: { x: 150, y: 140 },
    });
  });

  it('sin posiciones devuelve un objeto vacío', () => {
    expect(centrarPosiciones({})).toEqual({});
  });
});

describe('normalizarPosiciones', () => {
  it('redondea x e y y no incluye w ni h', () => {
    const r = normalizarPosiciones({
      a: { x: 10.4, y: 20.5, w: 100, h: 50 },
      b: { x: 7.6, y: 0.2, w: 1, h: 1 },
    });
    expect(r).toEqual({ a: { x: 10, y: 21 }, b: { x: 8, y: 0 } });
    expect(Object.keys(r['a'])).toEqual(['x', 'y']);
  });
});

describe('direccionAutoScroll', () => {
  const rect = { left: 100, right: 900 };

  it('en el centro no hay desplazamiento', () => {
    expect(direccionAutoScroll(500, 400, rect, 800)).toEqual({ hx: 0, vy: 0 });
  });

  it('cerca del borde derecho o izquierdo del contenedor desplaza 14 px', () => {
    expect(direccionAutoScroll(860, 400, rect, 800).hx).toBe(14);
    expect(direccionAutoScroll(140, 400, rect, 800).hx).toBe(-14);
  });

  it('el borde mide 50 px y es estricto', () => {
    expect(direccionAutoScroll(850, 400, rect, 800).hx).toBe(0);
    expect(direccionAutoScroll(851, 400, rect, 800).hx).toBe(14);
    expect(direccionAutoScroll(150, 400, rect, 800).hx).toBe(0);
    expect(direccionAutoScroll(149, 400, rect, 800).hx).toBe(-14);
  });

  it('cerca del borde inferior o superior de la ventana desplaza en vertical', () => {
    expect(direccionAutoScroll(500, 780, rect, 800).vy).toBe(14);
    expect(direccionAutoScroll(500, 20, rect, 800).vy).toBe(-14);
    expect(direccionAutoScroll(500, 750, rect, 800).vy).toBe(0);
    expect(direccionAutoScroll(500, 50, rect, 800).vy).toBe(0);
  });

  it('en una esquina desplaza en los dos ejes', () => {
    expect(direccionAutoScroll(890, 790, rect, 800)).toEqual({ hx: 14, vy: 14 });
    expect(direccionAutoScroll(110, 10, rect, 800)).toEqual({ hx: -14, vy: -14 });
  });
});

describe('calcularDiagrama', () => {
  const medidas = { a: { w: 100, h: 40 }, b: { w: 100, h: 40 }, c: { w: 100, h: 40 } };

  it('a→b: posiciones, ruta, huecos y lienzo como el prototipo (colGap 90, rowGap 28, pad 30)', () => {
    const r = calcularDiagrama({ ids: ['a', 'b'], aristas: [arista('a', 'b')], medidas });
    expect(r.pos['a']).toEqual({ x: 30, y: 30, w: 100, h: 40 });
    expect(r.pos['b']).toEqual({ x: 220, y: 30, w: 100, h: 40 });
    expect(r.huecos).toEqual([90, 90]);
    expect(r.rutas).toHaveLength(1);
    expect(r.rutas[0].kind).toBe('right');
    expect(r.rutas[0].d).toBe('M130,50 C175,50 175,50 220,50');
    expect(r.rutas[0].etiqueta).toBeUndefined();
    expect(r.rutas[0].extremos).toBeUndefined();
    expect(r.ancho).toBe(350);
    expect(r.alto).toBe(100);
    expect(r.custom).toBe(false);
  });

  it('respeta colGap, rowGap y pad', () => {
    const r = calcularDiagrama({
      ids: ['a', 'b', 'c'],
      aristas: [arista('a', 'b'), arista('a', 'c')],
      medidas,
      opciones: { colGap: 10, rowGap: 5, pad: 4 },
    });
    // la capa 1 mide 40 + 5 + 40 = 85 y a (40) se centra: y = 4 + 45 / 2
    expect(r.pos['a']).toMatchObject({ x: 4, y: 26.5 });
    expect(r.pos['b']).toMatchObject({ x: 4 + 100 + 10, y: 4 });
    expect(r.pos['c']).toMatchObject({ x: 114, y: 4 + 40 + 5 });
    expect(r.ancho).toBe(214 + 4);
  });

  it('con etiqueta y fitLabels deja sitio a la etiqueta y la coloca en medio', () => {
    const r = calcularDiagrama({
      ids: ['a', 'b'],
      aristas: [arista('a', 'b', { label: 'tiene' })],
      medidas,
      opciones: { fitLabels: true },
      medirEtiqueta: () => ({ w: 120, h: 20 }),
    });
    expect(r.huecos[0]).toBe(170);
    expect(r.pos['b'].x).toBe(300);
    expect(r.rutas[0].etiqueta!.x).toBeCloseTo(215, 6);
    expect(r.rutas[0].etiqueta!.y).toBeCloseTo(50, 6);
    expect(r.rutas[0].etiquetaLateral).toBe(false);
  });

  it('sin fitLabels la etiqueta no cambia el hueco', () => {
    const r = calcularDiagrama({
      ids: ['a', 'b'],
      aristas: [arista('a', 'b', { label: 'tiene' })],
      medidas,
      medirEtiqueta: () => ({ w: 500, h: 20 }),
    });
    expect(r.huecos[0]).toBe(90);
  });

  it('las multiplicidades (ends) salen a 16 px de cada extremo', () => {
    const r = calcularDiagrama({
      ids: ['a', 'b'],
      aristas: [arista('a', 'b', { ends: { from: '1', to: '0..*' } })],
      medidas,
    });
    const [e0, e1] = r.rutas[0].extremos!;
    expect(e0.x).toBeCloseTo(130 + 16, 6);
    expect(e0.y).toBeCloseTo(50 + 11 - 3, 6);
    expect(e1.x).toBeCloseTo(220 - 16, 6);
    expect(e1.y).toBeCloseTo(50 - 11 - 3, 6);
    expect(r.rutas[0].etiqueta).toBeUndefined();
  });

  it('un bucle cuelga bajo la caja y agranda el lienzo', () => {
    const r = calcularDiagrama({ ids: ['a'], aristas: [arista('a', 'a')], medidas });
    expect(r.rutas[0].kind).toBe('loop');
    expect(r.rutas[0].d).toBe('M66,70 C40,116 120,116 94,70');
    // la caja acaba en y = 70, el bucle llega a 110: alto = 110 + 30
    expect(r.alto).toBe(140);
    expect(r.ancho).toBe(160);
  });

  it('un bucle en vertical va por la derecha y deja sitio a su etiqueta', () => {
    const r = calcularDiagrama({
      ids: ['a'],
      aristas: [arista('a', 'a', { label: 'se sigue' })],
      medidas,
      opciones: { vertical: true },
      medirEtiqueta: () => ({ w: 40, h: 20 }),
    });
    expect(r.rutas[0].etiquetaLateral).toBe(true);
    // el punto medio del bucle está en x = 167,5; la etiqueta, 6 px más a la derecha, ocupa 40 px y luego pad
    expect(r.rutas[0].etiqueta!.x).toBeCloseTo(173.5, 6);
    expect(r.ancho).toBeCloseTo(173.5 + 40 + 30, 6);
  });

  it('en vertical las capas son filas', () => {
    const r = calcularDiagrama({
      ids: ['a', 'b'],
      aristas: [arista('a', 'b')],
      medidas,
      opciones: { vertical: true },
    });
    expect(r.pos['a']).toEqual({ x: 30, y: 30, w: 100, h: 40 });
    expect(r.pos['b']).toEqual({ x: 30, y: 160, w: 100, h: 40 });
    expect(r.rutas[0].kind).toBe('below');
    expect(r.rutas[0].d).toBe('M80,70 C80,115 80,115 80,160');
    expect(r.ancho).toBe(160);
    expect(r.alto).toBe(230);
  });

  it('en vertical con fitLabels el hueco usa el alto de la etiqueta + 40', () => {
    const r = calcularDiagrama({
      ids: ['a', 'b'],
      aristas: [arista('a', 'b', { label: 'x' })],
      medidas,
      opciones: { vertical: true, fitLabels: true },
      medirEtiqueta: () => ({ w: 300, h: 80 }),
    });
    expect(r.huecos[0]).toBe(120);
    expect(r.pos['b'].y).toBe(30 + 40 + 120);
  });

  it('longest coloca un nodo con dos caminos en la capa más profunda', () => {
    const aristas = [arista('a', 'b'), arista('b', 'c'), arista('a', 'c')];
    const sinLongest = calcularDiagrama({ ids: ['a', 'b', 'c'], aristas, medidas });
    const conLongest = calcularDiagrama({ ids: ['a', 'b', 'c'], aristas, medidas, opciones: { longest: true } });
    expect(sinLongest.pos['c'].x).toBe(sinLongest.pos['b'].x);
    expect(conLongest.pos['c'].x).toBe(30 + 2 * (100 + 90));
  });

  it('roots explícito se usa para las capas', () => {
    const aristas = [arista('a', 'b'), arista('b', 'c'), arista('c', 'a')];
    const r = calcularDiagrama({ ids: ['a', 'b', 'c'], aristas, medidas, opciones: { roots: ['a'] } });
    expect(r.pos['a'].x).toBeLessThan(r.pos['b'].x);
    expect(r.pos['b'].x).toBeLessThan(r.pos['c'].x);
  });

  describe('backBelow', () => {
    const ids = ['a', 'b', 'c'];
    const cadena = [arista('a', 'b'), arista('b', 'c')];

    it('con backBelow la arista hacia atrás pasa por debajo y agranda el alto', () => {
      const r = calcularDiagrama({
        ids,
        aristas: [...cadena, arista('c', 'a')],
        medidas,
        opciones: { roots: ['a'], backBelow: true },
      });
      expect(r.rutas.map((x) => x.kind)).toEqual(['right', 'right', 'back']);
      // fondo de las cajas 70, ruta a 100, maxY = 112, pad 30
      expect(r.rutas[2].d).toBe('M448,70 L448,86 Q448,100 434,100 L106,100 Q92,100 92,86 L92,70');
      expect(r.alto).toBe(142);
    });

    it('las rutas back paralelas se escalonan 18 px', () => {
      const r = calcularDiagrama({
        ids,
        aristas: [...cadena, arista('c', 'a'), arista('c', 'b')],
        medidas,
        opciones: { roots: ['a'], backBelow: true },
      });
      expect(r.rutas.filter((x) => x.kind === 'back')).toHaveLength(2);
      expect(r.rutas[2].d).toContain('L106,100');
      expect(r.rutas[3].d).toContain('118');
      expect(r.alto).toBe(118 + 12 + 30);
    });

    it('sin backBelow esa misma arista es una curva lateral hacia la izquierda', () => {
      const r = calcularDiagrama({
        ids,
        aristas: [...cadena, arista('c', 'a')],
        medidas,
        opciones: { roots: ['a'] },
      });
      expect(r.rutas[2].kind).toBe('left');
      expect(r.alto).toBe(100);
    });

    it('con posiciones guardadas (custom) ya no hay back', () => {
      const r = calcularDiagrama({
        ids,
        aristas: [...cadena, arista('c', 'a')],
        medidas,
        guardadas: { a: { x: 500, y: 300 } },
        opciones: { roots: ['a'], backBelow: true },
      });
      expect(r.custom).toBe(true);
      expect(r.rutas.some((x) => x.kind === 'back')).toBe(false);
    });
  });

  describe('posiciones guardadas', () => {
    it('sustituyen a las automáticas, mantienen w y h y cuentan para el lienzo', () => {
      const r = calcularDiagrama({
        ids: ['a', 'b'],
        aristas: [arista('a', 'b')],
        medidas,
        guardadas: { a: { x: 500, y: 300 } },
      });
      expect(r.custom).toBe(true);
      expect(r.pos['a']).toEqual({ x: 500, y: 300, w: 100, h: 40 });
      expect(r.pos['b']).toEqual({ x: 220, y: 30, w: 100, h: 40 });
      expect(r.ancho).toBe(630);
      expect(r.alto).toBe(370);
    });

    it('{} o null vuelven a la colocación automática', () => {
      const auto = calcularDiagrama({ ids: ['a', 'b'], aristas: [arista('a', 'b')], medidas });
      for (const guardadas of [{}, null]) {
        const r = calcularDiagrama({ ids: ['a', 'b'], aristas: [arista('a', 'b')], medidas, guardadas });
        expect(r.custom).toBe(false);
        expect(r.pos).toEqual(auto.pos);
      }
    });

    it('la ruta se recalcula desde las posiciones guardadas', () => {
      const r = calcularDiagrama({
        ids: ['a', 'b'],
        aristas: [arista('a', 'b')],
        medidas,
        guardadas: { a: { x: 30, y: 400 }, b: { x: 30, y: 30 } },
      });
      expect(r.rutas[0].kind).toBe('above');
    });
  });

  describe('casos límite', () => {
    it('sin medidas (antes de medir) no hay NaN y todas las cajas valen 0x0', () => {
      const r = calcularDiagrama({ ids: ['a', 'b'], aristas: [arista('a', 'b'), arista('b', 'b')], medidas: {} });
      expect(sinNumerosRaros(r)).toBe(true);
      expect(r.pos['a']).toMatchObject({ w: 0, h: 0 });
    });

    it('sin nodos ni aristas', () => {
      const r = calcularDiagrama({ ids: [], aristas: [], medidas: {} });
      expect(r.pos).toEqual({});
      expect(r.rutas).toEqual([]);
      expect(r.huecos).toEqual([]);
      expect(r.ancho).toBe(30);
      expect(r.alto).toBe(30);
    });

    it('descarta las aristas a nodos inexistentes y conserva el índice de las demás', () => {
      const r = calcularDiagrama({
        ids: ['a', 'b'],
        aristas: [arista('a', 'zz'), arista('a', 'b')],
        medidas,
      });
      expect(r.rutas).toHaveLength(1);
      expect(r.rutas[0].indice).toBe(1);
    });

    it('varias aristas desde un mismo lado reparten sus puntos de enganche', () => {
      const r = calcularDiagrama({
        ids: ['a', 'b', 'c'],
        aristas: [arista('a', 'b'), arista('a', 'c')],
        medidas: { a: { w: 100, h: 100 }, b: { w: 100, h: 40 }, c: { w: 100, h: 40 } },
      });
      const [r0, r1] = r.rutas;
      expect(r0.pts![0].x).toBe(r1.pts![0].x);
      expect(r0.pts![0].y).not.toBe(r1.pts![0].y);
    });

    it('no muta sus entradas', () => {
      const entrada = {
        ids: ['a', 'b'],
        aristas: [arista('a', 'b', { label: 'x' })],
        medidas: { a: { w: 10, h: 10 }, b: { w: 10, h: 10 } },
        guardadas: { a: { x: 1, y: 2 } },
        opciones: { backBelow: true },
      };
      const copia = JSON.parse(JSON.stringify(entrada));
      calcularDiagrama(entrada);
      expect(entrada).toEqual(copia);
    });
  });
});
