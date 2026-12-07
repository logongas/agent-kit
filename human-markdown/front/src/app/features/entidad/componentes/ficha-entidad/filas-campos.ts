import type { Params } from '@angular/router';

import { Entidad, Especificacion } from '../../../../core/spec/modelo';
import { plural } from '../../../../core/spec/referencias';
import { parametrosDeDetalle, rutaDeDiagrama, rutaDeEntidad, rutaDeEstados } from '../../../../core/spec/enlaces';

/** Una fila de la tabla de campos de una entidad: un campo o una relación pintada como campo. */
export interface FilaCampo {
  /** Campo o relación (minúscula inicial, plural si la cardinalidad es N). */
  nombre: string;
  /** Texto del tipo. */
  tipo: string;
  /** Modificadores unidos por « · ». */
  mods: string;
  /** Ruta si el tipo es un enlace (campo de estado a su diagrama; relación a la entidad destino). */
  tipoEnlace?: string[];
  /** Parámetros de consulta del enlace del tipo (`?entidad=Titular` al abrir el detalle dentro de un diagrama). */
  tipoParametros?: Params;
  /** Lo que se escribe en el chip del tipo cuando enlaza: «Enumerado EstadoCuenta», «Lista de Movimientos» o la entidad destino. */
  tipoTexto?: string;
  /** Notas del campo (con referencias enlazables) o, en el campo de estado, los valores del enum. */
  notas: string;
  /** Ids de las reglas del campo que no están ya en la nota. */
  reglasExtra: string[];
  relacion: boolean;
}

const minuscula = (texto: string): string => texto.charAt(0).toLowerCase() + texto.slice(1);

function modsDeRelacion(card: string): string {
  if (card === '1') return 'obligatorio';
  if (card === '0..1') return 'opcional';
  return card.replace('..N', ' o más').replace('..', ' a ');
}

/** Filas de la tabla de una entidad: primero sus campos y después sus relaciones como campos; con `diagrama` las relaciones enlazan al detalle dentro de ese diagrama. */
export function filasDeCampos(m: Especificacion, e: Entidad, diagrama: string | null): FilaCampo[] {
  const campoEstado = m.campoDeEstado(e.nombre);

  const campos = e.campos.map<FilaCampo>((c) => {
    const reglasExtra = m.reglasExtraDe(e.nombre, c).map((r) => r.id);
    if (c.nombre === campoEstado) {
      return {
        nombre: c.nombre,
        tipo: c.tipo,
        mods: c.mods.join(' · '),
        tipoEnlace: rutaDeEstados(e.nombre),
        tipoTexto: `Enumerado Estado${e.nombre}`,
        notas: c.tipo
          .slice(5, -1)
          .split(',')
          .map((x) => x.trim())
          .join(', '),
        reglasExtra,
        relacion: false,
      };
    }
    return { nombre: c.nombre, tipo: c.tipo, mods: c.mods.join(' · '), notas: c.nota, reglasExtra, relacion: false };
  });

  const relaciones = e.relaciones.map<FilaCampo>((r) => {
    const varios = /N|\.\.[2-9]/.test(r.card);
    const nombre = varios ? plural(r.destino) : r.destino;
    const tipoTexto = varios ? `Lista de ${plural(r.destino)}` : r.destino;
    return {
      nombre: minuscula(nombre),
      tipo: tipoTexto,
      mods: modsDeRelacion(r.card),
      tipoEnlace: diagrama !== null ? rutaDeDiagrama('entidades', diagrama) : rutaDeEntidad(r.destino),
      ...(diagrama !== null ? { tipoParametros: parametrosDeDetalle('entidades', r.destino) } : {}),
      tipoTexto,
      notas: '',
      reglasExtra: [],
      relacion: true,
    };
  });

  return [...campos, ...relaciones];
}
