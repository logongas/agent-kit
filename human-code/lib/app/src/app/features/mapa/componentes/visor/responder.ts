import type { Arbol, Id } from '../../../../../../../grafo/index.ts';
import type { Aviso } from '../../../../../../../visualizador/index.ts';
import type { EstadoVisor } from './tipos';

/** Lo que hay que hacer cuando el mapa avisa de algo. */
export interface Respuesta {
  /** Lo propio del visor desde ahora. Es el mismo objeto si no cambia nada. */
  readonly visor: EstadoVisor;
  /** Mover la cámara al `encuadre`, aunque ya sea ese: la persona puede haberse ido a otro sitio. */
  readonly encuadrar?: boolean;
  /** El fichero cuyo código hay que abrir. */
  readonly abrirCodigo?: Id;
  /** La carpeta que no tiene que salir más. */
  readonly ocultarCarpeta?: Id;
}

/** Qué hace cada clic en el mapa, y cada tecla, que avisa de lo mismo. */
export function responder(arbol: Arbol, visor: EstadoVisor, aviso: Aviso): Respuesta {
  switch (aviso.accion) {
    case 'pulsar': {
      const { id } = aviso;
      if (id === null) return { visor: { ...visor, seleccionado: null, pasoActual: null } };
      if (arbol.esCarpeta(id)) return { visor: abrir({ ...visor, seleccionado: id }, id) };
      // El segundo clic. El doble clic llega también así, como dos seguidos
      if (visor.seleccionado === id) return { visor, abrirCodigo: id };
      return { visor: { ...visor, seleccionado: id } };
    }
    case 'pasar':
      return { visor: { ...visor, bajoElRaton: aviso.id } };
    case 'abrir':
      return { visor: abrir(visor, aviso.id) };
    case 'cerrar':
      return { visor: { ...visor, abiertas: visor.abiertas.filter((id) => id !== aviso.id) } };
    case 'centrar': {
      const { id } = aviso;
      return {
        visor: abrir({ ...visor, seleccionado: id, encuadre: [id] }, id),
        encuadrar: true,
      };
    }
    case 'esconder':
      return arbol.esCarpeta(aviso.id) ? { visor, ocultarCarpeta: aviso.id } : { visor };
    case 'pulsar-paso':
      return { visor: { ...visor, pasoActual: aviso.paso } };
    case 'pulsar-flecha':
      return { visor };
  }
}

function abrir(visor: EstadoVisor, carpeta: Id): EstadoVisor {
  if (visor.abiertas.includes(carpeta)) return visor;
  return { ...visor, abiertas: [...visor.abiertas, carpeta] };
}
