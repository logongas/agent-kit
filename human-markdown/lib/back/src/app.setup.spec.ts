import type { INestApplication } from '@nestjs/common';
import { configureApp } from './app.setup.js';
import { RUTAS_FUERA_DEL_PREFIJO } from './front/front.controller.js';

describe('configureApp', () => {
  it('pone el prefijo global api, sin las rutas del front', () => {
    const setGlobalPrefix = vi.fn();
    const app = { setGlobalPrefix } as unknown as INestApplication;

    configureApp(app);

    expect(setGlobalPrefix).toHaveBeenCalledExactlyOnceWith('api', {
      exclude: RUTAS_FUERA_DEL_PREFIJO,
    });
  });
});
