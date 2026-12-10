import { Entidad } from '../../../../core/spec/modelo';
import { aristasDeEntidades, multiplicidadUml } from './aristas-entidades';

const entidad = (nombre: string, relaciones: [string, string, string][] = []): Entidad => ({
  nombre,
  descripcion: '',
  campos: [],
  relaciones: relaciones.map(([verbo, card, destino]) => ({ verbo, card, destino })),
  restricciones: [],
  restriccionesCampo: [],
  calculados: [],
});

describe('multiplicidadUml', () => {
  it('0..N es *', () => {
    expect(multiplicidadUml('0..N')).toBe('*');
  });

  it('1..N es 1..*', () => {
    expect(multiplicidadUml('1..N')).toBe('1..*');
  });

  it.each(['1', '0..1', '2', '1..3', ''])('«%s» no cambia', (card) => {
    expect(multiplicidadUml(card)).toBe(card);
  });
});

describe('aristasDeEntidades', () => {
  it('una relación sin inversa: verbo solo, extremo de origen vacío y multiplicidad en el destino', () => {
    const a = aristasDeEntidades([entidad('Cuenta', [['tiene', '1', 'Titular']]), entidad('Titular')], ['Cuenta', 'Titular']);
    expect(a).toEqual([{ from: 'Cuenta', to: 'Titular', label: 'tiene', ends: { from: '', to: '1' } }]);
  });

  it('con inversa: verbos «ida / vuelta» y multiplicidad en ambos extremos', () => {
    const a = aristasDeEntidades(
      [entidad('Cuenta', [['origina', '0..N', 'Movimiento']]), entidad('Movimiento', [['pertenece a', '1', 'Cuenta']])],
      ['Cuenta', 'Movimiento'],
    );
    expect(a).toEqual([{ from: 'Cuenta', to: 'Movimiento', label: 'origina / pertenece a', ends: { from: '1', to: '*' } }]);
  });

  it('el par ida y vuelta da una sola arista (dedup), sale con la primera entidad que se recorre', () => {
    const entidades = [entidad('A', [['ve', '1', 'B']]), entidad('B', [['ve', '0..N', 'A']])];
    expect(aristasDeEntidades(entidades, ['A', 'B'])).toHaveLength(1);
    const invertido = aristasDeEntidades([...entidades].reverse(), ['A', 'B']);
    expect(invertido).toHaveLength(1);
    expect(invertido[0]).toMatchObject({ from: 'B', to: 'A' });
  });

  it('una relación cuyo destino no está en items se ignora', () => {
    const entidades = [entidad('Cuenta', [['tiene', '1', 'Titular'], ['origina', '0..N', 'Movimiento']]), entidad('Titular'), entidad('Movimiento')];
    const a = aristasDeEntidades(entidades, ['Cuenta', 'Titular']);
    expect(a.map((x) => x.to)).toEqual(['Titular']);
  });

  it('una entidad que no está en items no aporta aristas', () => {
    const entidades = [entidad('Cuenta', [['tiene', '1', 'Titular']]), entidad('Titular', [['es de', '0..N', 'Cuenta']])];
    expect(aristasDeEntidades(entidades, ['Titular'])).toEqual([]);
  });

  it('la inversa se busca aunque la segunda entidad solo esté en la lista de entidades y no en items', () => {
    const entidades = [entidad('A', [['ve', '1', 'B']]), entidad('B', [['ve', '1', 'A']])];
    expect(aristasDeEntidades(entidades, ['A'])).toEqual([]);
  });

  it('varias relaciones entre pares distintos dan una arista por par', () => {
    const entidades = [
      entidad('Cuenta', [['tiene', '1', 'Titular'], ['origina', '0..N', 'Movimiento']]),
      entidad('Titular'),
      entidad('Movimiento', [['pertenece a', '1', 'Cuenta']]),
    ];
    const a = aristasDeEntidades(entidades, ['Cuenta', 'Titular', 'Movimiento']);
    expect(a.map((x) => `${x.from}>${x.to}`)).toEqual(['Cuenta>Titular', 'Cuenta>Movimiento']);
  });

  it('una relación de una entidad consigo misma da una arista', () => {
    const a = aristasDeEntidades([entidad('Empleado', [['dirige a', '0..N', 'Empleado']])], ['Empleado']);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ from: 'Empleado', to: 'Empleado', label: 'dirige a / dirige a' });
  });

  it('sin items no hay aristas', () => {
    expect(aristasDeEntidades([entidad('A', [['ve', '1', 'B']]), entidad('B')], [])).toEqual([]);
  });
});
