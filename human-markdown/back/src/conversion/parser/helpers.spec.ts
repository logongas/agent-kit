import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ATRIBUTOS_REGLA,
  ErrorConversion,
  REF_TYPES,
  claveSeccion,
  kv,
  kvBlock,
  letraPrincipal,
  list,
  parseStep,
  refType,
  ruleNode,
  splitTop,
  tree,
  unquote,
  type NodoArbol,
  leerEntidadOperacion,
  PATRON_ENTIDAD_OPERACION,
} from './helpers.js';

const FIXTURE = join(
  import.meta.dirname,
  '../../../test/fixtures/banco-cuentas/spec.md',
);
const LINEAS_SPEC = readFileSync(FIXTURE, 'utf8').split('\n');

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

/** Primer nodo (en profundidad) cuyo texto empieza por `texto`. */
function nodo(nodos: NodoArbol[], texto: string): NodoArbol {
  const buscar = (ns: NodoArbol[]): NodoArbol | undefined => {
    for (const n of ns) {
      if (n.text.startsWith(texto)) return n;
      const dentro = buscar(n.kids);
      if (dentro) return dentro;
    }
    return undefined;
  };
  const encontrado = buscar(nodos);
  if (!encontrado) throw new Error(`No hay un nodo «${texto}»`);
  return encontrado;
}

/** Nodo de regla sin hijos más allá de los atributos dados. */
const regla = (texto: string, ...atributos: string[]): NodoArbol => ({
  text: texto,
  ind: 0,
  linea: 1,
  kids: atributos.map((a, i) => ({ text: a, ind: 2, linea: 2 + i, kids: [] })),
});

describe('fixture banco-cuentas (comprobación de los números de línea usados)', () => {
  it('los bloques que usan los tests están donde se espera', () => {
    expect(bloque('entidad', 'Cuenta').linea).toBe(97);
    expect(bloque('accion', 'Cuenta · Cerrar').linea).toBe(163);
    expect(bloque('caso-uso', 'CU-01 · Consultar mis cuentas').linea).toBe(405);
    expect(bloque('caso-uso', 'CU-02 · Abrir una cuenta').linea).toBe(455);
  });
});

describe('refType y REF_TYPES', () => {
  it('refType devuelve el tipo del identificador', () => {
    expect(refType('VAL-04')).toBe('VAL');
    expect(refType('RUI-01')).toBe('RUI');
    expect(refType('P-01')).toBe('P');
    expect(refType('R-07')).toBe('R');
  });

  it('REF_TYPES lista los tipos del prototipo separados por |', () => {
    expect(REF_TYPES.split('|')).toEqual([
      'RUI',
      'RES',
      'VAL',
      'RN',
      'CC',
      'CU',
      'ESC',
      'R',
      'P',
      'S',
      'Q',
    ]);
  });

  it('todos los identificadores del fixture tienen un tipo de REF_TYPES', () => {
    const ids = new Set(
      [...LINEAS_SPEC.join('\n').matchAll(/\b([A-Z]+)-\d{2}\b/g)].map(
        (m) => m[1],
      ),
    );
    expect(ids.size).toBeGreaterThan(5);
    for (const tipo of ids) {
      expect(REF_TYPES.split('|')).toContain(tipo);
    }
  });

  it('REF_TYPES sirve para una regex que reconoce el identificador entero', () => {
    const re = new RegExp(`^(?:${REF_TYPES})-\\d{2}$`);
    for (const id of ['RUI-01', 'RES-01', 'VAL-04', 'R-07', 'ESC-12', 'Q-01']) {
      expect(re.test(id)).toBe(true);
    }
    expect(re.test('XX-01')).toBe(false);
  });
});

describe('splitTop', () => {
  it('parte por comas y recorta', () => {
    expect(splitTop('a,  b ,c')).toEqual(['a', 'b', 'c']);
  });

  it('no parte dentro de paréntesis (enum con un modificador)', () => {
    expect(splitTop('enum(PARTICULAR, EMPRESA), requerido')).toEqual([
      'enum(PARTICULAR, EMPRESA)',
      'requerido',
    ]);
  });

  it('respeta paréntesis anidados', () => {
    expect(splitTop('f(a, g(b, c), d), e, h(i(j, k))')).toEqual([
      'f(a, g(b, c), d)',
      'e',
      'h(i(j, k))',
    ]);
  });

  it('trocea el tipo con sus modificadores y la nota', () => {
    expect(splitTop('texto(9), requerido, > 0 — DNI o CIF')).toEqual([
      'texto(9)',
      'requerido',
      '> 0 — DNI o CIF',
    ]);
    expect(splitTop('texto(24), calculado, > 0')).toEqual([
      'texto(24)',
      'calculado',
      '> 0',
    ]);
  });

  it('descarta el último trozo si queda vacío, pero no los intermedios', () => {
    expect(splitTop('a, b,')).toEqual(['a', 'b']);
    expect(splitTop('a,, b')).toEqual(['a', '', 'b']);
  });

  it('cadena vacía o solo espacios → []', () => {
    expect(splitTop('')).toEqual([]);
    expect(splitTop('   ')).toEqual([]);
  });

  it('admite otro separador, también fuera de paréntesis solamente', () => {
    expect(splitTop('a | b(c | d) | e', '|')).toEqual(['a', 'b(c | d)', 'e']);
  });
});

describe('list', () => {
  it('undefined y cadena vacía → []', () => {
    expect(list(undefined)).toEqual([]);
    expect(list('')).toEqual([]);
  });

  it('lista de requisitos del fixture (línea 130)', () => {
    expect(list('R-01, R-05')).toEqual(['R-01', 'R-05']);
  });

  it('quita los elementos vacíos', () => {
    expect(list('a, , b,')).toEqual(['a', 'b']);
  });

  it('respeta los paréntesis', () => {
    expect(list('enum(A, B), requerido')).toEqual(['enum(A, B)', 'requerido']);
  });
});

describe('kvBlock', () => {
  it('título, id y nombre de un caso de uso del fixture', () => {
    const { lines, linea } = bloque(
      'caso-uso',
      'CU-01 · Consultar mis cuentas',
    );
    const b = kvBlock(lines, linea);
    expect(b.title).toBe('CU-01 · Consultar mis cuentas');
    expect(b.id).toBe('CU-01');
    expect(b.name).toBe('Consultar mis cuentas');
    expect(b.linea).toBe(405);
    expect(b.items.map((i) => i.key)).toEqual([
      'actor',
      'requisitos',
      'pantallas',
      'pasos',
    ]);
  });

  it('sin " · " en el título: id null y name es el título entero', () => {
    const b = kvBlock(['Cliente particular', '  icono: persona'], 27);
    expect(b.id).toBeNull();
    expect(b.name).toBe('Cliente particular');
  });

  it('valores recortados y línea de cada item (CU-01, líneas 406-409)', () => {
    const { lines, linea } = bloque(
      'caso-uso',
      'CU-01 · Consultar mis cuentas',
    );
    const b = kvBlock(lines, linea);
    expect(b.get('actor')).toMatchObject({
      value: 'Cliente',
      linea: 406,
      list: [],
    });
    expect(b.get('requisitos')).toMatchObject({ value: 'R-01', linea: 407 });
    expect(b.get('pantallas')).toMatchObject({
      value: 'P-01, P-02',
      linea: 408,
    });
    expect(b.get('pasos')).toMatchObject({ value: '', linea: 409 });
  });

  it('listas sangradas: los pasos cuelgan de «pasos» con su línea real', () => {
    const { lines, linea } = bloque(
      'caso-uso',
      'CU-01 · Consultar mis cuentas',
    );
    const pasos = kvBlock(lines, linea).get('pasos')!;
    expect(pasos.list).toEqual([
      '1. El cliente entra en "Cuentas" -> P-01',
      '2. Ve sus cuentas con IBAN, saldo y disponible (CC-03) [Cuenta.Leer]',
      '3. Pulsa una cuenta -> P-02',
      '4. Ve las pestañas Movimientos, Retenciones, Transferencias y Tarjetas',
    ]);
    expect(pasos.listLineas).toEqual([410, 411, 412, 413]);
  });

  it('listas sangradas con «clave: valor» dentro (indent > 2) siguen siendo lista (entidad Cuenta)', () => {
    const { lines, linea } = bloque('entidad', 'Cuenta');
    const b = kvBlock(lines, linea);
    const restricciones = b.get('restricciones')!;
    expect(restricciones.list).toEqual([
      'RES-01 · El disponible nunca es negativo: lo garantizan VAL-04 y VAL-09',
      'requisitos: R-07',
      'RES-04 · El IBAN de una cuenta no se repite: no hay dos cuentas con el mismo IBAN',
    ]);
    expect(restricciones.listLineas).toEqual([112, 113, 114]);
    const calculados = b.get('calculados')!;
    expect(calculados.list).toHaveLength(21);
    expect(calculados.listLineas[0]).toBe(116);
    expect(calculados.list[0]).toBe('CC-01 · iban');
    expect(calculados.list[1]).toBe('cuando: al abrir la cuenta');
    expect(b.get('relaciones')!.list).toEqual([
      'pertenece a 1 Cliente',
      'tiene 0..N Movimiento',
      'tiene 0..N Retencion',
      'tiene 0..N Tarjeta',
      'origina 0..N Transferencia',
    ]);
    expect(b.get('relaciones')!.listLineas).toEqual([106, 107, 108, 109, 110]);
  });

  it('los campos de la entidad son items con su valor (líneas 99-104)', () => {
    const { lines, linea } = bloque('entidad', 'Cuenta');
    const b = kvBlock(lines, linea);
    expect(b.get('iban')).toMatchObject({
      value: 'texto(24), calculado',
      linea: 100,
    });
    expect(b.get('disponible')!.value).toBe(
      'decimal(2), calculado — no se guarda',
    );
    expect(b.get('descripcion')!.value).toBe(
      'Donde se guarda el dinero del cliente.',
    );
  });

  it('conserva el orden de los items y get devuelve el primero con esa clave', () => {
    const b = kvBlock(['T', '  a: 1', '  b: 2', '  a: 3'], 1);
    expect(b.items.map((i) => `${i.key}=${i.value}`)).toEqual([
      'a=1',
      'b=2',
      'a=3',
    ]);
    expect(b.get('a')!.value).toBe('1');
    expect(b.get('z')).toBeUndefined();
  });

  it('all devuelve todos los items con esa clave, en orden', () => {
    const b = kvBlock(['T', '  a: 1', '  b: 2', '  a: 3'], 1);
    expect(b.all('a').map((i) => i.value)).toEqual(['1', '3']);
    expect(b.all('z')).toEqual([]);
  });

  it('las líneas vacías se saltan pero cada item y elemento conservan su línea real', () => {
    const b = kvBlock(
      ['', '', 'T · Título', '', '  a: 1', '', '    x', '', '  b: 2'],
      10,
    );
    // la primera línea no vacía es el título (línea 12)
    expect(b.title).toBe('T · Título');
    expect(b.linea).toBe(12);
    expect(b.get('a')).toMatchObject({
      linea: 14,
      list: ['x'],
      listLineas: [16],
    });
    expect(b.get('b')).toMatchObject({ linea: 18, list: [] });
  });

  it('las líneas con solo espacios cuentan como vacías', () => {
    const b = kvBlock(['T', '   ', '  a: 1'], 5);
    expect(b.get('a')!.linea).toBe(7);
  });

  it('acepta sangría 0, 1 y 2 para abrir un item; con 3 o más es lista', () => {
    const b = kvBlock(['T', 'a: 1', ' b: 2', '  c: 3', '   d: 4'], 1);
    expect(b.items.map((i) => i.key)).toEqual(['a', 'b', 'c']);
    expect(b.get('c')!.list).toEqual(['d: 4']);
  });

  it('lo que cuelga antes de que haya un item se ignora', () => {
    const b = kvBlock(['T', '    huérfana', '  a: 1'], 1);
    expect(b.items).toHaveLength(1);
    expect(b.get('a')!.list).toEqual([]);
  });

  it('una línea sin «clave: valor» y poco sangrada cuelga del item anterior', () => {
    const b = kvBlock(['T', '  a: 1', '  sin dos puntos'], 1);
    expect(b.get('a')!.list).toEqual(['sin dos puntos']);
  });

  it('el valor conserva los dos puntos posteriores al primero (línea 329)', () => {
    const b = kvBlock(
      ['T', '  ejemplo: rechazada: "Solo tienes 900,00 € disponibles"'],
      1,
    );
    expect(b.get('ejemplo')).toMatchObject({
      value: 'rechazada: "Solo tienes 900,00 € disponibles"',
    });
  });

  it('un título con varios " · " deja el resto como nombre', () => {
    const b = kvBlock(['RN-01 · a · b'], 1);
    expect(b.id).toBe('RN-01');
    expect(b.name).toBe('a · b');
  });

  it('un bloque vacío lanza ErrorConversion con la línea inicial', () => {
    expect.assertions(3);
    try {
      kvBlock([], 40);
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorConversion);
      expect((e as ErrorConversion).linea).toBe(40);
      expect((e as ErrorConversion).mensaje).toEqual(expect.any(String));
    }
  });

  it('un bloque con solo líneas vacías también lanza ErrorConversion', () => {
    expect(() => kvBlock(['', '  ', ''], 7)).toThrow(ErrorConversion);
  });
});

describe('tree', () => {
  it('la sangría decide quién es hijo de quién (entidad Cuenta del fixture)', () => {
    const { lines, linea } = bloque('entidad', 'Cuenta');
    const raiz = tree(lines.slice(1), linea + 1);
    const restricciones = raiz.find((n) => n.text === 'restricciones:')!;
    expect(restricciones.kids).toHaveLength(2);
    expect(restricciones.kids[0].text).toMatch(/^RES-01 · /);
    expect(restricciones.kids[0].kids.map((k) => k.text)).toEqual([
      'requisitos: R-07',
    ]);
    expect(restricciones.kids[1].text).toMatch(/^RES-04 · /);
    expect(restricciones.kids[1].kids).toEqual([]);
    const calculados = raiz.find((n) => n.text === 'calculados:')!;
    expect(calculados.kids.map((k) => k.text)).toEqual([
      'CC-01 · iban',
      'CC-02 · saldo',
      'CC-03 · disponible',
      'CC-04 · fechaApertura',
      'CC-10 · id',
    ]);
    expect(calculados.kids[0].kids).toHaveLength(4);
  });

  it('los nodos de primer nivel son las líneas menos sangradas', () => {
    const { lines, linea } = bloque('entidad', 'Cuenta');
    const raiz = tree(lines.slice(1), linea + 1);
    expect(raiz.map((n) => n.text.split(':')[0])).toEqual([
      'descripcion',
      'id',
      'iban',
      'saldo',
      'disponible',
      'estado',
      'fechaApertura',
      'relaciones',
      'restricciones',
      'calculados',
    ]);
    expect(raiz.every((n) => n.ind === 2)).toBe(true);
  });

  it('cada nodo conserva la línea real de spec.md y su sangría (CC-01, líneas 116-120)', () => {
    const { lines, linea } = bloque('entidad', 'Cuenta');
    const raiz = tree(lines.slice(1), linea + 1);
    const cc01 = raiz.find((n) => n.text === 'calculados:')!.kids[0];
    expect(cc01).toMatchObject({ text: 'CC-01 · iban', linea: 116, ind: 4 });
    expect(cc01.kids.map((k) => [k.linea, k.ind])).toEqual([
      [117, 6],
      [118, 6],
      [119, 6],
      [120, 6],
    ]);
    expect(cc01.kids[2].text).toBe('ejemplo: ES91 1234 0000 1100 0012 3456');
  });

  it('las líneas vacías se saltan pero las demás conservan su línea', () => {
    const raiz = tree(['a', '', '  b', '   ', '', '  c', 'd'], 20);
    expect(raiz.map((n) => [n.text, n.linea])).toEqual([
      ['a', 20],
      ['d', 26],
    ]);
    expect(raiz[0].kids.map((n) => [n.text, n.linea])).toEqual([
      ['b', 22],
      ['c', 25],
    ]);
  });

  it('recorta el texto y vuelve a un nivel anterior al desangrar', () => {
    const raiz = tree(['a  ', '    b', '      c', '  d', 'e'], 1);
    expect(raiz.map((n) => n.text)).toEqual(['a', 'e']);
    expect(raiz[0].kids.map((n) => n.text)).toEqual(['b', 'd']);
    expect(raiz[0].kids[0].kids.map((n) => n.text)).toEqual(['c']);
  });

  it('sin líneas con texto → []', () => {
    expect(tree([], 1)).toEqual([]);
    expect(tree(['', '  '], 1)).toEqual([]);
  });
});

describe('kv', () => {
  it('separa clave y valor, recortados', () => {
    expect(kv('campo: saldo')).toEqual({ k: 'campo', v: 'saldo' });
    expect(kv('cuando:   al abrir la cuenta  ')).toEqual({
      k: 'cuando',
      v: 'al abrir la cuenta',
    });
  });

  it('corta en el primer «:»; el resto va al valor (línea 329)', () => {
    expect(
      kv(
        'ejemplo: disponible 900 €, transferencia de 1.000 € → rechazada: "Solo tienes 900,00 € disponibles"',
      ),
    ).toEqual({
      k: 'ejemplo',
      v: 'disponible 900 €, transferencia de 1.000 € → rechazada: "Solo tienes 900,00 € disponibles"',
    });
  });

  it('valor vacío (línea 85: «relaciones:»)', () => {
    expect(kv('relaciones:')).toEqual({ k: 'relaciones', v: '' });
  });

  it('una clave puede llevar espacios', () => {
    expect(kv('clave larga: v')).toEqual({ k: 'clave larga', v: 'v' });
  });

  it('texto sin forma clave: valor → null', () => {
    expect(kv('RN-01 · Crea la cuenta al momento')).toBeNull();
    expect(kv('tiene 0..N Cuenta')).toBeNull();
    expect(kv(': sin clave')).toBeNull();
    expect(kv('')).toBeNull();
  });
});

describe('unquote', () => {
  it('quita las comillas que rodean al valor (línea 169)', () => {
    expect(unquote('"La cuenta ya está cerrada"')).toBe(
      'La cuenta ya está cerrada',
    );
  });

  it('deja igual lo que no está entre comillas (línea 263: SALDO_INSUFICIENTE)', () => {
    expect(unquote('SALDO_INSUFICIENTE')).toBe('SALDO_INSUFICIENTE');
    expect(unquote('"solo abre')).toBe('"solo abre');
    expect(unquote('solo cierra"')).toBe('solo cierra"');
  });

  it('conserva las llaves y el contenido (línea 328)', () => {
    expect(unquote('"Solo tienes {disponible} disponibles"')).toBe(
      'Solo tienes {disponible} disponibles',
    );
  });

  it('undefined y vacío → cadena vacía', () => {
    expect(unquote(undefined)).toBe('');
    expect(unquote('')).toBe('');
  });

  it('solo quita un par exterior', () => {
    expect(unquote('""hola""')).toBe('"hola"');
  });
});

describe('ATRIBUTOS_REGLA', () => {
  it('es lo que admite cada tipo de regla en el schema', () => {
    expect(ATRIBUTOS_REGLA).toEqual({
      RES: ['campo', 'mensaje'],
      CC: ['cuando', 'calculo'],
      VAL: ['campo', 'mensaje'],
      RN: [],
      RUI: [],
    });
  });
});

describe('ruleNode', () => {
  /** Reglas de la sección `valida:` de «Cuenta · Cerrar» (líneas 168-176). */
  function reglasCerrar(): NodoArbol[] {
    const { lines, linea } = bloque('accion', 'Cuenta · Cerrar');
    return nodo(tree(lines.slice(1), linea + 1), 'valida:').kids;
  }

  it('VAL con campo, mensaje y ejemplos acumulados en orden (VAL-02, líneas 170-174)', () => {
    const val02 = ruleNode(reglasCerrar()[1]);
    expect(val02).toMatchObject({
      id: 'VAL-02',
      tipo: 'VAL',
      texto: 'El saldo es 0 €',
      nombre: 'El saldo es 0 €',
      campo: 'saldo',
      mensaje: 'Solo se puede cerrar una cuenta con saldo 0 €',
      ejemplos: [
        'saldo 0 €, sin retenciones → se cierra',
        'saldo 15 € → no se cierra',
      ],
      requisitos: [],
    });
  });

  it('el mensaje sale sin comillas y sin comillas queda igual (VAL-01 y VAL-04)', () => {
    expect(ruleNode(reglasCerrar()[0]).mensaje).toBe(
      'La cuenta ya está cerrada',
    );
    const { lines, linea } = bloque('accion', 'Retencion · Crear');
    const val04 = ruleNode(nodo(tree(lines.slice(1), linea + 1), 'VAL-04'));
    expect(val04).toMatchObject({
      id: 'VAL-04',
      campo: 'importe',
      mensaje: 'SALDO_INSUFICIENTE',
    });
  });

  it('una regla sin atributos tiene ejemplos y requisitos vacíos (VAL-01)', () => {
    const val01 = ruleNode(reglasCerrar()[0]);
    expect(val01.ejemplos).toEqual([]);
    expect(val01.requisitos).toEqual([]);
    expect(val01.campo).toBeUndefined();
    expect(val01.cuando).toBeUndefined();
    expect(val01.calculo).toBeUndefined();
  });

  it('CC con cuando, calculo, ejemplo y requisitos como lista (CC-03, líneas 126-130)', () => {
    const { lines, linea } = bloque('entidad', 'Cuenta');
    const cc03 = ruleNode(nodo(tree(lines.slice(1), linea + 1), 'CC-03'));
    expect(cc03).toMatchObject({
      id: 'CC-03',
      tipo: 'CC',
      texto: 'disponible',
      nombre: 'disponible',
      cuando: 'cada vez que se muestra o se comprueba',
      calculo: 'saldo − suma de las retenciones pendientes',
      ejemplos: ['saldo 1.200 €, retenciones 300 € → disponible 900 €'],
      requisitos: ['R-01', 'R-05'],
    });
  });

  it('RES con requisitos (RES-01, líneas 112-113)', () => {
    const { lines, linea } = bloque('entidad', 'Cuenta');
    const res01 = ruleNode(nodo(tree(lines.slice(1), linea + 1), 'RES-01'));
    expect(res01).toMatchObject({
      id: 'RES-01',
      tipo: 'RES',
      texto: 'El disponible nunca es negativo: lo garantizan VAL-04 y VAL-09',
      requisitos: ['R-07'],
    });
  });

  it('RN con ejemplo (RN-02, líneas 146-147)', () => {
    const { lines, linea } = bloque('accion', 'Cuenta · Crear');
    const rn02 = ruleNode(nodo(tree(lines.slice(1), linea + 1), 'RN-02'));
    expect(rn02).toMatchObject({
      id: 'RN-02',
      tipo: 'RN',
      texto: 'Crea el movimiento «Regalo de bienvenida» de +1.000 €',
      ejemplos: [
        'Ana abre su 2ª cuenta → aparece en el listado con 1.000,00 €',
      ],
    });
  });

  it('RUI (la de una pantalla): sin hijos, con el texto tras el primer " · " (línea 894)', () => {
    const r = ruleNode(
      regla(
        'RUI-01 · Si el cliente no tiene cuentas, en lugar de la lista se ve «Aún no tienes cuentas» y el botón Abrir cuenta',
      ),
      { pantalla: 'P-01' },
    );
    expect(r).toMatchObject({
      id: 'RUI-01',
      tipo: 'RUI',
      pantalla: 'P-01',
      ejemplos: [],
      requisitos: [],
    });
    expect(r.texto).toMatch(/^Si el cliente no tiene cuentas/);
  });

  it('el texto conserva los " · " posteriores al primero', () => {
    expect(ruleNode(regla('RN-09 · a · b')).texto).toBe('a · b');
  });

  it('«cálculo» se guarda como calculo', () => {
    expect(ruleNode(regla('CC-09 · x', 'cálculo: a + b')).calculo).toBe(
      'a + b',
    );
    expect(ruleNode(regla('CC-09 · x', 'calculo: a + b')).calculo).toBe(
      'a + b',
    );
  });

  it('extra se mezcla en la regla', () => {
    const r = ruleNode(regla('VAL-02 · El saldo es 0 €'), {
      entidad: 'Cuenta',
      accion: 'Cerrar',
    });
    expect(r).toMatchObject({
      entidad: 'Cuenta',
      accion: 'Cerrar',
      id: 'VAL-02',
    });
  });

  it('un atributo pisa al extra con el mismo nombre', () => {
    const r = ruleNode(regla('VAL-02 · x', 'campo: saldo'), { campo: 'otro' });
    expect(r.campo).toBe('saldo');
    expect(ruleNode(regla('VAL-02 · x'), { campo: 'otro' }).campo).toBe('otro');
  });

  it('las líneas hijas sin «clave: valor» se ignoran', () => {
    const r = ruleNode(regla('VAL-02 · x', 'texto suelto', 'campo: saldo'));
    expect(r.campo).toBe('saldo');
    expect(r.ejemplos).toEqual([]);
  });

  it('cada «ejemplo» se acumula; «requisitos» se parte en lista', () => {
    const r = ruleNode(
      regla(
        'RN-01 · x',
        'ejemplo: uno',
        'ejemplo: dos',
        'requisitos: R-01, R-02',
      ),
    );
    expect(r.ejemplos).toEqual(['uno', 'dos']);
    expect(r.requisitos).toEqual(['R-01', 'R-02']);
  });

  describe('atributos desconocidos', () => {
    it('un atributo que el tipo no admite lanza ErrorConversion con la línea del atributo', () => {
      // «Cuenta · Cerrar» con un atributo «cuando» (no admitido en VAL) metido
      // tras el mensaje de VAL-01 (que está en la línea 169): queda en la 170.
      const { lines, linea } = bloque('accion', 'Cuenta · Cerrar');
      const conError = [
        ...lines.slice(0, 7),
        '      cuando: nunca',
        ...lines.slice(7),
      ];
      expect(conError[7]).toBe('      cuando: nunca');
      expect(linea + 7).toBe(170);
      const val01 = nodo(tree(conError.slice(1), linea + 1), 'VAL-01');

      expect.assertions(6);
      try {
        ruleNode(val01);
      } catch (e) {
        expect(e).toBeInstanceOf(ErrorConversion);
        const err = e as ErrorConversion;
        expect(err.linea).toBe(170);
        expect(err.mensaje).toContain('cuando');
        expect(err.mensaje).toContain('VAL-01');
      }
    });

    it('la línea es la del atributo erróneo, no la de la regla ni la del primer atributo', () => {
      const nodoRegla = regla(
        'VAL-02 · x',
        'campo: saldo',
        'mensaje: "m"',
        'nota: hola',
      );
      nodoRegla.linea = 107;
      nodoRegla.kids.forEach((k, i) => (k.linea = 108 + i));
      expect.assertions(1);
      try {
        ruleNode(nodoRegla);
      } catch (e) {
        expect((e as ErrorConversion).linea).toBe(110);
      }
    });

    it('es un Error normal con name y mensaje legibles', () => {
      const e = (() => {
        try {
          ruleNode(regla('RN-01 · x', 'campo: y'));
        } catch (err) {
          return err as ErrorConversion;
        }
        throw new Error('no ha lanzado');
      })();
      expect(e).toBeInstanceOf(Error);
      expect(e.name).toBe('ErrorConversion');
      expect(e.linea).toBe(2);
      expect(e.message).toContain('línea 2');
      expect(e.message).toContain(e.mensaje);
    });

    it('un atributo inventado se rechaza en cualquier tipo', () => {
      for (const tipo of ['RES', 'CC', 'VAL', 'RN', 'RUI']) {
        expect(() => ruleNode(regla(`${tipo}-01 · x`, 'inventado: 1'))).toThrow(
          ErrorConversion,
        );
      }
    });

    const casos: [string, string, boolean][] = [
      // [tipo, atributo, admitido]
      ['RES', 'campo', true],
      ['RES', 'mensaje', true],
      ['RES', 'cuando', false],
      ['RES', 'calculo', false],
      ['CC', 'cuando', true],
      ['CC', 'calculo', true],
      ['CC', 'cálculo', true],
      ['CC', 'campo', false],
      ['CC', 'mensaje', false],
      ['VAL', 'campo', true],
      ['VAL', 'mensaje', true],
      ['VAL', 'cuando', false],
      ['VAL', 'calculo', false],
      ['VAL', 'cálculo', false],
      ['RN', 'campo', false],
      ['RN', 'mensaje', false],
      ['RN', 'cuando', false],
      ['RN', 'calculo', false],
      ['RUI', 'campo', false],
      ['RUI', 'mensaje', false],
      ['RUI', 'cuando', false],
      ['RUI', 'calculo', false],
      ['RES', 'ejemplo', true],
      ['CC', 'ejemplo', true],
      ['VAL', 'ejemplo', true],
      ['RN', 'ejemplo', true],
      ['RUI', 'ejemplo', true],
      ['RES', 'requisitos', true],
      ['CC', 'requisitos', true],
      ['VAL', 'requisitos', true],
      ['RN', 'requisitos', true],
      ['RUI', 'requisitos', true],
    ];
    it.each(casos)(
      '%s-01 con «%s»: admitido = %s',
      (tipo, atributo, admitido) => {
        const nodoRegla = regla(`${tipo}-01 · x`, `${atributo}: valor`);
        if (admitido) {
          expect(() => ruleNode(nodoRegla)).not.toThrow();
        } else {
          expect(() => ruleNode(nodoRegla)).toThrow(ErrorConversion);
        }
      },
    );
  });
});

describe('letraPrincipal', () => {
  it('el paso con alternativas pasa a «a» (CU-02: alternativa 2b, líneas 459-464)', () => {
    const { lines, linea } = bloque('caso-uso', 'CU-02 · Abrir una cuenta');
    const b = kvBlock(lines, linea);
    const pasos = b.get('pasos')!.list.map(parseStep);
    const alts = b.get('alternativas')!.list.map(parseStep);
    expect(alts.map((a) => a.n)).toEqual(['2b']);
    expect(letraPrincipal(pasos, alts).map((p) => p.n)).toEqual([
      '1',
      '2a',
      '3',
    ]);
  });

  it('cambia el array en el sitio y lo devuelve', () => {
    const pasos = [{ n: '1' }, { n: '2' }];
    const resultado = letraPrincipal(pasos, [{ n: '2b' }]);
    expect(resultado).toBe(pasos);
    expect(pasos.map((p) => p.n)).toEqual(['1', '2a']);
  });

  it('sin alternativas no cambia nada', () => {
    expect(
      letraPrincipal([{ n: '1' }, { n: '2' }], []).map((p) => p.n),
    ).toEqual(['1', '2']);
  });

  it('varias alternativas del mismo paso solo añaden una «a»', () => {
    const pasos = [{ n: '3' }];
    letraPrincipal(pasos, [{ n: '3b' }, { n: '3c' }]);
    expect(pasos[0].n).toBe('3a');
  });

  it('un paso que ya lleva letra no se toca', () => {
    const pasos = [{ n: '2b' }, { n: '10' }];
    letraPrincipal(pasos, [{ n: '2c' }, { n: '10b' }]);
    expect(pasos.map((p) => p.n)).toEqual(['2b', '10a']);
  });
});

describe('parseStep', () => {
  it('«-> P-nn» al final: es la pantalla y se quita del texto (línea 410)', () => {
    expect(parseStep('1. El cliente entra en "Cuentas" -> P-01')).toEqual({
      n: '1',
      text: 'El cliente entra en "Cuentas"',
      screen: 'P-01',
      rules: [],
      accion: null,
    });
  });

  it('sin pantalla: screen null (línea 413)', () => {
    expect(
      parseStep(
        '4. Ve las pestañas Movimientos, Retenciones, Transferencias y Tarjetas',
      ),
    ).toEqual({
      n: '4',
      text: 'Ve las pestañas Movimientos, Retenciones, Transferencias y Tarjetas',
      screen: null,
      rules: [],
      accion: null,
    });
  });

  it('«[Entidad.Operación]» es la acción y se quita del texto (línea 411)', () => {
    const p = parseStep(
      '2. Ve sus cuentas con IBAN, saldo y disponible (CC-03) [Cuenta.Leer]',
    );
    expect(p.accion).toEqual({ entidad: 'Cuenta', nombre: 'Leer' });
    expect(p.text).toBe('Ve sus cuentas con IBAN, saldo y disponible (CC-03)');
    expect(p.screen).toBeNull();
    // «(CC-03)» entre paréntesis no es una referencia entre corchetes
    expect(p.rules).toEqual([]);
  });

  it('acción y pantalla en el mismo paso', () => {
    const p = parseStep('3. Pulsa Enviar [Transferencia.Crear] -> P-05');
    expect(p).toEqual({
      n: '3',
      text: 'Pulsa Enviar',
      screen: 'P-05',
      rules: [],
      accion: { entidad: 'Transferencia', nombre: 'Crear' },
    });
  });

  it('acción en medio del texto: se quita con su espacio anterior (línea 461)', () => {
    const p = parseStep(
      '2. Lee que la cuenta empieza con 1.000 € y pulsa Confirmar [Cuenta.Crear]',
    );
    expect(p.text).toBe(
      'Lee que la cuenta empieza con 1.000 € y pulsa Confirmar',
    );
    expect(parseStep('1. Pulsa [Cuenta.Crear] y espera').text).toBe(
      'Pulsa y espera',
    );
  });

  it('«[VAL-nn]» pasa a rules y se quita del texto', () => {
    const p = parseStep('3. Pulsa Enviar [VAL-09] -> P-04');
    expect(p).toEqual({
      n: '3',
      text: 'Pulsa Enviar',
      screen: 'P-04',
      rules: ['VAL-09'],
      accion: null,
    });
  });

  it('varias referencias entre corchetes y la acción, juntas', () => {
    const p = parseStep(
      '2. Pulsa Enviar [VAL-06] [RN-06] [Transferencia.Crear] -> P-05',
    );
    expect(p.rules).toEqual(['VAL-06', 'RN-06']);
    expect(p.accion).toEqual({ entidad: 'Transferencia', nombre: 'Crear' });
    expect(p.text).toBe('Pulsa Enviar');
    expect(p.screen).toBe('P-05');
  });

  it('las referencias de cualquier tipo de REF_TYPES van a rules', () => {
    const p = parseStep('1. Algo [R-01] [RUI-02] [CC-03] [ESC-04] [Q-05]');
    expect(p.rules).toEqual(['R-01', 'RUI-02', 'CC-03', 'ESC-04', 'Q-05']);
    expect(p.text).toBe('Algo');
  });

  it('lo que no es una referencia conocida se queda en el texto', () => {
    expect(parseStep('1. Algo [XX-01]').text).toBe('Algo [XX-01]');
    expect(parseStep('1. Algo [VAL-1]').rules).toEqual([]);
    expect(parseStep('1. Algo [cuenta.Leer]')).toMatchObject({
      text: 'Algo [cuenta.Leer]',
      accion: null,
    });
  });

  it('la operación puede llevar espacios y tildes', () => {
    expect(parseStep('1. Cierra [Cuenta.Cerrar cuenta]').accion).toEqual({
      entidad: 'Cuenta',
      nombre: 'Cerrar cuenta',
    });
    expect(parseStep('1. Algo [Cuenta.Ábrir]').accion).toEqual({
      entidad: 'Cuenta',
      nombre: 'Ábrir',
    });
  });

  it('número de paso con letra: «2b.» (línea 464)', () => {
    expect(parseStep('2b. Pulsa Cancelar -> P-01')).toEqual({
      n: '2b',
      text: 'Pulsa Cancelar',
      screen: 'P-01',
      rules: [],
      accion: null,
    });
  });

  it('«-> P-nn» en medio del texto cuenta como pantalla pero se queda en el texto', () => {
    const p = parseStep('2. Pulsa -> P-02 y espera');
    expect(p.screen).toBe('P-02');
    expect(p.text).toBe('Pulsa -> P-02 y espera');
  });

  it('«-> P-n» con un solo dígito no es una pantalla', () => {
    const p = parseStep('1. Va a -> P-1');
    expect(p.screen).toBeNull();
    expect(p.text).toBe('Va a -> P-1');
  });

  it('una línea sin «n. » delante: n vacío y todo el texto', () => {
    expect(parseStep('Texto libre -> P-03')).toEqual({
      n: '',
      text: 'Texto libre',
      screen: 'P-03',
      rules: [],
      accion: null,
    });
  });

  it('todos los pasos de los casos de uso del fixture se leen con su número y sin «->» al final', () => {
    for (const [tipo, titulo] of [
      ['caso-uso', 'CU-01 · Consultar mis cuentas'],
      ['caso-uso', 'CU-02 · Abrir una cuenta'],
    ] as const) {
      const { lines, linea } = bloque(tipo, titulo);
      const b = kvBlock(lines, linea);
      for (const l of [
        ...b.get('pasos')!.list,
        ...(b.get('alternativas')?.list ?? []),
      ]) {
        const p = parseStep(l);
        expect(p.n).toMatch(/^\d+[a-z]?$/);
        expect(p.text).not.toMatch(/->\s*P-\d{2}\s*$/);
      }
    }
  });
});

describe('claveSeccion', () => {
  it('minúsculas y guiones en lugar de espacios', () => {
    expect(claveSeccion('Casos de uso')).toBe('casos-de-uso');
    expect(claveSeccion('Preguntas abiertas')).toBe('preguntas-abiertas');
  });

  it('quita las tildes', () => {
    expect(claveSeccion('Descripción')).toBe('descripcion');
    expect(claveSeccion('Diseño')).toBe('diseno');
    expect(claveSeccion('Más información útil')).toBe('mas-informacion-util');
  });

  it('varios espacios seguidos son un solo guion', () => {
    expect(claveSeccion('Casos   de  uso')).toBe('casos-de-uso');
  });

  it('las secciones «## » del fixture dan sus claves', () => {
    const cabeceras = LINEAS_SPEC.filter((l) => l.startsWith('## ')).map((l) =>
      claveSeccion(l.slice(3)),
    );
    expect(cabeceras).toEqual(
      expect.arrayContaining([
        'resumen',
        'problema',
        'actores',
        'requisitos',
        'entidades',
        'estados',
        'casos-de-uso',
      ]),
    );
  });
});

describe('leerEntidadOperacion y PATRON_ENTIDAD_OPERACION', () => {
  it('lee Entidad.Operación entero, con espacios en la operación y recortado', () => {
    expect(leerEntidadOperacion(' Cuenta.Crear ')).toEqual({
      entidad: 'Cuenta',
      nombre: 'Crear',
    });
    expect(leerEntidadOperacion('Cuenta.Dar de baja')).toEqual({
      entidad: 'Cuenta',
      nombre: 'Dar de baja',
    });
    expect(leerEntidadOperacion('Retención.Leer')).toBeNull();
    expect(leerEntidadOperacion('Ñu.Óptimo')).toEqual({
      entidad: 'Ñu',
      nombre: 'Óptimo',
    });
  });

  it('null si no es todo Entidad.Operación', () => {
    for (const t of [
      '',
      'Cuenta',
      'cuenta.Crear',
      'Cuenta.crear',
      '[Cuenta.Crear]',
      'Cuenta.Crear -> P-01',
    ])
      expect(leerEntidadOperacion(t), t).toBeNull();
  });

  it('el patrón tiene dos grupos: entidad y operación', () => {
    const m = 'x [A.B c] y'.match(
      new RegExp(`\\[${PATRON_ENTIDAD_OPERACION}\\]`),
    );
    expect([m?.[1], m?.[2]]).toEqual(['A', 'B c']);
  });
});
