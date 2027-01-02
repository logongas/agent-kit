import ejemplo from '../../../../../../../../example/grafo.json';
import type { Grafo, Pieza } from '../../../../../../../grafo/index.ts';
import { pestanasDeCodigo } from './pestanas-de-codigo';

const EJEMPLO = ejemplo as unknown as Grafo;
const SERVICIOS = 'back/territorio/domain/service';
const LISTADO = 'front/features/territorio/municipio/municipio-listado';

const fichero = (ruta: string): string => ruta.slice(ruta.lastIndexOf('/') + 1);
const pestanas = (id: string, grafo = EJEMPLO): string[][] =>
  pestanasDeCodigo(grafo, id).map(({ ruta, nombre, papel }) => [
    fichero(ruta),
    nombre,
    ...(papel ? [papel] : []),
  ]);

describe('pestanasDeCodigo', () => {
  it('una interfaz lleva la suya y después la de su implementación', () => {
    expect(pestanas(`${SERVICIOS}/MunicipioService`)).toEqual([
      ['MunicipioService.java', 'MunicipioService', 'interfaz'],
      ['MunicipioServiceImpl.java', 'MunicipioServiceImpl', 'implementación'],
    ]);
  });

  it('una implementación abierta por separado lleva solo lo suyo, sin sus tests', () => {
    expect(pestanas(`${SERVICIOS}/impl/MunicipioServiceImpl`)).toEqual([
      ['MunicipioServiceImpl.java', 'MunicipioServiceImpl'],
    ]);
  });

  it('un componente lleva una por fichero, con su nombre, en el orden del grafo y sin sus tests', () => {
    expect(pestanas(LISTADO)).toEqual([
      ['municipio-listado.ts', 'municipio-listado.ts'],
      ['municipio-listado.html', 'municipio-listado.html'],
    ]);
  });

  it('con varias implementaciones, van por orden de id', () => {
    const otra = `${SERVICIOS}/impl/ProvinciaServiceImpl`;
    const grafo: Grafo = {
      ...EJEMPLO,
      relaciones: [
        {
          de: otra,
          a: `${SERVICIOS}/MunicipioService`,
          clase: 'implementa',
          flujo: 'inverso',
          en: 'ahora',
        },
        ...EJEMPLO.relaciones,
      ],
    };
    expect(pestanas(`${SERVICIOS}/MunicipioService`, grafo).map(([, nombre]) => nombre)).toEqual([
      'MunicipioService',
      'MunicipioServiceImpl',
      'ProvinciaServiceImpl',
    ]);
  });

  it('una clase con varias interfaces sale en las dos', () => {
    for (const id of [
      'back/trabajador/TrabajadorModule',
      'back/shared/security/ComprobadorUsuario',
    ])
      expect(pestanas(id)[1]).toEqual([
        'TrabajadorModuleImpl.java',
        'TrabajadorModuleImpl',
        'implementación',
      ]);
  });

  it('solo el renombrado lleva la ruta de antes', () => {
    const grafo: Grafo = {
      ...EJEMPLO,
      nodos: EJEMPLO.nodos.map((nodo) =>
        nodo.id === LISTADO
          ? {
              ...(nodo as Pieza),
              rutaAntes: { [(nodo as Pieza).ficheros[1]]: 'viejo/listado.html' },
            }
          : nodo,
      ),
    };
    expect(pestanasDeCodigo(grafo, LISTADO).map(({ rutaAntes }) => rutaAntes)).toEqual([
      undefined,
      'viejo/listado.html',
    ]);
  });

  it('todas las piezas del ejemplo tienen alguna, y ninguna repetida', () => {
    for (const nodo of EJEMPLO.nodos) {
      if (nodo.clase !== 'fichero') continue;
      const rutas = pestanasDeCodigo(EJEMPLO, nodo.id).map(({ ruta }) => ruta);
      expect(rutas.length).toBeGreaterThan(0);
      expect(new Set(rutas).size).toBe(rutas.length);
    }
  });
});
