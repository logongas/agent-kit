import { Pendiente } from '../../../core/spec/modelo';
import { askDePendiente, nombreDePendiente, tituloCheckPendiente } from './pendiente-comun';

const supuesto: Pendiente = { id: 'S-01', tipo: 'S', texto: 'Solo euros' };
const pregunta: Pendiente = { id: 'Q-01', tipo: 'Q', texto: '¿Hay límite?' };

describe('pendiente-comun', () => {
  it('nombra el supuesto y la pregunta', () => {
    expect([supuesto, pregunta].map(nombreDePendiente)).toEqual(['supuesto', 'pregunta abierta']);
    expect([supuesto, pregunta].map(askDePendiente)).toEqual(['supuesto S-01', 'pregunta abierta Q-01']);
  });

  it('el título del check dice cómo se marca o que ya se ha enviado', () => {
    expect(tituloCheckPendiente(supuesto, false)).toBe('Se marca solo al confirmar o corregir');
    expect(tituloCheckPendiente(pregunta, false)).toBe('Se marca solo al enviar la respuesta');
    expect(tituloCheckPendiente(supuesto, true)).toBe('Enviado a Claude. Lo ya enviado no se deshace.');
    expect(tituloCheckPendiente(pregunta, true)).toBe('Enviado a Claude. Lo ya enviado no se deshace.');
  });
});
