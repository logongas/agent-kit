import ejemplo from '../../../../../../../../example/grafo.json';
import {
  crearArbol,
  FORMATO,
  type Grafo,
  type Id,
  type IdEstado,
  type Nodo,
  type Pieza,
  type Relacion,
  type Vista,
} from '../../../../../../../grafo/index.ts';
import { estadoDeMapa, estadoVisorAlEmpezar } from './estado-mapa';
import { fundir, grafoQueSeVe, implementacionesDe, sustitutasDe } from './fundir';
import { resumenDeMapa } from './resumen-mapa';
import { FILTROS_AL_ABRIR } from './tipos';

const EJEMPLO = ejemplo as unknown as Grafo;
const TODOS: IdEstado[] = ['nuevo', 'cambiado', 'receta', 'igual', 'borrado'];

const EN: Record<IdEstado, Nodo['en']> = {
  nuevo: 'ahora',
  receta: 'ahora',
  cambiado: 'ambas',
  igual: 'ambas',
  borrado: 'antes',
};
const pieza = (id: Id, estado: IdEstado = 'igual', cambios: Partial<Pieza> = {}): Pieza => ({
  id,
  padre: id.split('/').slice(0, -1).join('/') || null,
  nombre: id,
  en: EN[estado],
  clase: 'fichero',
  tipo: 'clase',
  estado,
  lineas: { mas: 0, menos: 0 },
  ficheros: [`${id}.java`],
  tests: [],
  ...cambios,
});
const relacion = (de: Id, a: Id, cambios: Partial<Relacion> = {}): Relacion => ({
  de,
  a,
  clase: 'usa',
  flujo: 'directo',
  en: 'ambas',
  ...cambios,
});
const implementa = (de: Id, a: Id): Relacion =>
  relacion(de, a, { clase: 'implementa', flujo: 'inverso' });
const vista = (cambios: Partial<Vista>): Vista => ({
  id: 'vista',
  nombre: 'Una vista',
  grupo: 'arquitectura',
  abiertas: [],
  visibles: [],
  flechas: [],
  pasos: [],
  ...cambios,
});

/** Las carpetas salen de los `id` de las piezas. */
function grafoCon(
  piezas: Pieza[],
  relaciones: Relacion[] = [],
  cambios: Partial<Grafo> = {},
): Grafo {
  const carpetas = new Set(
    piezas.flatMap(({ id }) => {
      const tramos = id.split('/').slice(0, -1);
      return tramos.map((_, k) => tramos.slice(0, k + 1).join('/'));
    }),
  );
  return {
    formato: FORMATO,
    comparacion: { titulo: 'Una rama', base: 'develop', actual: 'rama' },
    estados: TODOS.map((id) => ({ id, nombre: id, color: '#00aa00' })),
    tipos: [{ id: 'clase', nombre: 'Clase' }],
    nodos: [
      ...[...carpetas].map((id): Nodo => ({
        id,
        padre: id.split('/').slice(0, -1).join('/') || null,
        nombre: id,
        en: 'ambas',
        clase: 'carpeta',
      })),
      ...piezas,
    ],
    relaciones,
    ficheros: {},
    pantallas: [],
    vistas: [],
    avisos: [],
    fuera: [],
    ...cambios,
  };
}

const ids = ({ nodos }: Grafo): Id[] => nodos.map(({ id }) => id);
const piezasDe = ({ nodos }: Grafo): Pieza[] => nodos.filter((n) => n.clase === 'fichero');
const piezaDe = (grafo: Grafo, id: Id): Pieza => crearArbol(grafo).pieza(id);
const vistaDe = ({ vistas }: Grafo, id: string): Vista =>
  vistas.find((v) => v.id === id) ?? expect.fail(`No hay ninguna vista «${id}»`);

/** La interfaz `a/I`, con una implementación por cada uno de los demás estados. */
function fundirEstados(interfaz: IdEstado, ...estados: IdEstado[]): Pieza {
  const clases = estados.map((estado, k) => pieza(`a/impl/C${k}`, estado));
  const grafo = grafoCon(
    [pieza('a/I', interfaz), ...clases],
    clases.map(({ id }) => implementa(id, 'a/I')),
  );
  return piezaDe(fundir(grafo), 'a/I');
}

describe('fundir', () => {
  describe('con el ejemplo', () => {
    const fundido = fundir(EJEMPLO);

    it('quedan las piezas, las carpetas y las relaciones que tocan, y ninguna implementación', () => {
      expect(piezasDe(fundido)).toHaveLength(138);
      expect(fundido.nodos.length - 138).toBe(43);
      expect(fundido.relaciones).toHaveLength(351);
      expect(fundido.relaciones.filter(({ clase }) => clase === 'implementa')).toEqual([]);
    });

    it('cuenta los estados de los edificios', () => {
      const cuantos = (estado: IdEstado): number =>
        piezasDe(fundido).filter((p) => p.estado === estado).length;
      expect(TODOS.map(cuantos)).toEqual([23, 20, 37, 58, 0]);
    });

    it('en todo el código se ven 80 ficheros, con las mismas líneas que por separado', () => {
      const arbol = crearArbol(fundido);
      const visor = estadoVisorAlEmpezar(arbol, null);
      const estado = estadoDeMapa(fundido, arbol, null, FILTROS_AL_ABRIR, visor);
      const resumen = resumenDeMapa(arbol, null, FILTROS_AL_ABRIR, estado);
      expect(resumen.ficheros).toEqual({ seVen: 80, total: 138 });
      expect(resumen.lineas).toBe(12094);
    });

    it('del controlador al DAO se llega con relaciones directas', () => {
      const camino = [
        'back/territorio/controller/MunicipioHttpApi',
        'back/territorio/usecase/MunicipioUseCase',
        'back/territorio/domain/service/MunicipioService',
        'back/territorio/domain/repository/MunicipioRepository',
        'back/territorio/persistence/dao/MunicipioDao',
      ];
      const arbol = crearArbol(fundido);
      camino.slice(1).forEach((a, k) => {
        const flujos = arbol.salen(camino[k]).filter((r) => r.a === a);
        expect(flujos.map(({ flujo }) => flujo)).toEqual(['directo']);
      });
    });

    it('«Listado por páginas» lleva 10 piezas y sus 9 pasos, dos en MunicipioHttpApi', () => {
      const { visibles, pasos } = vistaDe(fundido, 'listado-por-paginas');
      const original = vistaDe(EJEMPLO, 'listado-por-paginas');
      expect(visibles).toHaveLength(10);
      expect(pasos.map(({ frase }) => frase)).toEqual(original.pasos.map(({ frase }) => frase));
      expect(pasos).toHaveLength(9);
      const enLaApi = pasos.filter(({ a }) => a === 'back/territorio/controller/MunicipioHttpApi');
      expect(enLaApi).toHaveLength(2);
    });

    it('en las vistas todo existe, y se ve con las carpetas que llevan abiertas', () => {
      const arbol = crearArbol(fundido);
      expect(fundido.vistas).toHaveLength(EJEMPLO.vistas.length);
      for (const [k, { abiertas, visibles, flechas, pasos }] of fundido.vistas.entries()) {
        const puntas = [...flechas, ...pasos].flatMap(({ de, a }) => (de === null ? [a] : [de, a]));
        expect(abiertas.filter((id) => !arbol.existe(id) || !arbol.esCarpeta(id))).toEqual([]);
        expect(visibles.filter((id) => !arbol.existe(id))).toEqual([]);
        expect(puntas.filter((id) => !visibles.includes(id))).toEqual([]);
        // Las interfaces que han entrado en lugar de una implementación
        const nuevas = visibles.filter((id) => !EJEMPLO.vistas[k].visibles.includes(id));
        const cerradas = nuevas.flatMap((id) => arbol.ruta(id).slice(0, -1));
        expect(cerradas.filter((id) => !abiertas.includes(id))).toEqual([]);
      }
    });

    it('cada fichero sigue siendo de una sola pieza', () => {
      const rutas = piezasDe(fundido).flatMap(({ ficheros, tests }) => [...ficheros, ...tests]);
      expect(rutas.sort()).toEqual(Object.keys(EJEMPLO.ficheros).sort());
    });

    it('no cambia el grafo que recibe', () => {
      const copia = structuredClone(EJEMPLO);
      fundir(copia);
      expect(copia).toEqual(EJEMPLO);
    });
  });

  it('el que se ve es el original o el fundido, que se calcula una sola vez', () => {
    expect(grafoQueSeVe(EJEMPLO, true)).toBe(EJEMPLO);
    const fundido = grafoQueSeVe(EJEMPLO, false);
    expect(fundido).toEqual(fundir(EJEMPLO));
    expect(grafoQueSeVe(EJEMPLO, false)).toBe(fundido);
  });

  it('dice qué interfaz va en lugar de cada implementación', () => {
    const sustitutas = sustitutasDe(EJEMPLO);
    expect(sustitutas.size).toBe(18);
    expect(sustitutas.get('back/territorio/domain/service/impl/MunicipioServiceImpl')).toBe(
      'back/territorio/domain/service/MunicipioService',
    );
  });

  it('sin implementaciones, el grafo es el mismo', () => {
    const grafo = grafoCon(
      [pieza('a/X'), pieza('a/Y')],
      [relacion('a/X', 'a/Y'), relacion('a/Y', 'a/X', { clase: 'http', detalle: ['GET /x'] })],
      { vistas: [vista({ abiertas: ['a'], visibles: ['a/X'], rotulos: { 'a/X': 'Equis' } })] },
    );
    expect(fundir(grafo)).toEqual(grafo);
  });

  describe('las piezas', () => {
    it('la interfaz suma las líneas y se queda los ficheros y los tests de todas', () => {
      const grafo = grafoCon(
        [
          pieza('a/I', 'cambiado', { lineas: { mas: 1, menos: 2 }, tests: ['i'] }),
          pieza('a/impl/C', 'cambiado', {
            lineas: { mas: 10, menos: 20 },
            tests: ['c'],
            rutaAntes: { 'a/impl/C.java': 'a/Vieja.java' },
          }),
          pieza('a/impl/D', 'cambiado', { lineas: { mas: 100, menos: 200 } }),
        ],
        [implementa('a/impl/C', 'a/I'), implementa('a/impl/D', 'a/I')],
      );
      const fundido = fundir(grafo);
      expect(piezaDe(fundido, 'a/I')).toEqual(
        pieza('a/I', 'cambiado', {
          lineas: { mas: 111, menos: 222 },
          ficheros: ['a/I.java', 'a/impl/C.java', 'a/impl/D.java'],
          tests: ['i', 'c'],
          rutaAntes: { 'a/impl/C.java': 'a/Vieja.java' },
        }),
      );
      // `a/impl` se ha quedado vacía
      expect(ids(fundido)).toEqual(['a', 'a/I']);
    });

    it.each<[IdEstado, IdEstado[], IdEstado]>([
      ['receta', ['receta'], 'receta'],
      ['igual', ['receta'], 'receta'],
      ['igual', ['cambiado', 'receta'], 'cambiado'],
      ['cambiado', ['nuevo'], 'nuevo'],
      ['nuevo', ['igual'], 'nuevo'],
      // Con alguna borrada
      ['borrado', ['borrado', 'borrado'], 'borrado'],
      ['igual', ['igual', 'borrado'], 'cambiado'],
      ['borrado', ['igual'], 'cambiado'],
      ['receta', ['borrado'], 'receta'],
      ['cambiado', ['nuevo', 'borrado'], 'nuevo'],
    ])('una interfaz «%s» con clases %j sale «%s»', (interfaz, clases, sale) => {
      expect(fundirEstados(interfaz, ...clases).estado).toBe(sale);
    });

    it('está en las versiones de todas', () => {
      expect(fundirEstados('nuevo', 'receta').en).toBe('ahora');
      expect(fundirEstados('borrado', 'borrado').en).toBe('antes');
      expect(fundirEstados('nuevo', 'borrado').en).toBe('ambas');
      expect(fundirEstados('igual', 'nuevo').en).toBe('ambas');
    });

    it('una carpeta está en las versiones de lo que le queda dentro', () => {
      const grafo = grafoCon(
        [pieza('a/I'), pieza('a/b/C', 'igual'), pieza('a/b/Nueva', 'nuevo')],
        [implementa('a/b/C', 'a/I')],
      );
      const arbol = crearArbol(fundir(grafo));
      expect([arbol.nodo('a').en, arbol.nodo('a/b').en]).toEqual(['ambas', 'ahora']);
    });

    it('la receta es la de la interfaz o la de su clase, y apunta a una pieza que queda', () => {
      const conReceta = (de: Id): Partial<Pieza> => ({ receta: { de, parecido: 0.9 } });
      const grafo = grafoCon(
        [
          pieza('a/I', 'nuevo'),
          pieza('a/impl/C', 'receta', conReceta('a/impl/D')),
          pieza('a/J', 'receta', conReceta('a/I')),
          pieza('a/impl/D', 'receta', conReceta('a/impl/C')),
          pieza('a/K', 'cambiado'),
          pieza('a/impl/E', 'nuevo', conReceta('a/impl/C')),
          pieza('a/impl/F', 'cambiado'),
        ],
        [
          implementa('a/impl/C', 'a/I'),
          implementa('a/impl/D', 'a/J'),
          implementa('a/impl/F', 'a/K'),
        ],
      );
      const recetas = piezasDe(fundir(grafo)).map(({ id, receta }) => [id, receta?.de]);
      expect(recetas).toEqual([
        ['a/I', 'a/J'],
        ['a/J', 'a/I'],
        ['a/K', undefined],
        ['a/impl/E', 'a/I'],
      ]);
    });
  });

  describe('las relaciones', () => {
    const PIEZAS = ['a/I', 'a/impl/C', 'a/X'].map((id) => pieza(id));

    it('las de la clase pasan a la interfaz, y las que hay entre las dos se quitan', () => {
      const grafo = grafoCon(PIEZAS, [
        implementa('a/impl/C', 'a/I'),
        relacion('a/impl/C', 'a/I', { flujo: 'no' }),
        relacion('a/impl/C', 'a/X'),
        relacion('a/X', 'a/impl/C', { clase: 'abre' }),
      ]);
      expect(fundir(grafo).relaciones).toEqual([
        relacion('a/I', 'a/X'),
        relacion('a/X', 'a/I', { clase: 'abre' }),
      ]);
    });

    it('de las repetidas queda una, con sus versiones, sus detalles y el flujo que más dice', () => {
      const grafo = grafoCon(PIEZAS, [
        implementa('a/impl/C', 'a/I'),
        relacion('a/I', 'a/X', { en: 'antes', flujo: 'no' }),
        relacion('a/impl/C', 'a/X', { en: 'ahora', flujo: 'inverso' }),
        relacion('a/I', 'a/X', { clase: 'datos', en: 'ahora', detalle: ['t1', 't2'] }),
        relacion('a/impl/C', 'a/X', { clase: 'datos', en: 'ahora', detalle: ['t2', 't3'] }),
      ]);
      expect(fundir(grafo).relaciones).toEqual([
        relacion('a/I', 'a/X', { en: 'ambas', flujo: 'inverso' }),
        relacion('a/I', 'a/X', { clase: 'datos', en: 'ahora', detalle: ['t1', 't2', 't3'] }),
      ]);
    });
  });

  describe('una clase con dos interfaces', () => {
    const conDos = (una: Id, otra: Id): Grafo =>
      grafoCon(
        [
          pieza(una),
          pieza(otra),
          pieza('a/b/impl/C', 'cambiado', { lineas: { mas: 3, menos: 4 } }),
          pieza('z/X'),
        ],
        [
          implementa('a/b/impl/C', una),
          implementa('a/b/impl/C', otra),
          relacion('a/b/impl/C', 'z/X'),
        ],
        { vistas: [vista({ visibles: ['a/b/impl/C'] })] },
      );

    it('las dos heredan sus relaciones, sus líneas y su estado, sin unirse entre ellas', () => {
      const fundido = fundir(conDos('a/I', 'a/b/J'));
      expect(fundido.relaciones).toEqual([relacion('a/I', 'z/X'), relacion('a/b/J', 'z/X')]);
      for (const id of ['a/I', 'a/b/J']) {
        const { estado, lineas } = piezaDe(fundido, id);
        expect([estado, lineas]).toEqual(['cambiado', { mas: 3, menos: 4 }]);
      }
    });

    it('en las vistas la sustituye la que comparte más carpetas, que se queda su fichero', () => {
      const fundido = fundir(conDos('a/I', 'a/b/J'));
      expect(fundido.vistas[0].visibles).toEqual(['a/b/J']);
      expect(piezaDe(fundido, 'a/I').ficheros).toEqual(['a/I.java']);
      expect(piezaDe(fundido, 'a/b/J').ficheros).toEqual(['a/b/J.java', 'a/b/impl/C.java']);
    });

    it('si empatan, la primera por id, sin que importe el orden del JSON', () => {
      expect(fundir(conDos('a/b/J', 'a/b/I')).vistas[0].visibles).toEqual(['a/b/I']);
      expect(fundir(conDos('a/b/I', 'a/b/J')).vistas[0].visibles).toEqual(['a/b/I']);
    });
  });

  it('una interfaz que implementa a otra sube hasta la última', () => {
    const grafo = grafoCon(
      [
        pieza('a/I', 'igual', { lineas: { mas: 1, menos: 0 } }),
        pieza('a/J', 'igual', { lineas: { mas: 10, menos: 0 } }),
        pieza('a/C', 'nuevo', { lineas: { mas: 100, menos: 0 } }),
        pieza('a/X'),
      ],
      [implementa('a/C', 'a/J'), implementa('a/J', 'a/I'), relacion('a/X', 'a/C')],
      { vistas: [vista({ visibles: ['a/C'] })] },
    );
    const fundido = fundir(grafo);
    expect(ids(fundido)).toEqual(['a', 'a/I', 'a/X']);
    expect(piezaDe(fundido, 'a/I')).toMatchObject({ estado: 'nuevo', lineas: { mas: 111 } });
    expect(fundido.relaciones).toEqual([relacion('a/X', 'a/I')]);
    expect(fundido.vistas[0].visibles).toEqual(['a/I']);
  });

  it('las piezas de un ciclo se quedan como están, y quien implementa a una se funde en ella', () => {
    const grafo = grafoCon(
      [pieza('a/I'), pieza('a/J'), pieza('a/C')],
      [implementa('a/I', 'a/J'), implementa('a/J', 'a/I'), implementa('a/C', 'a/I')],
    );
    const fundido = fundir(grafo);
    expect(ids(fundido)).toEqual(['a', 'a/I', 'a/J']);
    expect(fundido.relaciones).toEqual([implementa('a/I', 'a/J'), implementa('a/J', 'a/I')]);
  });

  describe('las implementaciones de una pieza', () => {
    it('van por orden de id, también las de una interfaz que la implementa, y sin repetir', () => {
      const grafo = grafoCon(
        ['a/I', 'a/J', 'a/C', 'a/B', 'a/X'].map((id) => pieza(id)),
        [
          implementa('a/J', 'a/I'),
          implementa('a/C', 'a/J'),
          implementa('a/C', 'a/I'),
          implementa('a/B', 'a/I'),
          relacion('a/X', 'a/I'),
        ],
      );
      expect(implementacionesDe(grafo, 'a/I')).toEqual(['a/B', 'a/C', 'a/J']);
      expect(implementacionesDe(grafo, 'a/J')).toEqual(['a/C']);
      expect(implementacionesDe(grafo, 'a/C')).toEqual([]);
    });

    it('en un ciclo, solo son las que se funden en ella', () => {
      const grafo = grafoCon(
        [pieza('a/I'), pieza('a/J'), pieza('a/C')],
        [implementa('a/I', 'a/J'), implementa('a/J', 'a/I'), implementa('a/C', 'a/I')],
      );
      expect(implementacionesDe(grafo, 'a/I')).toEqual(['a/C']);
      expect(implementacionesDe(grafo, 'a/J')).toEqual([]);
    });

    it('en el ejemplo, las de cada interfaz fundida son las que lleva dentro', () => {
      for (const nodo of fundir(EJEMPLO).nodos) {
        if (nodo.clase !== 'fichero') continue;
        const todas = [nodo.id, ...implementacionesDe(EJEMPLO, nodo.id)];
        const lineas = EJEMPLO.nodos
          .filter((n) => n.clase === 'fichero' && todas.includes(n.id))
          .reduce((suma, n) => suma + (n as Pieza).lineas.mas, 0);
        expect(lineas).toBe(nodo.lineas.mas);
      }
    });
  });

  describe('las vistas y las pantallas', () => {
    const GRAFO = grafoCon(
      ['a/b/I', 'a/impl/C', 'z/X'].map((id) => pieza(id)),
      [implementa('a/impl/C', 'a/b/I'), relacion('z/X', 'a/impl/C')],
      {
        vistas: [
          vista({
            abiertas: ['a', 'a/impl', 'z'],
            visibles: ['a/b/I', 'a/impl/C', 'z/X'],
            flechas: [
              { de: 'z/X', a: 'a/b/I' },
              { de: 'z/X', a: 'a/impl/C' },
              { de: 'a/b/I', a: 'a/impl/C' },
            ],
            pasos: [
              { de: null, a: 'z/X', frase: 'Uno' },
              { de: 'z/X', a: 'a/b/I', frase: 'Dos' },
              { de: 'a/b/I', a: 'a/impl/C', frase: 'Tres' },
              { de: 'a/impl/C', a: 'z/X', frase: 'Cuatro', vuelta: true },
            ],
            rotulos: { 'a/b/I': 'La interfaz', 'a/impl/C': 'La clase', 'a/impl': 'Las clases' },
            comparar: {
              nombre: 'Otra',
              visibles: ['a/impl/C', 'a/b/I', 'z/X'],
              flechas: [{ de: 'z/X', a: 'a/impl/C' }],
            },
          }),
        ],
        pantallas: [
          {
            id: 'pantalla',
            nombre: 'Una pantalla',
            imagen: null,
            ancho: 10,
            alto: 10,
            raiz: ['z/X', 'a/impl/C'],
            zonas: [
              { id: 'z', x: 0, y: 0, ancho: 1, alto: 1, nodo: 'a/impl/C', accion: 'contiene' },
            ],
          },
        ],
        avisos: [{ titulo: 'Aviso', texto: 'Texto', nodos: ['a/impl', 'a/impl/C', 'z'] }],
      },
    );
    const fundido = fundir(GRAFO);

    it('la interfaz va en el lugar de la clase, sin repetir piezas ni flechas ni quitar pasos', () => {
      expect(fundido.vistas).toEqual([
        vista({
          abiertas: ['a', 'z', 'a/b'],
          visibles: ['a/b/I', 'z/X'],
          flechas: [{ de: 'z/X', a: 'a/b/I' }],
          pasos: [
            { de: null, a: 'z/X', frase: 'Uno' },
            { de: 'z/X', a: 'a/b/I', frase: 'Dos' },
            { de: 'a/b/I', a: 'a/b/I', frase: 'Tres' },
            { de: 'a/b/I', a: 'z/X', frase: 'Cuatro', vuelta: true },
          ],
          rotulos: { 'a/b/I': 'La interfaz' },
          comparar: {
            nombre: 'Otra',
            visibles: ['a/b/I', 'z/X'],
            flechas: [{ de: 'z/X', a: 'a/b/I' }],
          },
        }),
      ]);
    });

    it('sin rótulo suyo, la interfaz no se queda el de la clase', () => {
      const [original] = GRAFO.vistas;
      const sinElSuyo = { ...original, rotulos: { 'a/impl/C': 'La clase' } };
      expect(fundir({ ...GRAFO, vistas: [sinElSuyo] }).vistas[0].rotulos).toEqual({});
    });

    it('las pantallas y los avisos nombran la interfaz', () => {
      expect(fundido.pantallas[0].raiz).toEqual(['z/X', 'a/b/I']);
      expect(fundido.pantallas[0].zonas.map(({ nodo }) => nodo)).toEqual(['a/b/I']);
      expect(fundido.avisos[0].nodos).toEqual(['a/b/I', 'z']);
    });
  });
});
