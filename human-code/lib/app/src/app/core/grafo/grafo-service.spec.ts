import { TestBed } from '@angular/core/testing';

import { FORMATO, type Grafo } from '../../../../../grafo/index.ts';
import { GrafoService, type Lectura } from './grafo-service';

const GRAFO: Grafo = {
  formato: FORMATO,
  comparacion: { titulo: 'Una rama', base: 'develop', actual: 'rama' },
  estados: [{ id: 'nuevo', nombre: 'Nuevo', color: '#00aa00' }],
  tipos: [{ id: 'servicio', nombre: 'Servicio' }],
  nodos: [
    { id: 'back', padre: null, nombre: 'back', en: 'ambas', clase: 'carpeta' },
    {
      id: 'back/a',
      padre: 'back',
      nombre: 'a',
      en: 'ahora',
      clase: 'fichero',
      tipo: 'servicio',
      estado: 'nuevo',
      lineas: { mas: 3, menos: 0 },
      ficheros: ['back/a.java'],
      tests: [],
    },
  ],
  relaciones: [],
  ficheros: { 'back/a.java': { lenguaje: 'java', antes: null, ahora: 'class A {}' } },
  pantallas: [],
  vistas: [],
  avisos: [],
  fuera: [],
};

describe('GrafoService', () => {
  let datos: HTMLScriptElement | undefined;

  afterEach(() => {
    datos?.remove();
    datos = undefined;
  });

  function leer(texto: string): Lectura {
    datos = document.createElement('script');
    datos.id = 'datos';
    datos.type = 'application/json';
    datos.textContent = texto;
    document.body.append(datos);
    return TestBed.inject(GrafoService).lectura;
  }

  it('da el grafo y su árbol', () => {
    const lectura = leer(JSON.stringify(GRAFO));
    if (!lectura.correcta) throw new Error(lectura.mensaje);
    expect(lectura.grafo).toEqual(GRAFO);
    expect(lectura.arbol.hijos('back')).toEqual(['back/a']);
  });

  it('sin el <script> de los datos, dice que no los lleva', () => {
    expect(TestBed.inject(GrafoService).lectura).toMatchObject({
      correcta: false,
      motivo: 'sin-datos',
    });
  });

  it.each(['/*DATOS*/', '', '[]'])(
    'con «%s» en lugar de los datos, dice que no los lleva',
    (texto) => {
      expect(leer(texto)).toMatchObject({ correcta: false, motivo: 'sin-datos' });
    },
  );

  it('con otro formato, dice cuál es y cuál lee', () => {
    const lectura = leer(JSON.stringify({ ...GRAFO, formato: FORMATO + 1 }));
    expect(lectura).toMatchObject({ correcta: false, motivo: 'otro-formato' });
    expect(!lectura.correcta && lectura.mensaje).toContain(
      `formato ${FORMATO + 1} y esta página lee el ${FORMATO}`,
    );
  });

  it.each([
    ['un JSON cortado', JSON.stringify(GRAFO).slice(0, -20)],
    ['un grafo sin nodos', JSON.stringify({ ...GRAFO, nodos: undefined })],
  ])('con %s, dice que no se puede leer', (_, texto) => {
    expect(leer(texto)).toMatchObject({ correcta: false, motivo: 'ilegible' });
  });
});
