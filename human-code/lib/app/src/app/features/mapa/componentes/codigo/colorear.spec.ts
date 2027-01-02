import ejemplo from '../../../../../../../../example/grafo.json';
import { colorear, type Linea } from './colorear';

const textoDe = (linea: Linea): string => linea.map(({ texto }) => texto).join('');
const textos = (lineas: readonly Linea[]): string[] => lineas.map(textoDe);

describe('colorear', () => {
  it('juntando los trozos sale el texto exacto de cada fichero del ejemplo, en las dos versiones', () => {
    let vistos = 0;
    for (const [ruta, { lenguaje, antes, ahora }] of Object.entries(ejemplo.ficheros)) {
      for (const texto of [antes, ahora]) {
        if (texto === null) continue;
        const { lineas, sinColor } = colorear(texto, lenguaje);
        expect(sinColor, ruta).toBeNull();
        // Sin `expect` si va bien: con textos tan largos, tarda
        const final = texto.endsWith('\n') ? '\n' : '';
        if (textos(lineas).join('\n') + final !== texto) expect.fail(`${ruta} no sale igual`);
        vistos++;
      }
    }
    expect(vistos).toBeGreaterThan(299);
  });

  it('pone los colores de night-owl, con los comentarios más claros', () => {
    const [comentario, clase] = colorear('// hola\nclass A {}', 'java').lineas;
    expect(comentario).toEqual([{ texto: '// hola', color: '#8ea4b3', cursiva: true }]);
    expect(clase.length).toBeGreaterThan(1);
    expect(new Set(clase.map(({ color }) => color)).size).toBeGreaterThan(1);
  });

  it('un salto final no abre otra línea, los \\r\\n no salen y las líneas vacías no tienen trozos', () => {
    expect(textos(colorear('a=1\r\n\r\nb=2\r\n', 'properties').lineas)).toEqual(['a=1', '', 'b=2']);
    expect(colorear('a=1\n\nb=2', 'properties').lineas[1]).toEqual([]);
    expect(colorear('', 'java').lineas).toEqual([[]]);
  });

  describe('sale sin color, y dice por qué', () => {
    const sinColor = (texto: string, lenguaje: string): string | null => {
      const codigo = colorear(texto, lenguaje);
      if (codigo.sinColor) {
        expect(textos(codigo.lineas).join('\n') === texto).toBe(true);
        expect(codigo.lineas.flat().some(({ color }) => color)).toBe(false);
      }
      return codigo.sinColor;
    };

    it('lo que pasa de 2 MB, contando bytes y no letras', () => {
      const linea = '-- ' + 'ñ'.repeat(510);
      const justo = Array(2048).fill(linea).join('\n').slice(0, -1);
      expect(new Blob([justo]).size).toBeLessThanOrEqual(2 * 1024 * 1024);
      expect(sinColor(justo, 'sql')).toBeNull();
      expect(sinColor(justo + '\n' + linea + linea, 'sql')).toBe(
        'Sin color: el fichero pasa de 2 MB',
      );
    });

    it('lo que tiene una línea de más de 5.000 letras', () => {
      expect(sinColor('a\n' + 'b'.repeat(5000), 'java')).toBeNull();
      expect(sinColor('a\n' + 'b'.repeat(5001), 'java')).toBe(
        'Sin color: el fichero tiene una línea de más de 5.000 letras',
      );
    });

    it('lo que es de otro lenguaje, aunque se llame como algo de JavaScript', () => {
      expect(sinColor('print(1)', 'python')).toBe(
        'Sin color: no se sabe colorear el lenguaje «python»',
      );
      expect(sinColor('a', 'constructor')).toContain('«constructor»');
    });
  });
});
