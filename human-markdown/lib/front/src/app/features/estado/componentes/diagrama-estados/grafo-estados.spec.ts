import { Estados } from '../../../../core/spec/modelo';
import { estadosDe, FIN, grafoDeEstados, INICIO, nodoDeEstado, partirEtiqueta } from './grafo-estados';

const estados = (trans: [string, string, string?, string?][]): Estados => ({
  entidad: 'Cuenta',
  trans: trans.map(([from, to, label = '', guard = '']) => ({ from, to, label, guard })),
  raw: null,
});

describe('nodoDeEstado', () => {
  it('un estado normal es su propio nombre', () => {
    expect(nodoDeEstado('Abierta', true)).toBe('Abierta');
    expect(nodoDeEstado('Cerrada', false)).toBe('Cerrada');
  });

  it('«[*]» como origen es el inicio', () => {
    expect(nodoDeEstado('[*]', true)).toBe(INICIO);
  });

  it('«[*]» como destino es el fin', () => {
    expect(nodoDeEstado('[*]', false)).toBe(FIN);
  });

  it('inicio y fin son ids distintos', () => {
    expect(INICIO).not.toBe(FIN);
  });
});

describe('estadosDe', () => {
  it('los estados distintos, en el orden en que aparecen, sin «[*]»', () => {
    const st = estados([
      ['[*]', 'Abierta'],
      ['Abierta', 'Cerrada'],
      ['Abierta', 'Bloqueada'],
      ['Cerrada', '[*]'],
    ]);
    expect(estadosDe(st)).toEqual(['Abierta', 'Cerrada', 'Bloqueada']);
  });

  it('sin transiciones es []', () => {
    expect(estadosDe(estados([]))).toEqual([]);
  });

  it('un estado que solo es destino también sale', () => {
    expect(estadosDe(estados([['A', 'B']]))).toEqual(['A', 'B']);
  });
});

describe('grafoDeEstados', () => {
  it('una transición normal: dos nodos y una arista', () => {
    const g = grafoDeEstados(estados([['Abierta', 'Cerrada', 'Cerrar']]));
    expect(g.nodos).toEqual([{ id: 'Abierta' }, { id: 'Cerrada' }]);
    expect(g.aristas).toEqual([{ from: 'Abierta', to: 'Cerrada', label: 'Cerrar' }]);
  });

  it('el inicio y el fin son nodos propios, solo si se usan', () => {
    const g = grafoDeEstados(
      estados([
        ['[*]', 'Abierta'],
        ['Abierta', 'Cerrada'],
        ['Cerrada', '[*]'],
      ]),
    );
    expect(g.nodos.map((n) => n.id).sort()).toEqual([FIN, INICIO, 'Abierta', 'Cerrada'].sort());
    expect(g.aristas[0]).toMatchObject({ from: INICIO, to: 'Abierta' });
    expect(g.aristas[2]).toMatchObject({ from: 'Cerrada', to: FIN });
    const sinFin = grafoDeEstados(estados([['[*]', 'A']]));
    expect(sinFin.nodos.map((n) => n.id)).toEqual([INICIO, 'A']);
  });

  it('la guarda va en la etiqueta tras un salto de línea', () => {
    const g = grafoDeEstados(estados([['A', 'B', 'Pagar', 'saldo > 0']]));
    expect(g.aristas[0].label).toBe('Pagar\nsaldo > 0');
  });

  it('una guarda sin etiqueta deja la etiqueta vacía antes del salto', () => {
    expect(grafoDeEstados(estados([['A', 'B', '', 'saldo > 0']])).aristas[0].label).toBe('\nsaldo > 0');
  });

  it('sin etiqueta ni guarda la etiqueta es vacía', () => {
    expect(grafoDeEstados(estados([['A', 'B']])).aristas[0].label).toBe('');
  });

  it('no repite nodos y conserva una arista por transición', () => {
    const g = grafoDeEstados(
      estados([
        ['A', 'B', 'ir'],
        ['B', 'A', 'volver'],
        ['A', 'B', 'otra'],
      ]),
    );
    expect(g.nodos).toHaveLength(2);
    expect(g.aristas.map((a) => a.label)).toEqual(['ir', 'volver', 'otra']);
  });

  it('sin transiciones el grafo está vacío', () => {
    expect(grafoDeEstados(estados([]))).toEqual({ nodos: [], aristas: [] });
  });
});

describe('partirEtiqueta', () => {
  it('sin salto de línea, todo es texto', () => {
    expect(partirEtiqueta('Cerrar')).toEqual({ texto: 'Cerrar', guarda: '' });
  });

  it('separa el texto de la guarda', () => {
    expect(partirEtiqueta('Pagar\nsaldo > 0')).toEqual({ texto: 'Pagar', guarda: 'saldo > 0' });
  });

  it('solo corta por el primer salto de línea', () => {
    expect(partirEtiqueta('a\nb\nc')).toEqual({ texto: 'a', guarda: 'b\nc' });
  });

  it('una etiqueta vacía con guarda', () => {
    expect(partirEtiqueta('\nguarda')).toEqual({ texto: '', guarda: 'guarda' });
  });

  it('es la inversa de lo que construye grafoDeEstados', () => {
    const g = grafoDeEstados(estados([['A', 'B', 'Pagar', 'saldo > 0']]));
    expect(partirEtiqueta(g.aristas[0].label!)).toEqual({ texto: 'Pagar', guarda: 'saldo > 0' });
  });

  it('una cadena vacía', () => {
    expect(partirEtiqueta('')).toEqual({ texto: '', guarda: '' });
  });
});
