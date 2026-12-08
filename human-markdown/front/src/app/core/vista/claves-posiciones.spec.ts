import { clavePosicionesDiagrama, clavePosicionesEstados } from './claves-posiciones';

describe('clavePosicionesDiagrama', () => {
  it('el que lo tiene todo no lleva nombre', () => {
    expect(clavePosicionesDiagrama('entidades', { nombre: 'Todas las entidades', completo: true })).toBe('diagramas-entidades');
    expect(clavePosicionesDiagrama('pantallas', { nombre: 'Todas las pantallas', completo: true })).toBe('diagramas-pantallas');
  });

  it('uno declarado lleva su nombre', () => {
    expect(clavePosicionesDiagrama('entidades', { nombre: 'Núcleo', completo: false })).toBe('diagramas-entidades/Núcleo');
    expect(clavePosicionesDiagrama('pantallas', { nombre: 'Consulta', completo: false })).toBe('diagramas-pantallas/Consulta');
  });

  it('sin `completo` se trata como declarado', () => {
    expect(clavePosicionesDiagrama('entidades', { nombre: 'Núcleo' })).toBe('diagramas-entidades/Núcleo');
  });

  it('no coincide con la clave de revisión (diagrama:<tipo>)', () => {
    expect(clavePosicionesDiagrama('entidades', { nombre: 'x', completo: true })).not.toContain('diagrama:');
  });
});

describe('clavePosicionesEstados', () => {
  it('es estados/<entidad>', () => {
    expect(clavePosicionesEstados('Cuenta')).toBe('estados/Cuenta');
  });
});
