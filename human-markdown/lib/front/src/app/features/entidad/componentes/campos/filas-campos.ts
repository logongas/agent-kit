import { Campo, Entidad, Especificacion, Regla } from '../../../../core/spec/modelo';
import { plural } from '../../../../core/spec/referencias';
import { rutaDeEstados } from '../../../../core/spec/enlaces';

/** Una fila de la tabla de campos de una entidad: un campo o una relación pintada como campo. */
export interface FilaCampo {
  /** Campo o relación (minúscula inicial, plural si la cardinalidad es N). */
  nombre: string;
  /** Texto del tipo. */
  tipo: string;
  /** Solo en las relaciones: lo que dice «Cuántos» (obligatorio, opcional, «0 o más»...). Vacío en un campo. */
  mods: string;
  /** Ruta del diagrama de estados, solo en el campo de estado. */
  tipoEnlace?: string[];
  /** La entidad destino de una relación (si existe): su chip es el tipo. */
  destino?: Entidad;
  /** Lo que se escribe en el chip del tipo cuando enlaza: «Enumerado EstadoCuenta», «Lista de Movimientos» o la entidad destino. */
  tipoTexto?: string;
  /** La nota libre del campo (con referencias enlazables). */
  notas: string;
  /** Columna «Restricciones»: las condiciones de la línea del campo y, si es un enum, «Valores: A · B · C», unidos por « · ». También en un calculado: es el contrato de su `CC`. */
  restricciones: string;
  /** El campo es calculado: la columna «Restricciones» empieza diciendo «Calculado», y sigue con sus restricciones. */
  calculado: boolean;
  /** Las `RES` de campo de ese campo, que salen tras las condiciones en la columna «Restricciones» (también las de un calculado). */
  reglasCampo: Regla[];
  relacion: boolean;
}

/** El `id` de la fila de un campo en la ficha de su entidad: el objetivo del flash. */
export const idDeCampo = (entidad: string, campo: string): string => `campo:${entidad}.${campo}`;

const minuscula = (texto: string): string => texto.charAt(0).toLowerCase() + texto.slice(1);

function modsDeRelacion(card: string): string {
  if (card === '1') return 'obligatorio';
  if (card === '0..1') return 'opcional';
  return card.replace('..N', ' o más').replace('..', ' a ');
}

/** Filas de la tabla de una entidad: primero sus campos (o los `listados`) y después sus relaciones como campos. */
export function filasDeCampos(m: Especificacion, e: Entidad, listados: readonly Campo[] = e.campos): FilaCampo[] {
  const campoEstado = m.campoDeEstado(e.nombre);

  const campos = listados.map<FilaCampo>((c) => {
    const valores = c.tipo.startsWith('enum(')
      ? `Valores: ${c.tipo
          .slice(5, -1)
          .split(',')
          .map((x) => x.trim())
          .join(' · ')}`
      : '';
    const base: FilaCampo = {
      nombre: c.nombre,
      // Un enum es solo «enum» en el chip: sus valores salen en la columna «Restricciones».
      tipo: valores ? 'enum' : c.tipo,
      mods: '',
      notas: c.nota,
      restricciones: [...(c.raw.condiciones ?? []), valores].filter(Boolean).join(' · '),
      calculado: c.calculado,
      reglasCampo: m.restriccionesDeCampo(e.nombre, c.nombre),
      relacion: false,
    };
    if (c.nombre === campoEstado) {
      return { ...base, tipoEnlace: rutaDeEstados(e.nombre), tipoTexto: `Enumerado Estado${e.nombre}` };
    }
    return base;
  });

  const relaciones = e.relaciones.map<FilaCampo>((r) => {
    const varios = /N|\.\.[2-9]/.test(r.card);
    const nombre = varios ? plural(r.destino) : r.destino;
    const tipoTexto = varios ? `Lista de ${plural(r.destino)}` : r.destino;
    return {
      nombre: minuscula(nombre),
      tipo: tipoTexto,
      mods: modsDeRelacion(r.card),
      destino: m.entidad(r.destino),
      tipoTexto,
      notas: '',
      restricciones: '',
      calculado: false,
      reglasCampo: [],
      relacion: true,
    };
  });

  return [...campos, ...relaciones];
}
