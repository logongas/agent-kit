import ejemplo from '../../../../../../../../example/grafo.json';
import { partirEnLineas } from './colorear';
import { calcularDiff, LINEAS_DISTINTAS_MAXIMAS } from './diff';
import type { Fila, FilaPareja, Tramo } from './filas-de-diff';

const filasDe = (antes: string, ahora: string): readonly Fila[] => calcularDiff(antes, ahora).filas;
const tiposDe = (filas: readonly Fila[]): string[] => filas.map(({ tipo }) => tipo);
const esPareja = (fila: Fila): fila is FilaPareja => fila.tipo === 'pareja';

const numerosAntes = (filas: readonly Fila[]): number[] =>
  filas.flatMap((fila) => (fila.tipo === 'nueva' ? [] : [fila.antes]));
const numerosAhora = (filas: readonly Fila[]): number[] =>
  filas.flatMap((fila) => {
    if (fila.tipo === 'borrada') return [];
    return fila.tipo === 'pareja' ? fila.partes.map(({ ahora }) => ahora) : [fila.ahora];
  });
const hastaEl = (ultimo: number): number[] => Array.from({ length: ultimo }, (_, i) => i + 1);

/** Lo encendido de cada pareja, leído en los textos: `[lo de antes, lo de ahora]` por cada línea de ahora. */
function encendido(antes: string, ahora: string, filas = filasDe(antes, ahora)): string[][][][] {
  const lineasAntes = partirEnLineas(antes),
    lineasAhora = partirEnLineas(ahora);
  const leer = (linea: string, tramos: readonly Tramo[] = []): string[] =>
    tramos.map(({ desde, hasta }) => linea.slice(desde, hasta));
  return filas
    .filter(esPareja)
    .map((pareja) =>
      pareja.partes.map((parte) => [
        leer(lineasAntes[pareja.antes - 1], parte.antes?.encendidos),
        leer(lineasAhora[parte.ahora - 1], parte.encendidos),
      ]),
    );
}

describe('calcularDiff', () => {
  it('en los ficheros cambiados del ejemplo está cada línea una vez y en orden, y lo igual es igual', () => {
    let vistos = 0;
    for (const [ruta, { antes, ahora }] of Object.entries(ejemplo.ficheros)) {
      if (antes === null || ahora === null || antes === ahora) continue;
      const lineasAntes = partirEnLineas(antes),
        lineasAhora = partirEnLineas(ahora);
      const { filas, soloFinalesDeLinea } = calcularDiff(antes, ahora);
      // En orden en las dos: ninguna pareja se cruza
      expect(numerosAntes(filas), ruta).toEqual(hastaEl(lineasAntes.length));
      expect(numerosAhora(filas), ruta).toEqual(hastaEl(lineasAhora.length));
      for (const fila of filas) {
        if (fila.tipo === 'igual') {
          expect(lineasAntes[fila.antes - 1], ruta).toBe(lineasAhora[fila.ahora - 1]);
        } else if (fila.tipo !== 'pareja') {
          expect(fila.demasiadoGrande, ruta).toBe(false);
        }
      }
      expect(
        tiposDe(filas).some((tipo) => tipo !== 'igual'),
        ruta,
      ).toBe(true);
      expect(soloFinalesDeLinea, ruta).toBe(false);
      vistos++;
    }
    expect(vistos).toBeGreaterThanOrEqual(20);
  });

  it('de la línea 41 a la 63 de trabajador-detalle.ts', () => {
    const [, { antes, ahora }] = Object.entries(ejemplo.ficheros).find(([ruta]) =>
      ruta.endsWith('/trabajador-detalle.ts'),
    )!;
    const filas = filasDe(antes!, ahora).filter((fila) => {
      const [numero] = numerosAhora([fila]);
      return numero >= 41 && numero <= 63;
    });
    const iguales = (cuantas: number): string[] => Array<string>(cuantas).fill('igual');
    expect(tiposDe(filas)).toEqual([
      'igual',
      'nueva',
      'pareja',
      ...iguales(4),
      'pareja',
      ...iguales(6),
      'pareja',
      'pareja',
    ]);
    const nada = [[], []];
    expect(encendido(antes!, ahora, filas)).toEqual([
      [
        ...[nada, nada, nada, nada, nada],
        [['?.'], ['(', 'hasValue() ? this.recurso.', '.', ': undefined)']],
        ...[nada, nada],
      ],
      [
        [
          ['No está mientras se carga el trabajador ni'],
          ['Existe aunque no se vea, mientras carga o'],
        ],
      ],
      [[[], ["|| (this.modo === 'edit' && !this.recurso.hasValue())"]]],
      [[['formulario en pantalla'], ['el trabajador cargado']]],
    ]);
    // Encima de la 48 va solo su parte de la línea de antes
    const { antes: numero, partes } = filas[2] as FilaPareja;
    expect(partes.map((parte) => parte.antes !== null)).toEqual(
      hastaEl(8).map((linea) => linea === 6),
    );
    const { desde, hasta } = partes[5].antes!;
    expect(partirEnLineas(antes!)[numero - 1].slice(desde, hasta)).toBe(
      '...this.recurso.value()?.data,',
    );
  });

  it('una línea repartida en varias sin cambiar palabras no enciende nada', () => {
    const antes = 'crear({ nombre: uno, apellidos: dos });',
      ahora = 'crear({\n  nombre: uno,\n  apellidos: dos,\n});';
    const filas = filasDe(antes, ahora);
    expect(tiposDe(filas)).toEqual(['pareja']);
    expect(numerosAhora(filas)).toEqual([1, 2, 3, 4]);
    expect((filas[0] as FilaPareja).partes.every((parte) => !parte.antes)).toBe(true);
    expect(encendido(antes, ahora).flat(3)).toEqual([]);
  });

  it('una palabra cambiada se enciende entera, aunque solo cambie una letra', () => {
    expect(encendido('const total = sumarLinea(a);', 'const total = sumarLineas(a);')).toEqual([
      [[['sumarLinea'], ['sumarLineas']]],
    ]);
  });

  it('donde solo se ha quitado algo queda señalado el sitio', () => {
    const [{ partes }] = filasDe('return uno dos tres;', 'return uno tres;').filter(esPareja);
    expect(partes[0].encendidos).toEqual([{ desde: 11, hasta: 11 }]);
    expect(partes[0].antes?.encendidos).toEqual([{ desde: 11, hasta: 14 }]);
  });

  it('un comentario no se empareja con código, aunque digan lo mismo', () => {
    const codigo = 'guardar trabajador nuevo';
    expect(tiposDe(filasDe(codigo, `// ${codigo}`)).sort()).toEqual(['borrada', 'nueva']);
    expect(tiposDe(filasDe(codigo, `${codigo} ya`))).toEqual(['pareja']);
  });

  it('los cambios separados solo por signos salen juntos, y por una palabra, no', () => {
    expect(encendido('pedir datos uno.dos fin', 'pedir datos tres.cuatro fin')).toEqual([
      [[['uno.dos'], ['tres.cuatro']]],
    ]);
    expect(encendido('pedir datos uno y dos fin', 'pedir datos tres y cuatro fin')).toEqual([
      [
        [
          ['uno', 'dos'],
          ['tres', 'cuatro'],
        ],
      ],
    ]);
  });

  it('si solo cambian los espacios, las dos líneas se encienden enteras, con su sangría', () => {
    for (const ahora of ['    return uno;', '  return  uno;']) {
      const filas = filasDe('  return uno;', ahora);
      expect(filas).toMatchObject([{ tipo: 'pareja', soloEspacios: true }]);
      expect(encendido('  return uno;', ahora)).toEqual([[[['  return uno;'], [ahora]]]]);
    }
  });

  it('los finales de línea y el último salto no cuentan, pero se sabe que es lo único distinto', () => {
    for (const ahora of ['a\r\nb\r\n', 'a\nb']) {
      const { filas, soloFinalesDeLinea } = calcularDiff('a\nb\n', ahora);
      expect(tiposDe(filas)).toEqual(['igual', 'igual']);
      expect(soloFinalesDeLinea).toBe(true);
    }
    expect(calcularDiff('a\nb\n', 'a\nb\n').soloFinalesDeLinea).toBe(false);
    expect(calcularDiff('a\nb\n', 'a\r\nc\r\n').soloFinalesDeLinea).toBe(false);
  });

  it('un fichero vacío no tiene líneas', () => {
    expect(filasDe('', 'a\nb')).toEqual([
      { tipo: 'nueva', ahora: 1, demasiadoGrande: false },
      { tipo: 'nueva', ahora: 2, demasiadoGrande: false },
    ]);
    expect(filasDe('a\n', '')).toEqual([{ tipo: 'borrada', antes: 1, demasiadoGrande: false }]);
    expect(filasDe('', '')).toEqual([]);
  });

  describe('un tramo demasiado grande sale borrado y nuevo, y lo dice', () => {
    const lineas = (cuantas: number, palabra: string): string =>
      hastaEl(cuantas)
        .map((n) => `${palabra} de la misma lista ${n}`)
        .join('\n');
    const sinEmparejar = (filas: readonly Fila[]): Fila[] =>
      filas.filter((fila) => 'demasiadoGrande' in fila && fila.demasiadoGrande);

    it('por lo que pesa, sin dejar de emparejar los demás', () => {
      const pequeno = 'igual\nuna línea pequeña';
      const filas = filasDe(
        `${lineas(600, 'esta')}\n${pequeno}`,
        `${lineas(600, 'otra')}\n${pequeno} más`,
      );
      expect(sinEmparejar(filas)).toHaveLength(1200);
      expect(tiposDe(filas.slice(0, 601))).toEqual([...Array(600).fill('borrada'), 'nueva']);
      expect(tiposDe(filas.slice(1200))).toEqual(['igual', 'pareja']);
    });

    it('por tener demasiadas líneas distintas, guardando lo igual de los extremos', () => {
      const muchas = LINEAS_DISTINTAS_MAXIMAS;
      const filas = filasDe(
        `primera\n${lineas(muchas, 'esta')}\nfinal`,
        `primera\n${lineas(muchas, 'otra')}\nfinal`,
      );
      expect(sinEmparejar(filas)).toHaveLength(2 * muchas);
      expect(filas[0].tipo).toBe('igual');
      expect(filas.at(-1)).toEqual({ tipo: 'igual', antes: muchas + 2, ahora: muchas + 2 });
    });

    it('pero no si solo se ha añadido o quitado: no había nada que emparejar', () => {
      const mas = lineas(2 * LINEAS_DISTINTAS_MAXIMAS, 'otra');
      for (const filas of [filasDe('a\nb', `a\n${mas}\nb`), filasDe(`a\n${mas}\nb`, 'a\nb')]) {
        expect(filas).toHaveLength(2 * LINEAS_DISTINTAS_MAXIMAS + 2);
        expect(sinEmparejar(filas)).toEqual([]);
      }
    });
  });
});
