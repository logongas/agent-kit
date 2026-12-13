import { describe, expect, it } from 'vitest';
import {
  esAccionDePersona,
  pantallaDeAlternativa,
  pantallaDelPaso,
  pantallasDeAlternativas,
  pantallasDeEscenario,
  pantallasDePasos,
} from './pantalla-del-paso.js';
import { letraPrincipal, type PasoIntermedio } from './parser/helpers.js';

/** Paso intermedio con lo que importa a la regla. */
function paso(
  n: string,
  text: string,
  screen: string | null = null,
): PasoIntermedio {
  return { n, text, screen, rules: [], accion: null, linea: 1 };
}

/** Caso de uso con sus alternativas y `letraPrincipal` aplicado, como el parser. */
function caso(
  pantallas: string[],
  pasos: PasoIntermedio[],
  alternativas: PasoIntermedio[] = [],
) {
  return {
    pantallas,
    pasos: letraPrincipal(pasos, alternativas),
    alternativas,
  };
}

// Los mismos casos de uso que `front/src/app/core/spec/modelo.spec.ts`.
const cu01 = caso(
  ['P-01', 'P-02'],
  [
    paso('1', 'Pulsa Cerrar', 'P-02'),
    paso('2', 'Ve la cuenta cerrada', 'P-02'),
    paso('3', 'Revisa el saldo'),
  ],
  [paso('1b', 'Saldo pendiente -> P-01 muestra error', 'P-01')],
);
const cu02 = caso(['P-01'], [paso('1', 'Ve la lista', 'P-01')]);
const cu03 = caso(['P-01'], []);

describe('pantallaDelPaso (portado del front)', () => {
  it('el paso con alternativas lleva el sufijo «a», como en el modelo intermedio', () => {
    expect(cu01.pasos.map((p) => p.n)).toEqual(['1a', '2', '3']);
  });

  it('un paso de acción de pantalla ocurre en la pantalla anterior y lleva a la suya', () => {
    expect(pantallaDelPaso(cu01, 0)).toBe('P-01');
  });

  it('un paso con pantalla que no es una acción ocurre en esa pantalla', () => {
    expect(pantallaDelPaso(cu01, 1)).toBe('P-02');
  });

  it('un paso sin pantalla hereda la última pantalla vista', () => {
    expect(pantallaDelPaso(cu01, 2)).toBe('P-02');
  });

  it('el índice justo detrás del último paso devuelve la pantalla vigente', () => {
    expect(pantallaDelPaso(cu01, cu01.pasos.length)).toBe('P-02');
  });

  it('un índice por encima de pasos.length no lanza y devuelve la pantalla vigente', () => {
    expect(() => pantallaDelPaso(cu01, cu01.pasos.length + 4)).not.toThrow();
    expect(pantallaDelPaso(cu01, cu01.pasos.length + 4)).toBe('P-02');
    expect(pantallaDelPaso(cu01, 99)).toBe(
      pantallaDelPaso(cu01, cu01.pasos.length),
    );
  });

  it('un índice negativo no lanza y devuelve la pantalla inicial del caso', () => {
    expect(() => pantallaDelPaso(cu01, -1)).not.toThrow();
    expect(pantallaDelPaso(cu01, -1)).toBe('P-01');
    expect(pantallaDelPaso(cu01, -5)).toBe('P-01');
  });

  it('un caso sin pasos devuelve su primera pantalla con cualquier índice', () => {
    expect(cu03.pasos).toHaveLength(0);
    for (const i of [-1, 0, 1, 7])
      expect(pantallaDelPaso(cu03, i), String(i)).toBe('P-01');
  });

  it('los índices válidos', () => {
    expect([0, 1, 2].map((i) => pantallaDelPaso(cu01, i))).toEqual([
      'P-01',
      'P-02',
      'P-02',
    ]);
    expect(pantallaDelPaso(cu02, 0)).toBe('P-01');
    expect(pantallaDelPaso(cu02, 1)).toBe('P-01');
  });

  it('los verbos «toca» y «selecciona» también son acción de pantalla', () => {
    const c = caso(
      ['P-01'],
      [
        paso('1', 'Toca el botón', 'P-02'),
        paso('2', 'Selecciona otra', 'P-01'),
      ],
    );
    expect(pantallaDelPaso(c, 0)).toBe('P-01');
    expect(pantallaDelPaso(c, 1)).toBe('P-02');
  });

  it('los verbos de acción no distinguen mayúsculas ni cuentan dentro de otra palabra', () => {
    const c = caso(
      ['P-01'],
      [
        paso('1', 'Él PULSA Enviar', 'P-02'),
        paso('2', 'Repulsado el aviso', 'P-03'),
      ],
    );
    expect(pantallasDePasos(c)).toEqual(['P-01', 'P-03']);
  });

  it('pantallasDePasos da la de cada paso en orden', () => {
    expect(pantallasDePasos(cu01)).toEqual(['P-01', 'P-02', 'P-02']);
    expect(pantallasDePasos(cu03)).toEqual([]);
  });
});

describe('esAccionDePersona', () => {
  it.each([
    'Pulsa Guardar',
    'Toca el botón',
    'Selecciona la cuenta',
    'Elige la cuenta',
    'Escribe el importe',
    'Rellena el formulario',
    'Marca la casilla',
    'Introduce el PIN',
    'Pulsa la pestaña Datos',
    'Pestaña Movimientos',
    'Ve la pestaña',
  ])('«%s» es una acción de la persona', (texto) => {
    expect(esAccionDePersona(texto)).toBe(true);
  });

  it('no distingue mayúsculas', () => {
    expect(esAccionDePersona('PULSA Enviar')).toBe(true);
    expect(esAccionDePersona('Él ELIGE la cuenta')).toBe(true);
    expect(esAccionDePersona('PESTAÑA Datos')).toBe(true);
  });

  it.each([
    'Pulsar Guardar',
    'Guarda pulsando «Entrar»',
    'Repulsado el aviso',
    'Ve las pestañas',
  ])('solo cuenta la palabra entera: «%s» no lo es', (texto) => {
    expect(esAccionDePersona(texto)).toBe(false);
  });

  it.each([
    'Ve la lista',
    'El sistema guarda la cuenta',
    'Muestra un error',
    '',
  ])('«%s» no es una acción de la persona', (texto) => {
    expect(esAccionDePersona(texto)).toBe(false);
  });
});

describe('los verbos de la lista larga ocurren en la pantalla vigente', () => {
  it.each([
    'Elige la cuenta',
    'Escribe el importe',
    'Rellena el formulario',
    'Marca la casilla',
    'Introduce el PIN',
    'Abre la pestaña Movimientos',
  ])('«%s -> P-02» ocurre en P-01, no en P-02', (texto) => {
    const c = caso(
      ['P-01'],
      [paso('1', texto, 'P-02'), paso('2', 'Ve el resultado')],
    );
    expect(pantallaDelPaso(c, 0)).toBe('P-01');
    expect(pantallaDelPaso(c, 1)).toBe('P-02');
    expect(
      pantallasDeEscenario(c, { pasos: [paso('1', texto, 'P-02')] }),
    ).toEqual(['P-01']);
  });
});

describe('pantallaDeAlternativa', () => {
  it('usa la pantalla del paso al que alterna (1b → 1a)', () => {
    expect(pantallaDeAlternativa(cu01, cu01.alternativas[0])).toBe('P-01');
  });

  it('busca el paso por su número sin el sufijo «a», no por su posición', () => {
    // Los pasos empiezan en 3: la posición «número - 1» no es la del paso.
    const c = caso(
      ['P-01'],
      [
        paso('3', 'Ve la lista', 'P-02'),
        paso('4', 'Ve el detalle', 'P-03'),
        paso('5', 'Revisa'),
      ],
      [paso('4b', 'No hay detalle'), paso('4c', 'Error'), paso('5b', 'Otra')],
    );
    expect(c.pasos.map((p) => p.n)).toEqual(['3', '4a', '5a']);
    expect(pantallasDeAlternativas(c)).toEqual(['P-03', 'P-03', 'P-03']);
    expect(pantallaDeAlternativa(c, { n: '3b' })).toBe('P-02');
  });

  it('la de un paso de acción de pantalla es la pantalla en la que se pulsa', () => {
    const c = caso(
      ['P-01'],
      [paso('1', 'Ve la lista', 'P-02'), paso('2', 'Pulsa Guardar', 'P-03')],
      [paso('2b', 'Falta un dato')],
    );
    expect(pantallasDeAlternativas(c)).toEqual(['P-02']);
  });

  it('sin paso con ese número usa la posición «número - 1», como el front', () => {
    const c = caso(
      ['P-01'],
      [paso('1', 'Ve la lista', 'P-02'), paso('2', 'Ve el detalle', 'P-03')],
    );
    expect(pantallaDeAlternativa(c, { n: '2b' })).toBe('P-03');
    expect(pantallaDeAlternativa(c, { n: '9b' })).toBe('P-03');
    expect(pantallaDeAlternativa(c, { n: 'xb' })).toBe('P-02');
  });
});

describe('pantallasDeEscenario', () => {
  it('aplica la regla a sus pasos empezando por la primera pantalla de su caso de uso', () => {
    const esc = {
      pasos: [
        paso('1', 'Abre la lista', 'P-02'),
        paso('2', 'Pulsa «Ver»', 'P-03'),
        paso('3', 'Ve el saldo'),
      ],
    };
    expect(pantallasDeEscenario(cu01, esc)).toEqual(['P-02', 'P-02', 'P-03']);
  });

  it('un escenario sin pasos no da ninguna', () => {
    expect(pantallasDeEscenario(cu01, { pasos: [] })).toEqual([]);
  });

  it('sin caso de uso o sin pantallas en él, null en cada paso', () => {
    const esc = {
      pasos: [paso('1', 'Abre la lista', 'P-02'), paso('2', 'Revisa')],
    };
    expect(pantallasDeEscenario(undefined, esc)).toEqual([null, null]);
    expect(pantallasDeEscenario({ pantallas: [] }, esc)).toEqual([null, null]);
  });
});

describe('caso de uso sin pantallas', () => {
  const c = caso(
    [],
    [paso('1', 'Ve la lista', 'P-02'), paso('2', 'Revisa')],
    [paso('2b', 'Error', 'P-03')],
  );

  it('no hay pantalla para sus pasos ni sus alternativas', () => {
    expect(pantallaDelPaso(c, 0)).toBeNull();
    expect(pantallasDePasos(c)).toEqual([null, null]);
    expect(pantallaDeAlternativa(c, c.alternativas[0])).toBeNull();
    expect(pantallasDeAlternativas(c)).toEqual([null]);
  });
});
