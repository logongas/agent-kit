import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ErrorConversion } from './helpers.js';
import {
  REGISTRO_PARSERS,
  parseSpec,
  type ParserBloque,
} from './parse-spec.js';

const FIXTURE = join(
  import.meta.dirname,
  '../../../test/fixtures/banco-cuentas/spec.md',
);

/** Parser de prueba: devuelve lo que recibe. */
const eco: ParserBloque = (lineas, lineaInicial) => ({ lineas, lineaInicial });

const registro = (...tipos: string[]) =>
  new Map<string, ParserBloque>(tipos.map((t) => [t, eco]));

const errores = (md: string, parsers = registro()) =>
  parseSpec(md, parsers).errores.map((e) => [e.linea, e.mensaje]);

describe('parseSpec: documento', () => {
  it('lee el front-matter como texto', () => {
    const { modelo, errores } = parseSpec(
      '---\nproyecto: Banco\nversion: 0.4\nestado:   en revisión\nsin dos puntos\nvacio:\n---\n# T\n',
    );
    expect(modelo.meta).toEqual({
      proyecto: 'Banco',
      version: '0.4',
      estado: 'en revisión',
      vacio: '',
    });
    expect(errores).toEqual([]);
  });

  it('lee sources como la lista de sus resource, sin las comillas de la ruta', () => {
    const { modelo, errores } = parseSpec(
      [
        '---',
        'description: Columnas: formato y botón',
        'sources:',
        '  - resource: analisis.md',
        "  - resource: '/agents_wiki/front/TEMA.md'",
        '  - otra cosa',
        'proyecto: Banco',
        '---',
        '# T',
        '',
      ].join('\n'),
    );
    expect(modelo.meta).toEqual({
      description: 'Columnas: formato y botón',
      sources: [
        { resource: 'analisis.md' },
        { resource: '/agents_wiki/front/TEMA.md' },
      ],
      proyecto: 'Banco',
    });
    expect(errores).toEqual([]);
  });

  it('sources vacío es una lista vacía; las líneas sangradas fuera de sources se ignoran', () => {
    const { modelo } = parseSpec(
      '---\nsources:\nproyecto: B\n  - resource: x.md\n---\n# T\n',
    );
    expect(modelo.meta).toEqual({ sources: [], proyecto: 'B' });
  });

  it('sin front-matter deja meta vacío; solo vale si la primera línea es ---', () => {
    expect(parseSpec('# T\n').modelo.meta).toEqual({});
    const { modelo } = parseSpec('\n---\na: b\n---\n');
    expect(modelo.meta).toEqual({});
  });

  it('front-matter sin cerrar: error en la línea 1 y se trata como sin front-matter', () => {
    const { modelo, errores } = parseSpec(
      '---\na: b\n# Título\n\n## Resumen\nHola\n',
    );
    expect(errores).toHaveLength(1);
    expect(errores[0]).toBeInstanceOf(ErrorConversion);
    expect(errores[0].linea).toBe(1);
    expect(errores[0].mensaje).toMatch(/front-matter sin cerrar/i);
    expect(modelo.meta).toEqual({});
    expect(modelo.titulo).toBe('Título');
    expect(modelo.texto['resumen']).toEqual(['Hola']);
  });

  it('lee el título', () => {
    expect(parseSpec('# Banco · Cuentas  \n').modelo.titulo).toBe(
      'Banco · Cuentas',
    );
  });

  it('agrupa el texto por sección (clave normalizada) en párrafos', () => {
    const md = [
      '# T',
      '',
      '## Preguntas abiertas y Más',
      'uno dos',
      'tres',
      '',
      '',
      'cuatro',
      '## Resumen',
      '   ',
      'solo',
    ].join('\n');
    const { modelo } = parseSpec(md);
    expect(modelo.texto['preguntas-abiertas-y-mas']).toEqual([
      'uno dos tres',
      'cuatro',
    ]);
    expect(modelo.texto['resumen']).toEqual(['solo']);
  });

  it('las líneas anteriores a la primera sección van a la sección vacía', () => {
    const { modelo } = parseSpec('# T\nintro\n## A\nx\n');
    expect(modelo.texto['']).toEqual(['intro']);
    expect(modelo.texto['a']).toEqual(['x']);
  });

  it('una sección llamada como una propiedad de Object no rompe', () => {
    const { modelo } = parseSpec('## Constructor\nx\n## __proto__\ny\n');
    expect(modelo.texto['constructor']).toEqual(['x']);
    expect(
      Object.getOwnPropertyDescriptor(modelo.texto, '__proto__')?.value,
    ).toEqual(['y']);
    expect(({} as { push?: unknown }).push).toBeUndefined();
  });

  it('lee la tabla de requisitos sin meter sus líneas en el texto', () => {
    const md = [
      '## Requisitos',
      'Antes de la tabla',
      '| ID | Requisito | Prioridad |',
      '|----|-----------|-----------|',
      '| R-01 | Abrir cuentas | imprescindible |',
      '| R-12 | Cerrar cuentas | deseable |',
      '',
    ].join('\n');
    const { modelo } = parseSpec(md);
    expect(modelo.requisitos).toEqual([
      {
        id: 'R-01',
        texto: 'Abrir cuentas',
        prioridad: 'imprescindible',
        linea: 5,
      },
      {
        id: 'R-12',
        texto: 'Cerrar cuentas',
        prioridad: 'deseable',
        linea: 6,
      },
    ]);
    expect(modelo.texto['requisitos']).toEqual(['Antes de la tabla']);
  });

  it('una tabla fuera de la sección de requisitos es texto', () => {
    const { modelo } = parseSpec('## Otra\n| R-01 | x | y |\n');
    expect(modelo.requisitos).toEqual([]);
    expect(modelo.texto['otra']).toEqual(['| R-01 | x | y |']);
  });

  it('lee supuestos y preguntas abiertas sin meterlos en el texto', () => {
    const md = [
      '## Supuestos',
      '',
      '- S-01 · La moneda es el euro',
      '- S-02 · Otro · con punto',
      'Una nota',
      '',
      '## Preguntas abiertas',
      '- Q-01 · ¿Hay comisión?',
      '',
      '## Resumen',
      '- S-03 · fuera de sección',
    ].join('\n');
    const { modelo } = parseSpec(md);
    expect(modelo.supuestos).toEqual([
      { id: 'S-01', texto: 'La moneda es el euro', linea: 3 },
      { id: 'S-02', texto: 'Otro · con punto', linea: 4 },
    ]);
    expect(modelo.preguntas).toEqual([
      { id: 'Q-01', texto: '¿Hay comisión?', linea: 8 },
    ]);
    expect(modelo.texto['supuestos']).toEqual(['Una nota']);
    expect(modelo.texto['preguntas-abiertas']).toEqual([]);
    expect(modelo.texto['resumen']).toEqual(['- S-03 · fuera de sección']);
  });

  it('quita los \\r y no pierde las líneas', () => {
    const { modelo } = parseSpec(
      '---\r\na: b\r\n---\r\n# T\r\n## A\r\nx\r\ny\r\n',
    );
    expect(modelo.meta).toEqual({ a: 'b' });
    expect(modelo.titulo).toBe('T');
    expect(modelo.texto['a']).toEqual(['x y']);
  });

  it('el modelo vacío tiene todas las colecciones', () => {
    expect(parseSpec('# T').modelo).toEqual({
      meta: {},
      titulo: 'T',
      texto: {},
      actores: [],
      requisitos: [],
      entidades: [],
      acciones: [],
      estados: [],
      diagramas: { entidades: [], pantallas: [] },
      casos: [],
      escenarios: [],
      breadboard: [],
      pantallas: [],
      supuestos: [],
      preguntas: [],
    });
  });

  it('el registro por defecto trae los parsers de actor, entidad y accion', () => {
    for (const tipo of ['actor', 'entidad', 'accion'])
      expect(REGISTRO_PARSERS.has(tipo)).toBe(true);
  });
});

describe('parseSpec: bloques', () => {
  it('el parser recibe las líneas del bloque y la línea de la primera', () => {
    const md = [
      '# T',
      '',
      '## Actores',
      '',
      '```actor',
      'Cliente',
      '  icono: persona',
      '```',
      '',
    ].join('\n');
    const parser = vi.fn(eco);
    const { modelo, errores } = parseSpec(md, new Map([['actor', parser]]));
    expect(parser).toHaveBeenCalledOnce();
    expect(parser).toHaveBeenCalledWith(['Cliente', '  icono: persona'], 6);
    expect(modelo.actores).toEqual([
      { lineas: ['Cliente', '  icono: persona'], lineaInicial: 6 },
    ]);
    expect(errores).toEqual([]);
  });

  it('la línea cuenta el front-matter y los \\r', () => {
    const md = '---\r\na: b\r\n---\r\n\r\n```actor\r\nX\r\n```\r\n';
    const { modelo } = parseSpec(md, registro('actor'));
    expect(modelo.actores).toEqual([{ lineas: ['X'], lineaInicial: 6 }]);
  });

  it('el contenido del bloque no es texto ni requisitos', () => {
    const md =
      '## Requisitos\n```actor\n| R-01 | x | y |\ntexto\n- S-01 · a\n```\nfin\n';
    const { modelo } = parseSpec(md, registro('actor'));
    expect(modelo.requisitos).toEqual([]);
    expect(modelo.texto['requisitos']).toEqual(['fin']);
  });

  it('coloca el resultado de cada tipo en su sitio del modelo', () => {
    const tipos = [
      'actor',
      'entidad',
      'accion',
      'caso-uso',
      'escenario',
      'estados',
      'wireframe',
    ];
    const md = tipos.map((t) => `\`\`\`${t}\n${t}\n\`\`\``).join('\n');
    const { modelo, errores } = parseSpec(
      md,
      new Map(tipos.map((t) => [t, (l: string[]) => l[0]])),
    );
    expect(errores).toEqual([]);
    expect(modelo.actores).toEqual(['actor']);
    expect(modelo.entidades).toEqual(['entidad']);
    expect(modelo.acciones).toEqual(['accion']);
    expect(modelo.casos).toEqual(['caso-uso']);
    expect(modelo.escenarios).toEqual(['escenario']);
    expect(modelo.estados).toEqual(['estados']);
    expect(modelo.pantallas).toEqual(['wireframe']);
  });

  it('un diagrama va a entidades en la sección entidades y a pantallas en cualquier otra', () => {
    const md = [
      '```diagrama',
      'sin sección',
      '```',
      '## Entidades',
      '```diagrama',
      'de datos',
      '```',
      '## Pantallas',
      '```diagrama',
      'de pantallas',
      '```',
    ].join('\n');
    const { modelo } = parseSpec(
      md,
      new Map([['diagrama', (l: string[]) => l[0]]]),
    );
    expect(modelo.diagramas).toEqual({
      entidades: ['de datos'],
      pantallas: ['sin sección', 'de pantallas'],
    });
  });

  it('el resultado de breadboard (un array) se esparce en modelo.breadboard', () => {
    const md = '```breadboard\na\n```\n```breadboard\nb\n```\n';
    const { modelo } = parseSpec(
      md,
      new Map([['breadboard', (l: string[]) => [l[0], `${l[0]}2`]]]),
    );
    expect(modelo.breadboard).toEqual(['a', 'a2', 'b', 'b2']);
  });

  it('el tipo de la valla se recorta', () => {
    const { modelo, errores } = parseSpec(
      '```  actor  \nX\n```\n',
      registro('actor'),
    );
    expect(errores).toEqual([]);
    expect(modelo.actores).toHaveLength(1);
  });

  it('un ErrorConversion del parser se recoge y se sigue con el resto', () => {
    const parser: ParserBloque = (lineas, lineaInicial) => {
      if (lineas[0] === 'malo')
        throw new ErrorConversion(lineaInicial + 1, 'roto');
      return lineas[0];
    };
    const md =
      '```actor\nmalo\n  x\n```\n```actor\nbueno\n```\n```actor\nmalo\n```\n';
    const r = parseSpec(md, new Map([['actor', parser]]));
    expect(r.modelo.actores).toEqual(['bueno']);
    expect(r.errores.map((e) => [e.linea, e.mensaje])).toEqual([
      [3, 'roto'],
      [10, 'roto'],
    ]);
  });

  it('cualquier otro error del parser se propaga', () => {
    const parser: ParserBloque = () => {
      throw new TypeError('fallo');
    };
    expect(() =>
      parseSpec('```actor\nX\n```\n', new Map([['actor', parser]])),
    ).toThrow(TypeError);
  });
});

describe('parseSpec: errores', () => {
  it('tipo de bloque desconocido: error con la línea de la valla de apertura', () => {
    const md = '# T\n\n```inventado\n| R-01 | x | y |\n```\n';
    const r = parseSpec(md, registro('actor'));
    expect(r.errores).toHaveLength(1);
    expect(r.errores[0]).toBeInstanceOf(ErrorConversion);
    expect(r.errores[0].linea).toBe(3);
    expect(r.errores[0].mensaje).toContain('inventado');
    expect(r.modelo.actores).toEqual([]);
  });

  it('con el registro vacío todos los tipos son desconocidos', () => {
    expect(errores('```actor\nX\n```\n').map((e) => e[0])).toEqual([1]);
  });

  it('un fence sin tipo es un error de tipo desconocido', () => {
    const e = errores('texto\n```\nX\n```\n', registro('actor'));
    expect(e).toHaveLength(1);
    expect(e[0][0]).toBe(2);
    expect(e[0][1]).toMatch(/desconocido/i);
  });

  it('bloque regla suelto: error en la línea de apertura', () => {
    const e = errores('# T\n```regla\nVAL-01 · x\n```\n', registro('actor'));
    expect(e).toHaveLength(1);
    expect(e[0][0]).toBe(2);
    expect(e[0][1]).toMatch(/regla/);
  });

  it('un regla suelto es error aunque haya un parser registrado con ese nombre', () => {
    const parser = vi.fn(eco);
    const r = parseSpec(
      '```regla\nVAL-01 · x\n```\n',
      new Map([['regla', parser]]),
    );
    expect(parser).not.toHaveBeenCalled();
    expect(r.errores.map((e) => e.linea)).toEqual([1]);
  });

  it('fence sin cerrar: error con la línea de apertura y se descarta lo pendiente', () => {
    const md = '# T\n## Resumen\nhola\n```actor\nX\n\ny\n';
    const r = parseSpec(md, registro('actor'));
    expect(r.errores.map((e) => e.linea)).toEqual([4]);
    expect(r.errores[0].mensaje).toMatch(/sin cerrar/i);
    expect(r.modelo.actores).toEqual([]);
    expect(r.modelo.texto['resumen']).toEqual(['hola']);
  });

  it('fence sin cerrar de un tipo desconocido da un solo error: el de sin cerrar', () => {
    const e = errores('```raro\nX\n', registro());
    expect(e).toHaveLength(1);
    expect(e[0][1]).toMatch(/sin cerrar/i);
  });

  it('junta todos los errores en orden, sin parar en el primero', () => {
    const md = [
      '---', // 1
      'a: b', // 2
      '', // 3 ... el front-matter se cierra más abajo? no: sin cerrar
      '```desconocido', // 4
      'x', // 5
      '```', // 6
      '```regla', // 7
      'VAL-01 · x', // 8
      '```', // 9
      '```actor', // 10
      'ok', // 11
      '```', // 12
      '```actor', // 13
      'sin cerrar', // 14
    ].join('\n');
    const r = parseSpec(md, registro('actor'));
    expect(r.errores.map((e) => e.linea)).toEqual([1, 4, 7, 13]);
    expect(r.modelo.actores).toHaveLength(1);
  });
});

describe('parseSpec: fixture banco-cuentas', () => {
  const md = readFileSync(FIXTURE, 'utf8');

  it('con un parser por tipo, no hay errores y llegan todos los bloques', () => {
    const tipos = [
      'actor',
      'entidad',
      'accion',
      'caso-uso',
      'escenario',
      'estados',
      'diagrama',
      'breadboard',
      'wireframe',
    ];
    const cuenta = Object.fromEntries(tipos.map((t) => [t, 0]));
    for (const l of md.split('\n')) {
      const m = l.match(/^```(\S+)/);
      if (m && m[1] in cuenta) cuenta[m[1]]++;
    }
    const parsers = new Map<string, ParserBloque>(
      tipos.map((t) => [t, t === 'breadboard' ? () => ['bb'] : () => t]),
    );
    const { modelo, errores } = parseSpec(md, parsers);
    expect(errores).toEqual([]);
    expect(modelo.actores).toHaveLength(cuenta['actor']);
    expect(modelo.entidades).toHaveLength(cuenta['entidad']);
    expect(modelo.acciones).toHaveLength(cuenta['accion']);
    expect(modelo.casos).toHaveLength(cuenta['caso-uso']);
    expect(modelo.escenarios).toHaveLength(cuenta['escenario']);
    expect(modelo.estados).toHaveLength(cuenta['estados']);
    expect(modelo.pantallas).toHaveLength(cuenta['wireframe']);
    expect(modelo.breadboard).toHaveLength(cuenta['breadboard']);
    expect(
      modelo.diagramas.entidades.length + modelo.diagramas.pantallas.length,
    ).toBe(cuenta['diagrama']);
  });

  it('lee la estructura del documento', () => {
    const { modelo } = parseSpec(
      md,
      new Map([
        ...[
          'actor',
          'entidad',
          'accion',
          'caso-uso',
          'escenario',
          'estados',
          'diagrama',
          'breadboard',
          'wireframe',
        ].map((t) => [t, () => ({})] as const),
      ]),
    );
    expect(modelo.meta).toMatchObject({
      proyecto: 'Banco Mislata',
      version: '0.4',
      origen: 'intent.md',
    });
    expect(modelo.titulo).toBe('Banco Mislata · Cuentas del cliente');
    expect(modelo.texto['resumen']).toHaveLength(1);
    expect(modelo.requisitos.length).toBeGreaterThan(0);
    for (const r of modelo.requisitos) expect(r.id).toMatch(/^R-\d+/);
    expect(modelo.supuestos.length).toBeGreaterThan(0);
    expect(modelo.preguntas.length).toBeGreaterThan(0);
  });

  it('sin parsers, cada bloque abierto es un error de tipo desconocido', () => {
    const r = parseSpec(md, new Map());
    const aperturas = md.split('\n').filter((l) => /^```\S/.test(l)).length;
    expect(r.errores).toHaveLength(aperturas);
    expect(r.errores.every((e) => /desconocido/i.test(e.mensaje))).toBe(true);
  });
});

describe('parseSpec: líneas de los errores con front-matter y \\r', () => {
  const FM = '---\r\nproyecto: X\r\nversion: 0.1\r\n---\r\n'; // 4 líneas

  it('tipo desconocido, regla suelto y fence sin cerrar cuentan front-matter y \\r', () => {
    const md =
      FM +
      '# T\r\n' + // 5
      '\r\n' + // 6
      '```inventado\r\n' + // 7
      'x\r\n' + // 8
      '```\r\n' + // 9
      '```regla\r\n' + // 10
      'VAL-01 · x\r\n' + // 11
      '```\r\n' + // 12
      '```actor\r\n' + // 13
      'sin cerrar\r\n'; // 14
    const r = parseSpec(md, registro('actor'));
    expect(r.errores.map((e) => e.linea)).toEqual([7, 10, 13]);
    expect(r.errores[0].mensaje).toContain('inventado');
    expect(r.errores[1].mensaje).toMatch(/regla/);
    expect(r.errores[2].mensaje).toMatch(/sin cerrar/i);
    expect(r.modelo.meta).toEqual({ proyecto: 'X', version: '0.1' });
  });

  it('el error de un parser con la línea que él da se conserva tal cual', () => {
    const parser: ParserBloque = (lineas, lineaInicial) => {
      throw new ErrorConversion(lineaInicial + lineas.length - 1, 'último');
    };
    const md = FM + '```actor\r\na\r\nb\r\nc\r\n```\r\n';
    const r = parseSpec(md, new Map([['actor', parser]]));
    // la valla está en la línea 5; el contenido va de la 6 a la 8
    expect(r.errores.map((e) => [e.linea, e.mensaje])).toEqual([[8, 'último']]);
  });

  it('el parser recibe la línea siguiente a la valla con front-matter y \\r', () => {
    const parser = vi.fn(eco);
    parseSpec(
      FM + '\r\n```actor\r\na\r\n```\r\n',
      new Map([['actor', parser]]),
    );
    expect(parser).toHaveBeenCalledWith(['a'], 7);
  });

  it('con front-matter sin cerrar las líneas siguen contándose desde el principio', () => {
    const md = '---\r\na: b\r\n\r\n```inventado\r\nx\r\n```\r\n';
    const r = parseSpec(md);
    expect(r.errores.map((e) => e.linea)).toEqual([1, 4]);
  });

  it('un --- que no está en la primera línea no abre front-matter, y uno posterior no lo cierra', () => {
    const r = parseSpec('# T\n---\na: b\n---\n');
    expect(r.errores).toEqual([]);
    expect(r.modelo.meta).toEqual({});
    expect(r.modelo.texto['']).toEqual(['--- a: b ---']);
  });

  it('el front-matter vacío es válido y no deja errores', () => {
    const r = parseSpec('---\n---\n# T\n');
    expect(r.errores).toEqual([]);
    expect(r.modelo.meta).toEqual({});
    expect(r.modelo.titulo).toBe('T');
  });

  it('un --- con espacios en la primera línea no es front-matter', () => {
    const r = parseSpec('--- \na: b\n---\n');
    expect(r.errores).toEqual([]);
    expect(r.modelo.meta).toEqual({});
  });
});

describe('parseSpec: varios errores juntos', () => {
  it('mezcla errores de bloque y de parser en el orden del documento, y sigue con el resto', () => {
    const parser: ParserBloque = (lineas, lineaInicial) => {
      if (lineas[0] === 'malo') throw new ErrorConversion(lineaInicial, 'roto');
      return lineas[0];
    };
    const md = [
      '```actor', // 1
      'malo', // 2
      '```', // 3
      '```raro', // 4
      'x', // 5
      '```', // 6
      '```actor', // 7
      'bueno', // 8
      '```', // 9
      '```regla', // 10
      'x', // 11
      '```', // 12
      '```actor', // 13
      'malo', // 14
      '```', // 15
      '```sinCerrar', // 16
      'z', // 17
    ].join('\n');
    const r = parseSpec(md, new Map([['actor', parser]]));
    expect(r.errores.map((e) => [e.linea, e.mensaje.slice(0, 12)])).toEqual([
      [2, 'roto'],
      [4, 'Tipo de bloq'],
      [10, 'Bloque «regl'],
      [14, 'roto'],
      [16, 'Bloque «sinC'],
    ]);
    expect(r.errores.every((e) => e instanceof ErrorConversion)).toBe(true);
    expect(r.modelo.actores).toEqual(['bueno']);
  });

  it('un error de bloque no impide leer lo que viene después (texto, requisitos, supuestos)', () => {
    const md = [
      '## Resumen',
      'antes',
      '```inventado',
      '| R-99 | x | y |',
      '```',
      'después',
      '## Requisitos',
      '| R-01 | uno | alta |',
      '```regla',
      '| R-02 | dos | baja |',
      '```',
      '## Supuestos',
      '- S-01 · algo',
    ].join('\n');
    const r = parseSpec(md);
    expect(r.errores.map((e) => e.linea)).toEqual([3, 9]);
    expect(r.modelo.texto['resumen']).toEqual(['antes después']);
    expect(r.modelo.requisitos).toEqual([
      { id: 'R-01', texto: 'uno', prioridad: 'alta', linea: 8 },
    ]);
    expect(r.modelo.supuestos).toEqual([
      { id: 'S-01', texto: 'algo', linea: 13 },
    ]);
  });

  it('un fence sin cerrar tras un error de parser da ambos errores', () => {
    const parser: ParserBloque = (_l, n) => {
      throw new ErrorConversion(n, 'roto');
    };
    const r = parseSpec(
      '```actor\nx\n```\n```actor\ny\n',
      new Map([['actor', parser]]),
    );
    expect(r.errores.map((e) => [e.linea, e.mensaje.slice(0, 4)])).toEqual([
      [2, 'roto'],
      [4, 'Bloq'],
    ]);
  });

  it('el mismo ErrorConversion lanzado por el parser es el que se recoge', () => {
    const error = new ErrorConversion(42, 'mío');
    const r = parseSpec(
      '```actor\nx\n```\n',
      new Map([
        [
          'actor',
          () => {
            throw error;
          },
        ],
      ]),
    );
    expect(r.errores).toHaveLength(1);
    expect(r.errores[0]).toBe(error);
  });

  it('un parser que lanza un Error genérico (no ErrorConversion) se propaga con su mensaje', () => {
    const parser: ParserBloque = () => {
      throw new Error('boom');
    };
    expect(() =>
      parseSpec('```actor\nx\n```\n', new Map([['actor', parser]])),
    ).toThrow('boom');
  });

  it('un parser que lanza algo que no es un Error también se propaga', () => {
    const parser: ParserBloque = () => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw 'texto';
    };
    expect(() =>
      parseSpec('```actor\nx\n```\n', new Map([['actor', parser]])),
    ).toThrow();
  });
});

describe('parseSpec: despacho (casos límite)', () => {
  it('un diagrama en la sección entidades va a entidades aunque venga de varias secciones', () => {
    const md = [
      '## Entidades',
      '```diagrama',
      'e1',
      '```',
      '## Estados',
      '```diagrama',
      'p1',
      '```',
      '## Entidades',
      '```diagrama',
      'e2',
      '```',
    ].join('\n');
    const { modelo } = parseSpec(
      md,
      new Map([['diagrama', (l: string[]) => l[0]]]),
    );
    expect(modelo.diagramas).toEqual({
      entidades: ['e1', 'e2'],
      pantallas: ['p1'],
    });
  });

  it('la sección de un diagrama se decide por la clave normalizada', () => {
    const md =
      '## ENTIDADES\n```diagrama\nx\n```\n## Entidades y más\n```diagrama\ny\n```\n';
    const { modelo } = parseSpec(
      md,
      new Map([['diagrama', (l: string[]) => l[0]]]),
    );
    expect(modelo.diagramas.entidades).toEqual(['x']);
    expect(modelo.diagramas.pantallas).toEqual(['y']);
  });

  it('breadboard con un array vacío no añade nada', () => {
    const { modelo } = parseSpec(
      '```breadboard\nx\n```\n',
      new Map([['breadboard', () => []]]),
    );
    expect(modelo.breadboard).toEqual([]);
  });

  it('breadboard esparce el array sin aplanar niveles más profundos', () => {
    const { modelo } = parseSpec(
      '```breadboard\nx\n```\n',
      new Map([['breadboard', () => [['a'], 'b']]]),
    );
    expect(modelo.breadboard).toEqual([['a'], 'b']);
  });

  it('el resto de tipos hacen push del resultado tal cual, aunque sea un array', () => {
    const { modelo } = parseSpec(
      '```actor\nx\n```\n',
      new Map([['actor', () => ['a', 'b']]]),
    );
    expect(modelo.actores).toEqual([['a', 'b']]);
  });

  it('los bloques de un mismo tipo se acumulan en orden del documento', () => {
    const { modelo } = parseSpec(
      '```actor\n1\n```\ntexto\n```entidad\ne\n```\n```actor\n2\n```\n',
      new Map([
        ['actor', (l: string[]) => l[0]],
        ['entidad', (l: string[]) => l[0]],
      ]),
    );
    expect(modelo.actores).toEqual(['1', '2']);
    expect(modelo.entidades).toEqual(['e']);
  });

  it('un bloque vacío llega al parser con cero líneas', () => {
    const parser = vi.fn(eco);
    const { errores } = parseSpec(
      '```actor\n```\n',
      new Map([['actor', parser]]),
    );
    expect(errores).toEqual([]);
    expect(parser).toHaveBeenCalledWith([], 2);
  });

  it('el parser recibe las líneas con su sangría y las líneas vacías intactas', () => {
    const parser = vi.fn(eco);
    parseSpec('```actor\n  a\n\n\tb  \n```\n', new Map([['actor', parser]]));
    expect(parser).toHaveBeenCalledWith(['  a', '', '\tb  '], 2);
  });

  it('el parser de un tipo no se llama para otro tipo', () => {
    const actor = vi.fn(eco);
    const entidad = vi.fn(eco);
    parseSpec(
      '```entidad\nx\n```\n',
      new Map([
        ['actor', actor],
        ['entidad', entidad],
      ]),
    );
    expect(actor).not.toHaveBeenCalled();
    expect(entidad).toHaveBeenCalledOnce();
  });

  it('el tipo se compara entero: «actor extra» y «Actor» no son «actor»', () => {
    const e = errores(
      '```actor extra\nx\n```\n```Actor\nx\n```\n',
      registro('actor'),
    );
    expect(e.map((x) => x[0])).toEqual([1, 4]);
    expect(e[0][1]).toContain('actor extra');
  });

  it('una línea que empieza por ``` dentro de un fence lo cierra', () => {
    const parser = vi.fn(eco);
    const { modelo, errores } = parseSpec(
      '```actor\na\n```otra cosa\nresto\n',
      new Map([['actor', parser]]),
    );
    expect(parser).toHaveBeenCalledWith(['a'], 2);
    expect(modelo.actores).toHaveLength(1);
    expect(errores).toEqual([]);
    expect(modelo.texto['']).toEqual(['resto']);
  });

  it('una valla indentada no abre un bloque (es texto)', () => {
    const { modelo, errores } = parseSpec(
      '## A\n  ```actor\nx\n',
      registro('actor'),
    );
    expect(errores).toEqual([]);
    expect(modelo.actores).toEqual([]);
    expect(modelo.texto['a']).toEqual(['```actor x']);
  });

  it('un bloque a medias entre texto: el texto de antes se conserva y el de después se descarta', () => {
    const md = '## A\nantes\n```actor\nx\n';
    const r = parseSpec(md, registro('actor'));
    expect(r.modelo.texto['a']).toEqual(['antes']);
    expect(r.errores.map((e) => e.linea)).toEqual([3]);
  });

  it('un bloque sin cerrar con la última línea sin salto de línea', () => {
    const r = parseSpec('```actor\nx', registro('actor'));
    expect(r.errores.map((e) => e.linea)).toEqual([1]);
    expect(r.modelo.actores).toEqual([]);
  });

  it('un bloque sin cerrar tras otro bien cerrado conserva el primero', () => {
    const r = parseSpec(
      '```actor\na\n```\n```actor\nb\n',
      new Map([['actor', (l: string[]) => l[0]]]),
    );
    expect(r.modelo.actores).toEqual(['a']);
    expect(r.errores.map((e) => e.linea)).toEqual([4]);
  });
});

describe('parseSpec: documento (casos límite)', () => {
  it('un documento vacío da un modelo vacío y ningún error', () => {
    const r = parseSpec('');
    expect(r.errores).toEqual([]);
    expect(r.modelo.titulo).toBe('');
    expect(r.modelo.meta).toEqual({});
    // como el prototipo: la línea vacía final crea la sección '' sin párrafos
    expect(r.modelo.texto).toEqual({ '': [] });
  });

  it('texto antes de la primera sección, incluso antes del título, va a la sección vacía', () => {
    const { modelo } = parseSpec('Hola\n\n# T\nmás\n\n## S\ncuerpo\n');
    expect(modelo.titulo).toBe('T');
    expect(modelo.texto['']).toEqual(['Hola', 'más']);
    expect(modelo.texto['s']).toEqual(['cuerpo']);
  });

  it('si hay varios títulos # gana el último', () => {
    expect(parseSpec('# Uno\n# Dos\n').modelo.titulo).toBe('Dos');
  });

  it('una línea «#» sin espacio o «###» no es título ni sección', () => {
    const { modelo } = parseSpec('#sin\n### sub\n');
    expect(modelo.titulo).toBe('');
    expect(modelo.texto['']).toEqual(['#sin ### sub']);
  });

  it('una sección sin texto no aparece en texto salvo que tenga líneas en blanco', () => {
    const { modelo } = parseSpec('## A\n## B\n\n## C\nx\n');
    expect(modelo.texto['a']).toBeUndefined();
    expect(modelo.texto['b']).toEqual([]);
    expect(modelo.texto['c']).toEqual(['x']);
  });

  it('la misma sección repetida acumula su texto', () => {
    const { modelo } = parseSpec('## A\nuno\n## B\ndos\n## A\ntres\n');
    expect(modelo.texto['a']).toEqual(['uno tres']);
    expect(modelo.texto['b']).toEqual(['dos']);
  });

  it('el valor del front-matter se toma tal cual, sin comillas ni recorte final', () => {
    const { modelo } = parseSpec('---\nk: "a: b"\nu: 1:2\nv: x  \n---\n');
    expect(modelo.meta['k']).toBe('"a: b"');
    expect(modelo.meta['u']).toBe('1:2');
    expect(modelo.meta['v']).toBe('x  ');
  });

  it('una clave repetida del front-matter se queda con el último valor y las claves no \\w se ignoran', () => {
    const { modelo } = parseSpec('---\na: 1\na: 2\nmi-clave: x\n---\n');
    expect(modelo.meta).toEqual({ a: '2' });
  });

  it('el front-matter no pasa a ser texto ni título', () => {
    const { modelo } = parseSpec('---\n# no: soy título\n---\n# Real\n');
    expect(modelo.titulo).toBe('Real');
    expect(Object.values(modelo.texto).flat()).toEqual([]);
  });

  it('requisitos: celdas sin espacios, prioridad ausente y filas que no empiezan por R-nn', () => {
    const md = [
      '## Requisitos',
      '|R-01|solo texto|',
      '| R-2 | dos | alta |',
      '| X-03 | tres | alta |',
      '| r-04 | cuatro | alta |',
      '|---|---|---|',
    ].join('\n');
    const { modelo } = parseSpec(md);
    expect(modelo.requisitos.map((r) => r.id)).toEqual(['R-01', 'R-2']);
    expect(modelo.requisitos[0].texto).toBe('solo texto');
    expect(modelo.requisitos[1]).toEqual({
      id: 'R-2',
      texto: 'dos',
      prioridad: 'alta',
      linea: 3,
    });
    // las filas de tabla que no son requisitos no pasan al texto
    expect(modelo.texto['requisitos']).toBeUndefined();
  });

  it('una fila de tabla indentada en requisitos es texto, no requisito', () => {
    const { modelo } = parseSpec('## Requisitos\n  | R-01 | x | y |\n');
    expect(modelo.requisitos).toEqual([]);
    expect(modelo.texto['requisitos']).toEqual(['| R-01 | x | y |']);
  });

  it('la sección de requisitos se identifica por su clave normalizada', () => {
    const { modelo } = parseSpec('## REQUISITOS\n| R-01 | x | y |\n');
    expect(modelo.requisitos).toHaveLength(1);
  });

  it('supuestos y preguntas: formatos que no cuadran con «- X-00 · texto» son texto', () => {
    const md = [
      '## Supuestos',
      '- S-1 · una cifra',
      '- S-001 · tres cifras',
      '* S-02 · asterisco',
      '- S-03 sin punto medio',
      '-  S-04  ·  espacios dobles ',
      '## Preguntas abiertas',
      '- 1-23 · numérico vale como \\w',
    ].join('\n');
    const { modelo } = parseSpec(md);
    expect(modelo.supuestos).toEqual([
      { id: 'S-04', texto: 'espacios dobles ', linea: 6 },
    ]);
    expect(modelo.preguntas).toEqual([
      { id: '1-23', texto: 'numérico vale como \\w', linea: 8 },
    ]);
    expect(modelo.texto['supuestos']).toEqual([
      '- S-1 · una cifra - S-001 · tres cifras * S-02 · asterisco - S-03 sin punto medio',
    ]);
  });

  it('un supuesto con la clave de sección de preguntas va a preguntas y al revés', () => {
    const { modelo } = parseSpec(
      '## Preguntas abiertas\n- S-01 · a\n## Supuestos\n- Q-01 · b\n',
    );
    expect(modelo.preguntas).toEqual([{ id: 'S-01', texto: 'a', linea: 2 }]);
    expect(modelo.supuestos).toEqual([{ id: 'Q-01', texto: 'b', linea: 4 }]);
  });

  it('las líneas de supuestos de una sección «Supuestos y más» no se reconocen', () => {
    const { modelo } = parseSpec('## Supuestos y más\n- S-01 · a\n');
    expect(modelo.supuestos).toEqual([]);
    expect(modelo.texto['supuestos-y-mas']).toEqual(['- S-01 · a']);
  });

  it('un párrafo con líneas de supuesto en medio queda partido solo por esas líneas', () => {
    const { modelo } = parseSpec('## Supuestos\nIntro\n- S-01 · a\ncontinúa\n');
    expect(modelo.texto['supuestos']).toEqual(['Intro continúa']);
  });

  it('parseSpec es puro: llamadas repetidas dan resultados independientes', () => {
    const md = '# T\n## A\nx\n';
    const a = parseSpec(md);
    const b = parseSpec(md);
    expect(a.modelo).toEqual(b.modelo);
    expect(a.modelo).not.toBe(b.modelo);
    a.modelo.actores.push(1 as never);
    expect(parseSpec(md).modelo.actores).toEqual([]);
  });

  it('usa el REGISTRO_PARSERS por defecto y ve lo que se registre en él', () => {
    const original = REGISTRO_PARSERS.get('actor');
    try {
      REGISTRO_PARSERS.set('actor', (l) => l[0]);
      const r = parseSpec('```actor\nx\n```\n');
      expect(r.errores).toEqual([]);
      expect(r.modelo.actores).toEqual(['x']);
      REGISTRO_PARSERS.delete('actor');
      expect(parseSpec('```actor\nx\n```\n').errores).toHaveLength(1);
    } finally {
      REGISTRO_PARSERS.set('actor', original!);
    }
    expect(REGISTRO_PARSERS.get('actor')).toBe(original);
  });
});

describe('parseSpec: fixture banco-cuentas (recuento exacto)', () => {
  const md = readFileSync(FIXTURE, 'utf8');
  const TIPOS = [
    'actor',
    'entidad',
    'accion',
    'caso-uso',
    'escenario',
    'estados',
    'diagrama',
    'breadboard',
    'wireframe',
  ];

  /** Parsers de prueba que cuentan las llamadas por tipo y anotan lo recibido. */
  const parsersContadores = () => {
    const llamadas: Record<string, [string[], number][]> = {};
    const parsers = new Map<string, ParserBloque>(
      TIPOS.map((t) => {
        llamadas[t] = [];
        const p: ParserBloque = (lineas, n) => {
          llamadas[t].push([lineas, n]);
          return t === 'breadboard' ? [`${t}-${n}`] : `${t}-${n}`;
        };
        return [t, p];
      }),
    );
    return { parsers, llamadas };
  };

  it('cada tipo recibe exactamente el número de bloques que tiene el fixture', () => {
    const { parsers, llamadas } = parsersContadores();
    const { modelo, errores } = parseSpec(md, parsers);
    expect(errores).toEqual([]);
    const cuenta = Object.fromEntries(
      TIPOS.map((t) => [t, llamadas[t].length]),
    );
    expect(cuenta).toEqual({
      accion: 14,
      actor: 4,
      breadboard: 1,
      'caso-uso': 8,
      diagrama: 5,
      entidad: 6,
      escenario: 24,
      estados: 2,
      wireframe: 8,
    });
    expect(modelo.acciones).toHaveLength(14);
    expect(modelo.actores).toHaveLength(4);
    expect(modelo.breadboard).toHaveLength(1);
    expect(modelo.casos).toHaveLength(8);
    expect(modelo.entidades).toHaveLength(6);
    expect(modelo.escenarios).toHaveLength(24);
    expect(modelo.estados).toHaveLength(2);
    expect(modelo.pantallas).toHaveLength(8);
  });

  it('los diagramas se reparten: 2 en la sección Entidades y 3 en el resto', () => {
    const { parsers } = parsersContadores();
    const { modelo } = parseSpec(md, parsers);
    expect(modelo.diagramas.entidades).toHaveLength(2);
    expect(modelo.diagramas.pantallas).toHaveLength(3);
  });

  it('cada parser recibe como primera línea la que sigue a su valla en el fichero original', () => {
    const { parsers, llamadas } = parsersContadores();
    parseSpec(md, parsers);
    const lineas = md.split('\n');
    let total = 0;
    for (const t of TIPOS) {
      for (const [bloque, n] of llamadas[t]) {
        total++;
        expect(lineas[n - 2]).toBe(`\`\`\`${t}`);
        expect(lineas[n - 1]).toBe(bloque[0]);
        expect(lineas[n - 1 + bloque.length]).toBe('```');
      }
    }
    expect(total).toBe(72);
  });

  it('el primer actor llega con su contenido y su línea (27)', () => {
    const { parsers, llamadas } = parsersContadores();
    parseSpec(md, parsers);
    expect(llamadas['actor'][0][1]).toBe(27);
    expect(llamadas['actor'][0][0]).toEqual([
      'Cliente particular',
      '  icono: persona',
      '  identifica: DNI',
      '  puede: CU-01, CU-02, CU-03, CU-04, CU-05, CU-06',
    ]);
  });

  it('los diagramas de Entidades están antes de la sección Estados y los otros 3 después de Breadboards', () => {
    const { parsers, llamadas } = parsersContadores();
    parseSpec(md, parsers);
    expect(llamadas['diagrama'].map(([, n]) => n)).toEqual([
      344, 349, 838, 843, 848,
    ]);
  });

  it('los resultados de cada parser acaban en su colección, en el orden del documento', () => {
    const { parsers, llamadas } = parsersContadores();
    const { modelo } = parseSpec(md, parsers);
    expect(modelo.actores).toEqual(
      llamadas['actor'].map(([, n]) => `actor-${n}`),
    );
    expect(modelo.escenarios).toEqual(
      llamadas['escenario'].map(([, n]) => `escenario-${n}`),
    );
    expect(modelo.breadboard).toEqual(
      llamadas['breadboard'].map(([, n]) => `breadboard-${n}`),
    );
    const ns = llamadas['caso-uso'].map(([, n]) => n);
    expect(ns).toEqual([...ns].sort((a, b) => a - b));
  });

  it('requisitos, supuestos y preguntas abiertas reales', () => {
    const { parsers } = parsersContadores();
    const { modelo } = parseSpec(md, parsers);
    expect(modelo.requisitos.map((r) => r.id)).toEqual([
      'R-01',
      'R-02',
      'R-03',
      'R-04',
      'R-05',
      'R-06',
      'R-07',
      'R-08',
      'R-09',
    ]);
    expect(modelo.requisitos[0]).toEqual({
      id: 'R-01',
      texto: 'El cliente ve todas sus cuentas con IBAN, saldo y disponible.',
      prioridad: 'imprescindible',
      linea: 59,
    });
    expect(modelo.requisitos[3].prioridad).toBe('deseable');
    expect(modelo.requisitos[8]).toEqual({
      id: 'R-09',
      texto: 'El cliente exporta los movimientos a Excel.',
      prioridad: 'fuera de alcance',
      linea: 67,
    });
    expect(modelo.supuestos.map((s) => s.id)).toEqual([
      'S-01',
      'S-02',
      'S-03',
      'S-04',
      'S-05',
    ]);
    expect(modelo.supuestos[1].texto).toBe(
      'Una cuenta cerrada sigue apareciendo en el listado, en gris, para consultar su historial.',
    );
    expect(modelo.preguntas).toEqual([
      {
        id: 'Q-01',
        texto: '¿Hay un número máximo de cuentas por cliente?',
        linea: 958,
      },
      {
        id: 'Q-02',
        texto: '¿Una cuenta cerrada se puede volver a abrir?',
        linea: 959,
      },
      {
        id: 'Q-03',
        texto:
          '¿Las transferencias entre cuentas del mismo cliente se muestran de forma especial?',
        linea: 960,
      },
    ]);
  });

  it('el front-matter, el título y los párrafos de Resumen y Problema', () => {
    const { modelo } = parseSpec(md, parsersContadores().parsers);
    expect(modelo.meta).toEqual({
      proyecto: 'Banco Mislata',
      modulo: 'Cuentas bancarias del cliente',
      version: '0.4',
      estado: 'en revisión',
      origen: 'intent.md',
    });
    expect(modelo.titulo).toBe('Banco Mislata · Cuentas del cliente');
    expect(modelo.texto['resumen']).toHaveLength(1);
    expect(modelo.texto['resumen'][0]).toMatch(/^Banca online para que un/);
    expect(modelo.texto['resumen'][0]).not.toContain('\n');
    expect(modelo.texto['problema']).toHaveLength(1);
    expect(modelo.texto['problema'][0]).toMatch(/^Hoy el cliente no distingue/);
  });

  it('el texto no incluye líneas de tabla, supuestos, preguntas ni contenido de bloques', () => {
    const { modelo } = parseSpec(md, parsersContadores().parsers);
    const todo = Object.values(modelo.texto).flat().join('\n');
    expect(todo).not.toMatch(/R-0\d \|/);
    expect(todo).not.toContain('S-01 ·');
    expect(todo).not.toContain('Q-01 ·');
    expect(todo).not.toContain('icono: persona');
  });

  it('con el fixture en CRLF da el mismo modelo y las mismas líneas', () => {
    const a = parsersContadores();
    const b = parsersContadores();
    const normal = parseSpec(md, a.parsers);
    const crlf = parseSpec(md.replace(/\n/g, '\r\n'), b.parsers);
    expect(crlf.errores).toEqual([]);
    expect(crlf.modelo).toEqual(normal.modelo);
    expect(b.llamadas).toEqual(a.llamadas);
  });

  it('con solo algunos tipos registrados, cada bloque de otro tipo es un error en la línea de su valla', () => {
    const { parsers } = parsersContadores();
    parsers.delete('escenario');
    const { errores, modelo } = parseSpec(md, parsers);
    expect(errores).toHaveLength(24);
    const lineas = md.split('\n');
    for (const e of errores) {
      expect(lineas[e.linea - 1]).toBe('```escenario');
      expect(e.mensaje).toContain('escenario');
    }
    const lineasError = errores.map((e) => e.linea);
    expect(lineasError).toEqual([...lineasError].sort((a, b) => a - b));
    expect(modelo.escenarios).toEqual([]);
    expect(modelo.actores).toHaveLength(4);
  });
});
