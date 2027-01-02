import { type Fila, filasDe, type NodoArbol, porEncimaDe } from './filas';

const nodo = (id: string, ...hijas: NodoArbol[]): NodoArbol => ({
  id,
  nombre: id.toUpperCase(),
  hijas,
});
const ARBOL = [nodo('a', nodo('b', nodo('c')), nodo('d')), nodo('e')];

const con = (filas: ReadonlyMap<string, Fila>, que: 'marcado' | 'dentroDeMarcado'): string[] =>
  [...filas].filter(([, fila]) => fila[que]).map(([id]) => id);

describe('filasDe', () => {
  it('da todos los nodos, con su padre, su nivel y sus hijas', () => {
    const filas = filasDe(ARBOL, []);
    expect([...filas.keys()]).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(filas.get('b')).toEqual({
      nombre: 'B',
      padre: 'a',
      hijas: ['c'],
      nivel: 1,
      marcado: false,
      dentroDeMarcado: false,
    });
  });

  it('lo de dentro de uno marcado lo dice, a cualquier profundidad, sin contarse como marcado', () => {
    const filas = filasDe(ARBOL, ['a']);
    expect(con(filas, 'marcado')).toEqual(['a']);
    expect(con(filas, 'dentroDeMarcado')).toEqual(['b', 'c', 'd']);
  });

  it('uno marcado dentro de otro es las dos cosas', () => {
    const filas = filasDe(ARBOL, ['a', 'b']);
    expect(con(filas, 'marcado')).toEqual(['a', 'b']);
    expect(con(filas, 'dentroDeMarcado')).toEqual(['b', 'c', 'd']);
  });

  it('un marcado que no está en el árbol no cuenta', () => {
    expect(con(filasDe(ARBOL, ['otro']), 'marcado')).toEqual([]);
  });
});

describe('porEncimaDe', () => {
  const filas = filasDe(ARBOL, []);

  it('da los de encima, empezando por el de arriba', () => {
    expect(porEncimaDe(filas, 'c')).toEqual(['a', 'b']);
  });

  it('no da ninguno si es de los de arriba o no existe', () => {
    expect(porEncimaDe(filas, 'a')).toEqual([]);
    expect(porEncimaDe(filas, 'otro')).toEqual([]);
  });
});
