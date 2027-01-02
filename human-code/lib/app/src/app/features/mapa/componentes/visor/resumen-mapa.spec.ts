import ejemplo from '../../../../../../../../example/grafo.json';
import {
  crearArbol,
  FORMATO,
  type Grafo,
  type Id,
  type IdEstado,
  type Nodo,
  type Vista,
} from '../../../../../../../grafo/index.ts';
import type { ResumenMapa } from '../../../../shared/common/barra-estado/resumen-mapa';
import { estadoDeMapa, estadoVisorAlEmpezar } from './estado-mapa';
import { resumenDeMapa } from './resumen-mapa';
import { FILTROS_AL_ABRIR, type EstadoVisor, type Filtros } from './tipos';

const TODOS: IdEstado[] = ['nuevo', 'cambiado', 'receta', 'igual', 'borrado'];

const carpeta = (id: Id, padre: Id | null, en: Nodo['en'] = 'ambas'): Nodo => ({
  id,
  padre,
  nombre: id,
  en,
  clase: 'carpeta',
});
const pieza = (id: Id, padre: Id, estado: IdEstado, mas: number, menos: number): Nodo => ({
  id,
  padre,
  nombre: id,
  en: estado === 'nuevo' ? 'ahora' : estado === 'borrado' ? 'antes' : 'ambas',
  clase: 'fichero',
  tipo: 'clase',
  estado,
  lineas: { mas, menos },
  ficheros: [],
  tests: [],
});

const VISTA: Vista = {
  id: 'vista',
  nombre: 'Una vista',
  grupo: 'arquitectura',
  abiertas: ['api', 'api/nueva'],
  visibles: ['api/nueva/alta', 'api/servicio'],
  flechas: [],
  pasos: [
    { de: null, a: 'api/nueva/alta', frase: 'Empieza aquí' },
    { de: 'api/nueva/alta', a: 'api/servicio', frase: 'Llama al servicio' },
  ],
};

/** Una raíz. `api/nueva` solo existe después; `api/vieja`, solo antes; las líneas suman distinto en cada combinación. */
const PEQUENO: Grafo = {
  formato: FORMATO,
  comparacion: { titulo: 'Una rama', base: 'develop', actual: 'rama' },
  estados: TODOS.map((id) => ({ id, nombre: id, color: '#00aa00' })),
  tipos: [{ id: 'clase', nombre: 'Clase' }],
  nodos: [
    carpeta('api', null),
    pieza('api/servicio', 'api', 'cambiado', 1, 2),
    pieza('api/igual', 'api', 'igual', 0, 0),
    carpeta('api/nueva', 'api', 'ahora'),
    pieza('api/nueva/alta', 'api/nueva', 'nuevo', 10, 0),
    carpeta('api/vieja', 'api', 'antes'),
    pieza('api/vieja/baja', 'api/vieja', 'borrado', 0, 100),
    pieza('api/vieja/otra', 'api/vieja', 'borrado', 0, 1000),
  ],
  relaciones: [],
  ficheros: {},
  pantallas: [],
  vistas: [VISTA],
  avisos: [],
  fuera: [],
};
const EJEMPLO = ejemplo as unknown as Grafo;

function resumir(
  grafo: Grafo,
  vista: Vista | null,
  cambios: Partial<Filtros> = {},
  propio: Partial<EstadoVisor> = {},
): ResumenMapa {
  const arbol = crearArbol(grafo);
  const filtros = { ...FILTROS_AL_ABRIR, ...cambios };
  const visor = { ...estadoVisorAlEmpezar(arbol, vista), ...propio };
  return resumenDeMapa(arbol, vista, filtros, estadoDeMapa(grafo, arbol, vista, filtros, visor));
}

describe('resumenDeMapa', () => {
  describe('con el ejemplo', () => {
    const listado = EJEMPLO.vistas.find(({ id }) => id === 'listado-por-paginas') as Vista;

    it('en todo el código, al abrir', () => {
      expect(resumir(EJEMPLO, null)).toEqual({
        ficheros: { seVen: 92, total: 156 },
        lineas: 12094,
        carpetas: { abiertas: 2, total: 46 },
        ocultas: 0,
        paso: null,
      });
    });

    it('en una vista, solo sus ficheros y sus carpetas', () => {
      const { ficheros, carpetas } = resumir(EJEMPLO, listado);
      expect(ficheros).toEqual({ seVen: 11, total: 156 });
      expect(carpetas).toEqual({ abiertas: new Set(listado.abiertas).size, total: 46 });
    });

    it('abrir una carpeta solo cambia las expandidas', () => {
      const alAbrir = resumir(EJEMPLO, null);
      const abiertas = ['front', 'back', 'front/api'];
      expect(resumir(EJEMPLO, null, {}, { abiertas })).toEqual({
        ...alAbrir,
        carpetas: { abiertas: 3, total: 46 },
      });
    });

    it('sin ninguna abierta, los ficheros y las líneas son los mismos', () => {
      const alAbrir = resumir(EJEMPLO, null);
      expect(resumir(EJEMPLO, null, {}, { abiertas: [] })).toEqual({
        ...alAbrir,
        carpetas: { abiertas: 0, total: 46 },
      });
    });
  });

  describe('la versión', () => {
    it('en «Después» no cuentan las borradas', () => {
      const { ficheros, lineas } = resumir(PEQUENO, null);
      expect(ficheros).toEqual({ seVen: 2, total: 3 });
      expect(lineas).toBe(13);
    });

    it('en «Antes» no cuentan las nuevas, y sí las borradas', () => {
      const { ficheros, lineas } = resumir(PEQUENO, null, { version: 'antes' });
      expect(ficheros).toEqual({ seVen: 3, total: 4 });
      expect(lineas).toBe(1103);
    });

    it('una carpeta abierta que no existe en la que se mira no cuenta, y el total es el mismo', () => {
      const propio = { abiertas: ['api', 'api/nueva'] };
      expect(resumir(PEQUENO, null, {}, propio).carpetas).toEqual({ abiertas: 2, total: 3 });
      expect(resumir(PEQUENO, null, { version: 'antes' }, propio).carpetas).toEqual({
        abiertas: 1,
        total: 3,
      });
    });
  });

  it('una carpeta abierta dentro de una cerrada no cuenta', () => {
    const abiertas = ['api/nueva'];
    expect(resumir(PEQUENO, null, {}, { abiertas }).carpetas.abiertas).toBe(0);
  });

  it('una carpeta abierta a la que un filtro deja sin nada no cuenta', () => {
    const sinNuevas = resumir(PEQUENO, VISTA, { estados: ['cambiado'] });
    expect(sinNuevas.carpetas.abiertas).toBe(1);
    expect(sinNuevas.ficheros).toEqual({ seVen: 1, total: 3 });
  });

  it('ocultas son las marcadas que existen, no las de dentro', () => {
    const { ocultas, ficheros } = resumir(PEQUENO, null, {
      carpetasOcultas: ['api', 'otra/rama', 'api/servicio'],
    });
    expect(ocultas).toBe(1);
    expect(ficheros.seVen).toBe(0);
  });

  describe('el paso', () => {
    it('con uno marcado, el número de su rótulo y su frase', () => {
      const { paso } = resumir(PEQUENO, VISTA, {}, { pasoActual: 1 });
      expect(paso).toEqual({ numero: 2, frase: 'Llama al servicio' });
    });

    it('si otro filtro quita uno de antes, conserva su número', () => {
      const filtros = { carpetasOcultas: ['api/nueva'] };
      expect(resumir(PEQUENO, VISTA, filtros, { pasoActual: 1 }).paso?.numero).toBe(2);
    });

    it('si un filtro quita su destino, no sale', () => {
      const filtros = { carpetasOcultas: ['api/nueva'] };
      expect(resumir(PEQUENO, VISTA, filtros, { pasoActual: 0 }).paso).toBeNull();
    });
  });
});
