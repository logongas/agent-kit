import { ConflictException } from '@nestjs/common';
import { MENSAJE_SIN_PANEL, panelRequerido } from './panel-requerido.js';

describe('panelRequerido', () => {
  it('devuelve el panel de la configuración', () => {
    expect(panelRequerido({ panel: 'w1:p1' })).toBe('w1:p1');
  });

  it('sin panel lanza un 409 con el mensaje del servidor arrancado sin --panel', () => {
    let error: unknown;
    try {
      panelRequerido({ panel: null });
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getStatus()).toBe(409);
    expect((error as ConflictException).message).toBe(MENSAJE_SIN_PANEL);
    expect(MENSAJE_SIN_PANEL).toBe(
      'El servidor se arrancó sin --panel: no hay agente al que mandar peticiones',
    );
  });
});
