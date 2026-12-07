import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `main.ts` arranca el servidor nada más importarse: se importa con `NestFactory`
 * sustituido para mirar cómo se prepara la app, sin escuchar en ningún puerto.
 */

const app = vi.hoisted(() => ({
  enableShutdownHooks: vi.fn(),
  listen: vi.fn(),
  get: vi.fn(),
}));

vi.mock('@nestjs/core', () => ({
  NestFactory: { create: vi.fn(async () => app) },
}));
vi.mock('./app.module.js', () => ({ AppModule: class {} }));
vi.mock('./app.setup.js', () => ({ configureApp: vi.fn() }));
vi.mock('./config/arranque.config.js', () => {
  class ArranqueConfig {}
  class ArranqueConfigError extends Error {}
  return {
    ArranqueConfig,
    ArranqueConfigError,
    cargarArranqueConfig: () => ({ token: 'token-de-prueba' }),
  };
});

describe('main (arranque del servidor)', () => {
  beforeEach(() => {
    vi.resetModules();
    app.get.mockReturnValue({ port: 4321 });
    // El Logger de Nest escribe en stdout: se silencia.
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('activa los shutdown hooks (SIGTERM cierra la app limpiamente) antes de escuchar', async () => {
    await import('./main.js');

    expect(app.enableShutdownHooks).toHaveBeenCalledTimes(1);
    expect(app.listen).toHaveBeenCalledWith(4321, '127.0.0.1');
    expect(app.enableShutdownHooks.mock.invocationCallOrder[0]).toBeLessThan(
      app.listen.mock.invocationCallOrder[0] as number,
    );
  });
});
