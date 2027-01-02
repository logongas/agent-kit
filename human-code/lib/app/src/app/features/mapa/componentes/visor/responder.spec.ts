import { crearArbol, FORMATO, type Id, type Nodo } from '../../../../../../../grafo/index.ts';
import type { Aviso } from '../../../../../../../visualizador/index.ts';
import { responder, type Respuesta } from './responder';
import type { EstadoVisor } from './tipos';

const carpeta = (id: Id, padre: Id | null): Nodo => ({
  id,
  padre,
  nombre: id,
  en: 'ambas',
  clase: 'carpeta',
});
const pieza = (id: Id, padre: Id): Nodo => ({
  id,
  padre,
  nombre: id,
  en: 'ambas',
  clase: 'fichero',
  tipo: 'clase',
  estado: 'igual',
  lineas: { mas: 0, menos: 0 },
  ficheros: [],
  tests: [],
});

const ARBOL = crearArbol({
  formato: FORMATO,
  comparacion: { titulo: 'Una rama', base: 'develop', actual: 'rama' },
  estados: [],
  tipos: [],
  nodos: [
    carpeta('api', null),
    pieza('api/servicio', 'api'),
    pieza('api/modelo', 'api'),
    carpeta('api/util', 'api'),
    pieza('api/util/fecha', 'api/util'),
  ],
  relaciones: [],
  ficheros: {},
  pantallas: [],
  vistas: [],
  avisos: [],
  fuera: [],
});

/** Con algo en cada campo, para ver también lo que no se toca. */
const VISOR: EstadoVisor = {
  abiertas: ['api'],
  seleccionado: 'api/servicio',
  pasoActual: 1,
  bajoElRaton: 'api/servicio',
  encuadre: 'todo',
};

const tras = (aviso: Aviso, visor = VISOR): Respuesta => responder(ARBOL, visor, aviso);

describe('responder', () => {
  it('pulsar un fichero lo selecciona', () => {
    expect(tras({ accion: 'pulsar', id: 'api/modelo' })).toEqual({
      visor: { ...VISOR, seleccionado: 'api/modelo' },
    });
  });

  it('pulsar el fichero ya seleccionado abre su código, y sigue seleccionado', () => {
    expect(tras({ accion: 'pulsar', id: 'api/servicio' })).toEqual({
      visor: VISOR,
      abrirCodigo: 'api/servicio',
    });
  });

  it('pulsar una carpeta cerrada la selecciona y la abre', () => {
    expect(tras({ accion: 'pulsar', id: 'api/util' })).toEqual({
      visor: { ...VISOR, seleccionado: 'api/util', abiertas: ['api', 'api/util'] },
    });
  });

  it('pulsar una carpeta abierta solo la selecciona, también la segunda vez', () => {
    const una = tras({ accion: 'pulsar', id: 'api' });
    expect(una).toEqual({ visor: { ...VISOR, seleccionado: 'api' } });
    expect(tras({ accion: 'pulsar', id: 'api' }, una.visor)).toEqual(una);
  });

  it('pulsar el fondo quita la selección y el paso marcado', () => {
    expect(tras({ accion: 'pulsar', id: null })).toEqual({
      visor: { ...VISOR, seleccionado: null, pasoActual: null },
    });
  });

  it.each(['api/util', null])('pasar guarda lo que está bajo el ratón: %s', (id) => {
    expect(tras({ accion: 'pasar', id })).toEqual({ visor: { ...VISOR, bajoElRaton: id } });
  });

  it('abrir abre la carpeta sin seleccionarla, y una sola vez', () => {
    const una = tras({ accion: 'abrir', id: 'api/util' });
    expect(una).toEqual({ visor: { ...VISOR, abiertas: ['api', 'api/util'] } });
    expect(tras({ accion: 'abrir', id: 'api/util' }, una.visor)).toEqual(una);
  });

  it('cerrar cierra solo esa carpeta', () => {
    const abiertas = { ...VISOR, abiertas: ['api', 'api/util'] };
    expect(tras({ accion: 'cerrar', id: 'api' }, abiertas)).toEqual({
      visor: { ...VISOR, abiertas: ['api/util'] },
    });
  });

  it('esconder una carpeta pide ocultarla, y no cambia nada más', () => {
    expect(tras({ accion: 'esconder', id: 'api/util' })).toEqual({
      visor: VISOR,
      ocultarCarpeta: 'api/util',
    });
  });

  it('esconder un fichero no hace nada', () => {
    expect(tras({ accion: 'esconder', id: 'api/servicio' })).toEqual({ visor: VISOR });
  });

  it('centrar selecciona la carpeta, la abre y acerca el mapa a ella, también si ya estaba centrada', () => {
    const una = tras({ accion: 'centrar', id: 'api/util' });
    expect(una).toEqual({
      visor: {
        ...VISOR,
        seleccionado: 'api/util',
        abiertas: ['api', 'api/util'],
        encuadre: ['api/util'],
      },
      encuadrar: true,
    });
    expect(tras({ accion: 'centrar', id: 'api/util' }, una.visor)).toEqual(una);
  });

  it('pulsar una flecha no hace nada', () => {
    const aviso: Aviso = { accion: 'pulsar-flecha', de: 'api/servicio', a: 'api/modelo' };
    expect(tras(aviso)).toEqual({ visor: VISOR });
  });

  it.each([0, 2])('pulsar el paso %i lo marca y no toca la selección', (paso) => {
    expect(tras({ accion: 'pulsar-paso', paso })).toEqual({
      visor: { ...VISOR, pasoActual: paso },
    });
  });
});
