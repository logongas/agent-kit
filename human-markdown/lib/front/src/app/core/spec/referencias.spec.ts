import {
  cuantos,
  fnv,
  huella,
  NOMBRES_TIPO,
  normalizar,
  partirTexto,
  plural,
  REF_RE,
  textoPlano,
  tipoRef,
} from './referencias';

describe('tipoRef', () => {
  it('es lo que hay antes del guion', () => {
    expect(tipoRef('VAL-04')).toBe('VAL');
    expect(tipoRef('R-01')).toBe('R');
  });

  it('todos los tipos de referencia tienen nombre', () => {
    for (const t of ['R', 'VAL', 'RN', 'RES', 'CC', 'RUI', 'CU', 'ESC', 'P', 'S', 'Q']) expect(NOMBRES_TIPO[t]).toBeTruthy();
  });
});

describe('partirTexto', () => {
  it('un texto sin marcas es un solo trozo', () => {
    expect(partirTexto('hola mundo')).toEqual([{ tipo: 'texto', texto: 'hola mundo' }]);
  });

  it('null, undefined y vacío dan []', () => {
    expect(partirTexto(null)).toEqual([]);
    expect(partirTexto(undefined)).toEqual([]);
    expect(partirTexto('')).toEqual([]);
  });

  it('separa las referencias del texto', () => {
    expect(partirTexto('Ver VAL-04 y R-01.')).toEqual([
      { tipo: 'texto', texto: 'Ver ' },
      { tipo: 'ref', id: 'VAL-04' },
      { tipo: 'texto', texto: ' y ' },
      { tipo: 'ref', id: 'R-01' },
      { tipo: 'texto', texto: '.' },
    ]);
  });

  it('reconoce los once tipos de referencia', () => {
    const ids = ['R-01', 'VAL-02', 'RN-03', 'RES-04', 'CC-05', 'RUI-06', 'CU-07', 'ESC-08', 'P-09', 'S-10', 'Q-11'];
    const refs = partirTexto(ids.join(' ')).filter((s) => s.tipo === 'ref');
    expect(refs.map((s) => (s as { id: string }).id)).toEqual(ids);
  });

  it('quita los paréntesis de una referencia sola «(CU-02)»', () => {
    expect(partirTexto('Lo hace (CU-02) bien')).toEqual([
      { tipo: 'texto', texto: 'Lo hace ' },
      { tipo: 'ref', id: 'CU-02' },
      { tipo: 'texto', texto: ' bien' },
    ]);
  });

  it('negrita y cursiva', () => {
    expect(partirTexto('a **fuerte** b *suave* c')).toEqual([
      { tipo: 'texto', texto: 'a ' },
      { tipo: 'texto', texto: 'fuerte', negrita: true },
      { tipo: 'texto', texto: ' b ' },
      { tipo: 'texto', texto: 'suave', cursiva: true },
      { tipo: 'texto', texto: ' c' },
    ]);
  });

  it('una referencia a medias o con otro número de dígitos no es referencia', () => {
    expect(partirTexto('R-1 y XR-01 y R-001')).toEqual([{ tipo: 'texto', texto: 'R-1 y XR-01 y R-001' }]);
  });

  it('no confunde RUI con R ni ESC con S', () => {
    expect(partirTexto('RUI-01')).toEqual([{ tipo: 'ref', id: 'RUI-01' }]);
    expect(partirTexto('ESC-01')).toEqual([{ tipo: 'ref', id: 'ESC-01' }]);
  });

  it('REF_RE sirve con matchAll (es global)', () => {
    expect([...'R-01 y P-02'.matchAll(REF_RE)].map((m) => m[0])).toEqual(['R-01', 'P-02']);
  });
});

describe('textoPlano', () => {
  it('quita las marcas de formato y los paréntesis de las referencias', () => {
    expect(textoPlano('**Ojo** con *esto* (VAL-01)')).toBe('Ojo con esto VAL-01');
  });

  it('null da cadena vacía', () => {
    expect(textoPlano(null)).toBe('');
  });
});

describe('huella y fnv', () => {
  it('fnv da 8 dígitos hexadecimales y es estable', () => {
    expect(fnv('')).toBe('811c9dc5');
    expect(fnv('a')).toBe('e40c292c');
    expect(fnv('hola')).toMatch(/^[0-9a-f]{8}$/);
  });

  it('es determinista', () => {
    expect(huella('hola')).toBe(huella('hola'));
  });

  it('textos distintos dan huellas distintas', () => {
    expect(huella('hola')).not.toBe(huella('adiós'));
  });

  it('en una lista ignora los espacios de los extremos de cada elemento y los vacíos', () => {
    expect(huella(['a ', '', ' b'])).toBe(huella(['a', 'b']));
    expect(huella(['a ', '  ', ' b'])).toBe(huella('a\nb'));
  });

  it('un texto suelto es una sola línea: solo se recortan sus extremos', () => {
    expect(huella('  a\nb  ')).toBe(huella('a\nb'));
  });

  it('una lista equivale al texto unido por saltos de línea', () => {
    expect(huella(['uno', 'dos'])).toBe(huella('uno\ndos'));
  });

  it('el orden de las líneas importa', () => {
    expect(huella(['a', 'b'])).not.toBe(huella(['b', 'a']));
  });

  it('la lista vacía y el texto en blanco dan la misma huella', () => {
    expect(huella([])).toBe(huella('   '));
  });
});

describe('cuantos', () => {
  it('singular con 1', () => {
    expect(cuantos(1, 'regla')).toBe('1 regla');
  });

  it('plural por defecto añade una s', () => {
    expect(cuantos(0, 'regla')).toBe('0 reglas');
    expect(cuantos(3, 'regla')).toBe('3 reglas');
  });

  it('plural explícito', () => {
    expect(cuantos(2, 'entidad', 'entidades')).toBe('2 entidades');
    expect(cuantos(1, 'entidad', 'entidades')).toBe('1 entidad');
  });
});

describe('plural', () => {
  it('termina en vocal: añade s', () => {
    expect(plural('Movimiento')).toBe('Movimientos');
    expect(plural('Cuenta')).toBe('Cuentas');
    expect(plural('Café')).toBe('Cafés');
  });

  it('termina en consonante: añade es', () => {
    expect(plural('Retencion')).toBe('Retenciones');
    expect(plural('Cliente')).toBe('Clientes');
    expect(plural('Tren')).toBe('Trenes');
  });
});

describe('normalizar', () => {
  it('pasa a minúsculas y quita las tildes', () => {
    expect(normalizar('  Pestaña ÁÉÍ  ')).toBe('pestana aei');
  });

  it('quita lo que no sea letra o número al principio', () => {
    expect(normalizar('¿Qué pasa?')).toBe('que pasa?');
    expect(normalizar('«Hola»')).toBe('hola»');
  });

  it('null, undefined y vacío dan cadena vacía', () => {
    expect(normalizar(null)).toBe('');
    expect(normalizar(undefined)).toBe('');
    expect(normalizar('')).toBe('');
  });
});
