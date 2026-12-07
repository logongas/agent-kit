import { resumenDeEstados } from './resumen-estados';

const t = (from: string, to: string) => ({ from, to });

describe('resumenDeEstados', () => {
  it('cuenta los estados distintos y los cambios', () => {
    expect(resumenDeEstados({ trans: [t('[*]', 'ABIERTA'), t('ABIERTA', 'CERRADA'), t('CERRADA', '[*]')] })).toBe('2 estados · 3 cambios');
  });

  it('no cuenta «[*]» como estado', () => {
    expect(resumenDeEstados({ trans: [t('[*]', 'A'), t('A', '[*]')] })).toBe('1 estado · 2 cambios');
  });

  it('cuenta una vez un estado repetido', () => {
    expect(resumenDeEstados({ trans: [t('A', 'B'), t('B', 'A'), t('A', 'B')] })).toBe('2 estados · 3 cambios');
  });

  it('usa el singular con un estado y un cambio', () => {
    expect(resumenDeEstados({ trans: [t('[*]', 'ACTIVO')] })).toBe('1 estado · 1 cambio');
  });

  it('una transición de un estado a sí mismo cuenta un estado', () => {
    expect(resumenDeEstados({ trans: [t('A', 'A')] })).toBe('1 estado · 1 cambio');
  });

  it('sin transiciones usa el plural con cero', () => {
    expect(resumenDeEstados({ trans: [] })).toBe('0 estados · 0 cambios');
  });

  it('cuenta cuatro estados y seis cambios', () => {
    const trans = [t('[*]', 'A'), t('A', 'B'), t('B', 'C'), t('C', 'D'), t('D', 'A'), t('D', '[*]')];
    expect(resumenDeEstados({ trans })).toBe('4 estados · 6 cambios');
  });
});
