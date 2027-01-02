import ejemplo from '../../../../../../../../example/grafo.json';
import { bloquesDeDiff, type BloqueDeDiff, type LineaDeDiff } from './bloques-de-diff';
import { colorear, partirEnLineas, type Linea } from './colorear';
import { calcularDiff } from './diff';

const sinColor = (texto: string): readonly Linea[] => colorear(texto, 'ninguno').lineas;
const bloquesDe = (antes: string, ahora: string): BloqueDeDiff[] =>
  bloquesDeDiff(calcularDiff(antes, ahora).filas, sinColor(antes), sinColor(ahora));

/** El texto de una línea, con lo encendido entre corchetes y `|` donde falta algo. */
const leer = ({ tipo, numero, segmentos }: LineaDeDiff): string => {
  const textos = segmentos.map(({ tipo: suyo, trozos }) => {
    const texto = trozos.map((trozo) => trozo.texto).join('');
    if (suyo === 'quitado') return '|';
    return suyo === 'encendido' ? `[${texto}]` : texto;
  });
  return `${tipo} ${numero ?? '-'}: ${textos.join('')}`;
};
const resumen = (bloques: readonly BloqueDeDiff[]): [string, string | null, ...string[]][] =>
  bloques.map(({ tipo, texto, lineas }) => [tipo, texto, ...lineas.map(leer)]);

/** `a1`, `a2`... */
const lineas = (letra: string, cuantas: number): string[] =>
  Array.from({ length: cuantas }, (_, i) => `${letra}${i + 1}`);

describe('bloquesDeDiff', () => {
  it('pliega lo igual, menos una línea a cada lado de lo que cambia', () => {
    const principio = lineas('a', 5),
      final = lineas('b', 4);
    const antes = [...principio, ...final].join('\n'),
      ahora = [...principio, 'nueva', ...final].join('\n');
    expect(resumen(bloquesDe(antes, ahora))).toEqual([
      ['plegado', '4 líneas iguales', 'igual 1: a1', 'igual 2: a2', 'igual 3: a3', 'igual 4: a4'],
      ['lineas', null, 'igual 5: a5', 'nueva 6: [nueva]', 'igual 7: b1'],
      ['plegado', '3 líneas iguales', 'igual 8: b2', 'igual 9: b3', 'igual 10: b4'],
    ]);
  });

  it('una sola línea igual no se pliega, y un fichero sin cambios de texto se pliega entero', () => {
    expect(resumen(bloquesDe('a\nb', 'a\nb\nnueva'))).toEqual([
      ['lineas', null, 'igual 1: a', 'igual 2: b', 'nueva 3: [nueva]'],
    ]);
    expect(resumen(bloquesDe('a\nb\n', 'a\r\nb\r\n')).map(([, texto]) => texto)).toEqual([
      '2 líneas iguales',
    ]);
  });

  it('la de antes va encima de la de ahora, con su sangría y solo lo distinto encendido', () => {
    expect(
      resumen(bloquesDe('  const total = sumar(uno);', '  const total = restar(uno);')),
    ).toEqual([
      [
        'pareja',
        null,
        'antes -:   const total = [sumar](uno);',
        'cambiada 1:   const total = [restar](uno);',
      ],
    ]);
  });

  it('donde solo se ha quitado algo, lo señala', () => {
    const [[, , antes, ahora]] = resumen(
      bloquesDe('guardar(uno, dos, tres);', 'guardar(uno, dos);'),
    );
    expect(antes).toBe('antes -: guardar(uno, dos[, tres]);');
    expect(ahora).toBe('cambiada 1: guardar(uno, dos|);');
  });

  it('una línea repartida se dice, y lo que no cambia va sin la de antes', () => {
    const antes = 'crear({ nombre, apellidos, telefono, correo });',
      ahora = 'crear({\n  nombre,\n  apellidos,\n  telefono: movil,\n  correo,\n});';
    const [bloque] = bloquesDe(antes, ahora);
    expect(bloque.texto).toBe('Antes era una sola línea; ahora son 6');
    expect(bloque.lineas.map(leer)).toEqual([
      'igual 1: crear({',
      'igual 2:   nombre,',
      'igual 3:   apellidos,',
      // Alineada con la de ahora, aunque en la suya iba seguida
      'antes -:   telefono,',
      'cambiada 4:   telefono[: movil],',
      'igual 5:   correo,',
      'igual 6: });',
    ]);
  });

  it('lo borrado no enciende su sangría, y no tiene número', () => {
    expect(resumen(bloquesDe('a\n  borrada\nb', 'a\nb'))).toEqual([
      ['lineas', null, 'igual 1: a', 'borrada -:   [borrada]', 'igual 2: b'],
    ]);
  });

  it('las líneas seguidas que solo cambian de sangría van juntas, y se dice una vez', () => {
    expect(resumen(bloquesDe('una();\ndos();', '  una();\n  dos();'))).toEqual([
      [
        'pareja',
        'Solo cambian los espacios',
        'antes -: [una();]',
        'cambiada 1: [  una();]',
        'antes -: [dos();]',
        'cambiada 2: [  dos();]',
      ],
    ]);
  });

  it('un tramo sin emparejar por grande lo dice una vez, delante', () => {
    const antes = lineas('vieja', 1500),
      ahora = lineas('nueva', 1500);
    const bloques = bloquesDe(antes.join('\n'), ahora.join('\n'));
    expect(bloques.map(({ tipo }) => tipo)).toEqual(['aviso', 'lineas']);
    expect(bloques[0].texto).toContain('demasiadas líneas');
    expect(bloques[1].lineas).toHaveLength(3000);
  });

  it('solo lo encendido de una pareja pierde su color', () => {
    const antes = 'class Uno extends Base {}',
      ahora = 'class Dos extends Base {}\nclass Otra {}';
    const bloques = bloquesDeDiff(
      calcularDiff(antes, ahora).filas,
      colorear(antes, 'java').lineas,
      colorear(ahora, 'java').lineas,
    );
    const todas = bloques.flatMap((bloque) => bloque.lineas);
    const conColor = (linea: LineaDeDiff, tipo: string): boolean[] =>
      linea.segmentos
        .filter((segmento) => segmento.tipo === tipo)
        .flatMap(({ trozos }) => trozos.map(({ color }) => color !== undefined));
    expect(todas.map(({ tipo }) => tipo)).toEqual(['antes', 'cambiada', 'nueva']);
    for (const pareja of todas.slice(0, 2)) {
      expect(conColor(pareja, 'encendido')).toEqual([false]);
      expect(conColor(pareja, 'apagado')).not.toContain(false);
    }
    expect(conColor(todas[2], 'encendido')).not.toContain(false);
  });

  it('en los ficheros cambiados del ejemplo está cada línea de ahora, una vez, en orden y entera', () => {
    let vistos = 0;
    for (const [ruta, { antes, ahora }] of Object.entries(ejemplo.ficheros)) {
      if (antes === null || ahora === null || antes === ahora) continue;
      const conNumero = bloquesDe(antes, ahora)
        .flatMap((bloque) => bloque.lineas)
        .filter(({ numero }) => numero !== null);
      const textos = conNumero.map(({ segmentos }) =>
        segmentos.flatMap(({ trozos }) => trozos.map(({ texto }) => texto)).join(''),
      );
      expect(textos, ruta).toEqual(partirEnLineas(ahora));
      expect(
        conNumero.map(({ numero }) => numero),
        ruta,
      ).toEqual(textos.map((_, i) => i + 1));
      vistos++;
    }
    expect(vistos).toBeGreaterThanOrEqual(20);
  });
});
