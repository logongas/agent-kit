import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';

/**
 * `main.ts` arranca el servidor nada más importarse: se importa con `NestFactory`
 * sustituido para mirar cómo se prepara la app, sin escuchar en ningún puerto.
 */

const app = vi.hoisted(() => ({
  enableShutdownHooks: vi.fn(),
  listen: vi.fn(),
  get: vi.fn(),
}));

const arranque = vi.hoisted(() => {
  class ArranqueConfig {}
  class ArranqueConfigError extends Error {
    constructor(readonly mensajes: string[]) {
      super(mensajes.join('\n'));
    }
  }
  return {
    ArranqueConfig,
    ArranqueConfigError,
    arranqueConfigDelProceso: vi.fn(),
  };
});

const comprobarAgente = vi.hoisted(() => vi.fn());

vi.mock('@nestjs/core', () => ({
  NestFactory: { create: vi.fn(async () => app) },
}));
vi.mock('./app.module.js', () => ({ AppModule: class {} }));
vi.mock('./app.setup.js', () => ({ configureApp: vi.fn() }));
vi.mock('./config/arranque.config.js', () => arranque);
vi.mock('./peticion/comprobar-agente.js', () => ({ comprobarAgente }));

describe('main (arranque del servidor)', () => {
  let stderr: MockInstance<typeof process.stderr.write>;

  const errores = () => stderr.mock.calls.map((c) => String(c[0])).join('');

  beforeEach(() => {
    vi.resetModules();
    app.get.mockReturnValue({ port: 4321 });
    arranque.arranqueConfigDelProceso.mockReturnValue({
      token: 'token-de-prueba',
      panel: null,
    });
    comprobarAgente.mockResolvedValue(null);
    // El Logger de Nest escribe en stdout: se silencia.
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    // `process.exit` no vuelve: el mock lanza para cortar el arranque.
    vi.spyOn(process, 'exit').mockImplementation(((codigo?: number) => {
      throw new Error(`process.exit(${codigo})`);
    }) as never);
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

  it('sin panel no consulta herdr y escucha', async () => {
    await import('./main.js');

    expect(comprobarAgente).not.toHaveBeenCalled();
    expect(app.listen).toHaveBeenCalledTimes(1);
  });

  it('con panel que tiene agente: lo comprueba y escucha', async () => {
    arranque.arranqueConfigDelProceso.mockReturnValue({ panel: 'w1:p1' });

    await import('./main.js');

    expect(comprobarAgente).toHaveBeenCalledExactlyOnceWith('w1:p1');
    expect(app.listen).toHaveBeenCalledTimes(1);
  });

  it('con panel sin agente: escribe el problema en stderr, sale con 1 y no escucha', async () => {
    arranque.arranqueConfigDelProceso.mockReturnValue({ panel: 'w9:p9' });
    comprobarAgente.mockResolvedValue(
      'El panel w9:p9 no existe o no tiene ningún agente',
    );

    await expect(import('./main.js')).rejects.toThrow('process.exit(1)');

    expect(errores()).toBe(
      'El panel w9:p9 no existe o no tiene ningún agente\n',
    );
    expect(app.listen).not.toHaveBeenCalled();
  });

  it('con una configuración no válida: escribe el error en stderr, sale con 1 y no consulta herdr ni escucha', async () => {
    arranque.arranqueConfigDelProceso.mockImplementation(() => {
      throw new arranque.ArranqueConfigError(['--spec: obligatoria']);
    });

    await expect(import('./main.js')).rejects.toThrow('process.exit(1)');

    expect(errores()).toContain('--spec: obligatoria');
    expect(comprobarAgente).not.toHaveBeenCalled();
    expect(app.listen).not.toHaveBeenCalled();
  });
});
