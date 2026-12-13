import { colorProgreso } from './progreso-color';

describe('colorProgreso', () => {
  it('da el rojo (matiz 0) sin nada hecho', () => {
    expect(colorProgreso(0, 12)).toEqual({ trazo: 'hsl(0 75% 42%)', pista: 'hsl(0 70% 90%)' });
  });

  it('da matiz 40 con un tercio hecho', () => {
    expect(colorProgreso(1, 3)).toEqual({ trazo: 'hsl(40 75% 42%)', pista: 'hsl(40 70% 90%)' });
  });

  it('da matiz 80 con dos tercios hechos', () => {
    expect(colorProgreso(2, 3)).toEqual({ trazo: 'hsl(80 75% 42%)', pista: 'hsl(80 70% 90%)' });
  });

  it('da el verde (matiz 120) con todo hecho', () => {
    expect(colorProgreso(12, 12)).toEqual({ trazo: 'hsl(120 75% 42%)', pista: 'hsl(120 70% 90%)' });
  });

  it('redondea el matiz', () => {
    // 120 * 1/7 = 17,14
    expect(colorProgreso(1, 7).trazo).toBe('hsl(17 75% 42%)');
  });

  it('el matiz crece con el valor', () => {
    const matiz = (v: number) => Number(/hsl\((\d+)/.exec(colorProgreso(v, 10).trazo)![1]);
    const matices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(matiz);
    for (let i = 1; i < matices.length; i++) expect(matices[i]).toBeGreaterThan(matices[i - 1]);
  });

  it('con total 0 da el rojo y no hay NaN', () => {
    const color = colorProgreso(0, 0);
    expect(color.trazo).toBe('hsl(0 75% 42%)');
    expect(color.trazo).not.toContain('NaN');
    expect(colorProgreso(5, 0).trazo).toBe('hsl(0 75% 42%)');
  });

  it('limita el matiz si el valor se sale del rango', () => {
    expect(colorProgreso(20, 10).trazo).toBe('hsl(120 75% 42%)');
    expect(colorProgreso(-3, 10).trazo).toBe('hsl(0 75% 42%)');
  });
});
