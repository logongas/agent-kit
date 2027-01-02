import ejemplo from '../../../../../../../../example/grafo.json';
import type { Grafo, IdEstado, Nodo } from '../../../../../../../grafo/index.ts';
import { filasDeEstado } from './filas-de-estado';

const EJEMPLO = ejemplo as unknown as Grafo;
const cuentas = (grafo: Grafo): [IdEstado, number][] =>
  filasDeEstado(grafo).map(({ id, piezas }) => [id, piezas]);

describe('filasDeEstado', () => {
  it('cuenta las piezas de cada estado, en el orden del grafo y sin «Borrado», que no hay', () => {
    expect(cuentas(EJEMPLO)).toEqual([
      ['nuevo', 25],
      ['cambiado', 20],
      ['receta', 47],
      ['igual', 64],
    ]);
  });

  it('con una borrada, sale «Borrado»', () => {
    const borrada = { ...EJEMPLO.nodos.find((n) => n.clase === 'fichero'), estado: 'borrado' };
    const grafo = { ...EJEMPLO, nodos: [borrada as Nodo] };
    expect(cuentas(grafo).at(-1)).toEqual(['borrado', 1]);
  });

  it('los demás salen aunque no haya ninguna, y el orden es el del grafo', () => {
    const grafo = { ...EJEMPLO, nodos: [], estados: [...EJEMPLO.estados].reverse() };
    expect(cuentas(grafo)).toEqual([
      ['igual', 0],
      ['receta', 0],
      ['cambiado', 0],
      ['nuevo', 0],
    ]);
  });
});
