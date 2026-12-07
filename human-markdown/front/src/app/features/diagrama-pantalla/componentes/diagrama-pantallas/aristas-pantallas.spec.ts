import { Affordance, Pantalla } from '../../../../core/spec/modelo';
import { aristasDePantallas } from './aristas-pantallas';

const pantalla = (id: string, affs: [string, string | null][] = []): Pantalla => ({
  id,
  tipo: 'P',
  nombre: id,
  dialogo: null,
  sistema: null,
  datos: [],
  filas: [],
  filasComunes: [],
  pestanas: [],
  ui: [],
  acciones: [],
  affs: affs.map(([nombre, destino]): Affordance => ({ nombre, campo: false, extra: '', destino })),
  conBoceto: true,
  raw: null,
});

describe('aristasDePantallas', () => {
  it('un botón con destino da una arista con su nombre como etiqueta', () => {
    expect(aristasDePantallas([pantalla('P-01', [['Abrir', 'P-02']]), pantalla('P-02')], ['P-01', 'P-02'])).toEqual([
      { from: 'P-01', to: 'P-02', label: 'Abrir' },
    ]);
  });

  it('ida y vuelta se funden en una arista de dos puntas', () => {
    const a = aristasDePantallas(
      [pantalla('P-01', [['Abrir', 'P-02']]), pantalla('P-02', [['Volver', 'P-01']])],
      ['P-01', 'P-02'],
    );
    expect(a).toEqual([{ from: 'P-01', to: 'P-02', label: 'Abrir', both: true, labelBack: 'Volver' }]);
  });

  it('la fusión no depende del orden de las pantallas', () => {
    const a = aristasDePantallas(
      [pantalla('P-02', [['Volver', 'P-01']]), pantalla('P-01', [['Abrir', 'P-02']])],
      ['P-01', 'P-02'],
    );
    expect(a).toEqual([{ from: 'P-02', to: 'P-01', label: 'Volver', both: true, labelBack: 'Abrir' }]);
  });

  it('un destino fuera de items se ignora', () => {
    expect(aristasDePantallas([pantalla('P-01', [['Abrir', 'P-02']]), pantalla('P-02')], ['P-01'])).toEqual([]);
  });

  it('una pantalla que no está en items no aporta aristas', () => {
    expect(aristasDePantallas([pantalla('P-01', [['Abrir', 'P-02']]), pantalla('P-02')], ['P-02'])).toEqual([]);
  });

  it('una affordance sin destino se ignora', () => {
    expect(aristasDePantallas([pantalla('P-01', [['Guardar', null], ['Texto', null]])], ['P-01'])).toEqual([]);
  });

  it('dos botones al mismo destino con distinto nombre dan dos aristas', () => {
    const a = aristasDePantallas([pantalla('P-01', [['Abrir', 'P-02'], ['Ver', 'P-02']]), pantalla('P-02')], ['P-01', 'P-02']);
    expect(a.map((x) => x.label)).toEqual(['Abrir', 'Ver']);
  });

  it('dos botones iguales al mismo destino dan una sola arista', () => {
    const a = aristasDePantallas([pantalla('P-01', [['Abrir', 'P-02'], ['Abrir', 'P-02']]), pantalla('P-02')], ['P-01', 'P-02']);
    expect(a).toEqual([{ from: 'P-01', to: 'P-02', label: 'Abrir' }]);
  });

  it('una arista ya fundida no se vuelve a fundir con una tercera', () => {
    const a = aristasDePantallas(
      [pantalla('P-01', [['Abrir', 'P-02']]), pantalla('P-02', [['Volver', 'P-01'], ['Atrás', 'P-01']])],
      ['P-01', 'P-02'],
    );
    expect(a).toHaveLength(2);
    expect(a[0]).toMatchObject({ both: true, labelBack: 'Volver' });
    expect(a[1]).toEqual({ from: 'P-02', to: 'P-01', label: 'Atrás' });
  });

  it('una pantalla que lleva a sí misma da una arista', () => {
    expect(aristasDePantallas([pantalla('P-01', [['Recargar', 'P-01']])], ['P-01'])).toEqual([{ from: 'P-01', to: 'P-01', label: 'Recargar' }]);
  });

  it('cadena de tres pantallas: una arista por salto', () => {
    const a = aristasDePantallas(
      [pantalla('P-01', [['Siguiente', 'P-02']]), pantalla('P-02', [['Siguiente', 'P-03']]), pantalla('P-03')],
      ['P-01', 'P-02', 'P-03'],
    );
    expect(a.map((x) => `${x.from}>${x.to}`)).toEqual(['P-01>P-02', 'P-02>P-03']);
    expect(a.some((x) => x.both)).toBe(false);
  });

  it('sin pantallas o sin items no hay aristas', () => {
    expect(aristasDePantallas([], ['P-01'])).toEqual([]);
    expect(aristasDePantallas([pantalla('P-01', [['A', 'P-02']])], [])).toEqual([]);
  });
});
