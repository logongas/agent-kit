import { ConflictException } from '@nestjs/common';
import { ArranqueConfig } from '../config/arranque.config.js';
import { AgenteController } from './agente.controller.js';
import { MENSAJE_SIN_PANEL } from './panel-requerido.js';

const crear = (panel: string | null): AgenteController =>
  new AgenteController(
    new ArranqueConfig('/tmp/spec.json', panel, 3000, 't', '/f'),
  );

describe('AgenteController', () => {
  it('devuelve el panel de la configuración de arranque', () => {
    expect(crear('w1:p1').obtener()).toEqual({ panel: 'w1:p1' });
  });

  it('devuelve solo {panel}, sin token ni otros datos de la configuración', () => {
    expect(Object.keys(crear('w2:p3').obtener())).toEqual(['panel']);
  });

  it('sin panel (servidor arrancado sin --panel): 409 con su mensaje', () => {
    const controlador = crear(null);

    expect(() => controlador.obtener()).toThrow(ConflictException);
    expect(() => controlador.obtener()).toThrow(MENSAJE_SIN_PANEL);
  });
});
