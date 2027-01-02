import type { Arbol, Id, Vista } from '../../../../../../../grafo/index.ts';
import { pasarAOtroGrafo, type OtroGrafo } from './pasar-a-otro-grafo';
import type { EstadoVisor } from './tipos';

const arbolCon = (...ids: Id[]): Arbol =>
  ({
    existe: (id: Id) => ids.includes(id),
    esCarpeta: (id: Id) => ids.some((otro) => otro.startsWith(`${id}/`)),
  }) as Arbol;
const vistaCon = (...abiertas: Id[]): Vista => ({ abiertas }) as unknown as Vista;
const visor = (cambios: Partial<EstadoVisor>): EstadoVisor => ({
  abiertas: [],
  seleccionado: null,
  pasoActual: null,
  bajoElRaton: null,
  encuadre: 'todo',
  ...cambios,
});

describe('pasarAOtroGrafo', () => {
  const JUNTAS = arbolCon('api', 'api/otra', 'api/otra/Pieza', 'api/Servicio');
  const SEPARADAS = arbolCon(
    'api',
    'api/otra',
    'api/otra/Pieza',
    'api/Servicio',
    'api/impl',
    'api/impl/Clase',
  );
  const pasarA =
    (arbol: Arbol, ...seVen: Id[]) =>
    (cambios: Partial<EstadoVisor>, otro: Partial<OtroGrafo> = {}): EstadoVisor =>
      pasarAOtroGrafo(visor(cambios), {
        arbol,
        vistaDeAntes: null,
        vista: null,
        seVen,
        sustitutas: new Map([['api/impl/Clase', 'api/Servicio']]),
        ...otro,
      });
  const juntar = pasarA(JUNTAS, 'api/Servicio');
  const separar = pasarA(SEPARADAS, 'api/Servicio', 'api/impl/Clase');

  it('lo que sigue existiendo se queda igual, menos lo de debajo del ratón', () => {
    const propio = {
      abiertas: ['api'],
      seleccionado: 'api/Servicio',
      pasoActual: 3,
      encuadre: ['api'],
    };
    expect(juntar({ ...propio, bajoElRaton: 'api' })).toEqual(visor(propio));
    expect(separar({ ...propio, bajoElRaton: 'api' })).toEqual(visor(propio));
  });

  it('una implementación seleccionada pasa a su interfaz', () => {
    expect(juntar({ seleccionado: 'api/impl/Clase' }).seleccionado).toBe('api/Servicio');
  });

  it('al separar, la interfaz sigue seleccionada si se ve y, si no, lo está la implementación que se ve', () => {
    const conLaInterfaz = { seleccionado: 'api/Servicio' };
    const cual = (...seVen: Id[]) => separar(conLaInterfaz, { seVen }).seleccionado;
    expect(cual('api/Servicio', 'api/impl/Clase')).toBe('api/Servicio');
    expect(cual('api/impl/Clase')).toBe('api/impl/Clase');
    expect(cual('api/otra/Pieza')).toBe('api/Servicio');
  });

  it('una carpeta que no existe se olvida, abierta, seleccionada o centrada', () => {
    expect(
      juntar({ abiertas: ['api', 'api/impl'], seleccionado: 'api/impl', encuadre: ['api/impl'] }),
    ).toEqual(visor({ abiertas: ['api'] }));
  });

  it('al separar abre las de la vista que no existían, y no las que ha cerrado la persona', () => {
    const vistaDeAntes = vistaCon('api', 'api/otra');
    const vista = vistaCon('api', 'api/otra', 'api/impl');
    expect(separar({ abiertas: ['api'] }, { vistaDeAntes, vista }).abiertas).toEqual([
      'api',
      'api/impl',
    ]);
  });

  it('al juntar abre las que la vista necesita para enseñar la interfaz', () => {
    const vistaDeAntes = vistaCon('api', 'api/impl');
    const vista = vistaCon('api', 'api/otra');
    expect(juntar({ abiertas: ['api', 'api/impl'] }, { vistaDeAntes, vista }).abiertas).toEqual([
      'api',
      'api/otra',
    ]);
  });
});
