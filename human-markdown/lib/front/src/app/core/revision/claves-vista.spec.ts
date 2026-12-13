import { claveDiagrama, clavesDeDiagrama } from './claves-vista';

describe('claveDiagrama', () => {
  it('el completo es diagrama:<tipo>; uno declarado añade su nombre', () => {
    expect(claveDiagrama('entidades', { nombre: 'Todas las entidades', completo: true })).toBe('diagrama:entidades');
    expect(claveDiagrama('pantallas', { nombre: 'Consulta' })).toBe('diagrama:pantallas/Consulta');
  });
});

describe('clavesDeDiagrama', () => {
  it('entidades, completo: la del diagrama y entidad:<nombre> por cada una', () => {
    expect(clavesDeDiagrama('entidades', { nombre: 'Todas las entidades', completo: true, items: ['Cuenta', 'Movimiento'] })).toEqual([
      'diagrama:entidades',
      'entidad:Cuenta',
      'entidad:Movimiento',
    ]);
  });

  it('entidades, no completo: la del diagrama con su nombre y entidad:<nombre> por cada una', () => {
    expect(clavesDeDiagrama('entidades', { nombre: 'Núcleo', completo: false, items: ['Cuenta'] })).toEqual([
      'diagrama:entidades/Núcleo',
      'entidad:Cuenta',
    ]);
  });

  it('pantallas, completo: la del diagrama y el id de cada pantalla', () => {
    expect(clavesDeDiagrama('pantallas', { nombre: 'Todas las pantallas', completo: true, items: ['P-01', 'P-02'] })).toEqual([
      'diagrama:pantallas',
      'P-01',
      'P-02',
    ]);
  });

  it('pantallas, no completo: la del diagrama con su nombre y el id de cada pantalla', () => {
    expect(clavesDeDiagrama('pantallas', { nombre: 'Consulta', completo: false, items: ['P-02'] })).toEqual(['diagrama:pantallas/Consulta', 'P-02']);
  });

  it('sin elementos solo devuelve la clave del diagrama', () => {
    expect(clavesDeDiagrama('entidades', { nombre: 'Vacío', items: [] })).toEqual(['diagrama:entidades/Vacío']);
    expect(clavesDeDiagrama('pantallas', { nombre: 'Vacío', items: [] })).toEqual(['diagrama:pantallas/Vacío']);
  });
});
