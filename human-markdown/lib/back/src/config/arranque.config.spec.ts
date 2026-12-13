import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import {
  ArranqueConfigError,
  FRONT_POR_DEFECTO,
  cargarArranqueConfig,
} from './arranque.config.js';

describe('cargarArranqueConfig', () => {
  let carpeta: string;
  let spec: string;

  beforeAll(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'hm-config-'));
    spec = join(carpeta, 'spec.json');
    writeFileSync(spec, '{}');
  });

  afterAll(() => {
    rmSync(carpeta, { recursive: true, force: true });
  });

  function mensajesDeError(argv: string[]): string[] {
    try {
      cargarArranqueConfig(argv);
    } catch (error) {
      expect(error).toBeInstanceOf(ArranqueConfigError);
      return (error as ArranqueConfigError).mensajes;
    }
    throw new Error('Se esperaba un ArranqueConfigError');
  }

  it('una configuración válida con todos los argumentos', () => {
    const config = cargarArranqueConfig([
      '--spec',
      spec,
      '--panel',
      'w1:p1',
      '--port',
      '4567',
      '--token',
      'mi-token',
      '--front',
      carpeta,
    ]);

    expect(config).toMatchObject({
      spec,
      panel: 'w1:p1',
      port: 4567,
      token: 'mi-token',
      front: carpeta,
    });
  });

  it('acepta la forma --argumento=valor', () => {
    const config = cargarArranqueConfig([
      `--spec=${spec}`,
      '--panel=w1:p1',
      '--port=4567',
    ]);

    expect(config).toMatchObject({ spec, panel: 'w1:p1', port: 4567 });
  });

  it('solo con --spec: sin panel, puerto 3000, token aleatorio y front por defecto', () => {
    const config = cargarArranqueConfig(['--spec', spec]);

    expect(config.panel).toBeNull();
    expect(config.port).toBe(3000);
    expect(config.front).toBe(FRONT_POR_DEFECTO);
    expect(config.front).toBe(
      resolve(import.meta.dirname, '..', '..', 'public', 'browser'),
    );
    expect(isAbsolute(config.front)).toBe(true);
    expect(config.token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('genera un token distinto en cada carga si falta --token', () => {
    const argv = ['--spec', spec];

    expect(cargarArranqueConfig(argv).token).not.toBe(
      cargarArranqueConfig(argv).token,
    );
  });

  it('usa el --token dado tal cual (sin espacios de los lados)', () => {
    expect(
      cargarArranqueConfig(['--spec', spec, '--token', ' abc ']).token,
    ).toBe('abc');
  });

  it('los argumentos opcionales vacíos cuentan como no puestos', () => {
    const config = cargarArranqueConfig([
      '--spec',
      spec,
      '--panel',
      '',
      '--port',
      '',
      '--token',
      '',
      '--front',
      '',
    ]);

    expect(config.panel).toBeNull();
    expect(config.port).toBe(3000);
    expect(config.token).toHaveLength(64);
    expect(config.front).toBe(FRONT_POR_DEFECTO);
  });

  it('un --panel en blanco cuenta como no puesto', () => {
    expect(
      cargarArranqueConfig(['--spec', spec, '--panel', '   ']).panel,
    ).toBeNull();
  });

  it('--front relativa se resuelve a una ruta absoluta (no hace falta que exista)', () => {
    const config = cargarArranqueConfig([
      '--spec',
      spec,
      '--front',
      'no/existe/browser',
    ]);

    expect(isAbsolute(config.front)).toBe(true);
    expect(config.front).toBe(resolve('no/existe/browser'));
  });

  it('resuelve --spec relativa a una ruta absoluta', () => {
    const relativa = join(
      carpeta,
      '..',
      carpeta.split('/').pop()!,
      'spec.json',
    );

    expect(cargarArranqueConfig(['--spec', relativa]).spec).toBe(spec);
  });

  it('falta --spec: error que la nombra', () => {
    const mensajes = mensajesDeError(['--panel', 'w1:p1']);

    expect(mensajes).toHaveLength(1);
    expect(mensajes[0]).toMatch(/^--spec: obligatoria/);
  });

  it('sin ningún argumento: solo falta --spec', () => {
    const mensajes = mensajesDeError([]);

    expect(mensajes).toHaveLength(1);
    expect(mensajes[0]).toMatch(/^--spec: obligatoria/);
  });

  it('--spec vacía: error que la nombra', () => {
    const mensajes = mensajesDeError(['--spec', '']);

    expect(mensajes).toHaveLength(1);
    expect(mensajes[0]).toMatch(/^--spec: obligatoria/);
  });

  it('spec inexistente: error con la ruta', () => {
    const inexistente = join(carpeta, 'no-existe.json');

    expect(mensajesDeError(['--spec', inexistente])).toEqual([
      `--spec: no existe el fichero ${inexistente}`,
    ]);
  });

  it('--spec que es una carpeta: error', () => {
    const mensajes = mensajesDeError(['--spec', carpeta]);

    expect(mensajes[0]).toMatch(/^--spec: no existe el fichero/);
  });

  it.each(['0', '65536', '-1', '3000.5', 'abc', '30 00'])(
    'puerto inválido %j: error que nombra --port',
    (puerto) => {
      // `--port=-1` (y no `--port -1`): parseArgs tomaría `-1` por una opción.
      const mensajes = mensajesDeError(['--spec', spec, `--port=${puerto}`]);

      expect(mensajes).toHaveLength(1);
      expect(mensajes[0]).toMatch(/^--port: /);
    },
  );

  it.each([
    ['1', 1],
    ['65535', 65535],
  ])('puerto límite %s es válido', (texto, esperado) => {
    expect(cargarArranqueConfig(['--spec', spec, '--port', texto]).port).toBe(
      esperado,
    );
  });

  it('con varios argumentos inválidos da un mensaje por argumento', () => {
    const mensajes = mensajesDeError(['--port=0', '--token=   ']);

    expect(mensajes.map((m) => m.split(':')[0]).sort()).toEqual([
      '--port',
      '--spec',
      '--token',
    ]);
  });

  it.each([
    ['un argumento desconocido', ['--spec', 'x', '--otro', 'y']],
    ['un valor suelto', ['--spec', 'x', 'suelto']],
    ['--spec sin valor', ['--spec']],
    ['una variable HM_* escrita como argumento', ['HM_SPEC=x']],
  ])('%s: ArranqueConfigError con un mensaje', (_caso, argv) => {
    const mensajes = mensajesDeError(argv);

    expect(mensajes).toHaveLength(1);
    expect(mensajes[0]).not.toBe('');
  });

  it('el argumento desconocido se nombra en el mensaje', () => {
    expect(mensajesDeError(['--spec', spec, '--otro', 'y'])[0]).toContain(
      '--otro',
    );
  });

  it('no mira las variables de entorno HM_*', () => {
    vi.stubEnv('HM_SPEC', spec);
    vi.stubEnv('HM_PANEL', 'w1:p1');
    try {
      expect(mensajesDeError([])[0]).toMatch(/^--spec: obligatoria/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('arranqueConfigDelProceso', () => {
  let carpeta: string;
  let spec: string;
  let argvOriginal: string[];

  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'hm-config-proceso-'));
    spec = join(carpeta, 'spec.json');
    writeFileSync(spec, '{}');
    argvOriginal = process.argv;
    // La carga se guarda en una variable del módulo: se importa uno nuevo cada vez.
    vi.resetModules();
  });

  afterEach(() => {
    process.argv = argvOriginal;
    rmSync(carpeta, { recursive: true, force: true });
  });

  it('lee process.argv.slice(2) y devuelve siempre el mismo objeto (mismo token)', async () => {
    process.argv = ['node', 'main.js', '--spec', spec, '--panel', 'w1:p1'];
    const { arranqueConfigDelProceso } = await import('./arranque.config.js');

    const primera = arranqueConfigDelProceso();
    const segunda = arranqueConfigDelProceso();

    expect(segunda).toBe(primera);
    expect(primera).toMatchObject({ spec, panel: 'w1:p1', port: 3000 });
    expect(primera.token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('no vuelve a leer los argumentos una vez cargada', async () => {
    process.argv = ['node', 'main.js', '--spec', spec];
    const { arranqueConfigDelProceso } = await import('./arranque.config.js');
    const primera = arranqueConfigDelProceso();

    process.argv = ['node', 'main.js'];

    expect(arranqueConfigDelProceso()).toBe(primera);
  });

  it('con argumentos no válidos lanza ArranqueConfigError', async () => {
    process.argv = ['node', 'main.js'];
    const { arranqueConfigDelProceso, ArranqueConfigError: Error_ } =
      await import('./arranque.config.js');

    expect(() => arranqueConfigDelProceso()).toThrow(Error_);
  });
});
