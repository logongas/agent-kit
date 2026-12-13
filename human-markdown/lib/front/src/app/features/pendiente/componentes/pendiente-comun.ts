import { Pendiente } from '../../../core/spec/modelo';

/** Cómo se llama un supuesto o una pregunta en el `data-ask` y en lo que se envía al agente. */
export const nombreDePendiente = (p: Pendiente): string => (p.tipo === 'Q' ? 'pregunta abierta' : 'supuesto');

export const askDePendiente = (p: Pendiente): string => `${nombreDePendiente(p)} ${p.id}`;

/** El título del check automático, según se haya contestado o no. */
export function tituloCheckPendiente(p: Pendiente, enviado: boolean): string {
  if (enviado) return 'Enviado a Claude. Lo ya enviado no se deshace.';
  return p.tipo === 'Q' ? 'Se marca solo al enviar la respuesta' : 'Se marca solo al confirmar o corregir';
}
