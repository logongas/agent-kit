import { ArranqueConfig } from '../config/arranque.config.js';
import { AgenteController } from './agente.controller.js';

const crear = (panel: string): AgenteController =>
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
});
