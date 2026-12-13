import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';

const spawn = vi.hoisted(() => vi.fn());

vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  spawn,
}));

const { start } = await import('./start.js');

/** Un hijo falso que no hace nada (el «servidor» arranca porque `fetch` dice 200). */
function hijoFalso() {
  return Object.assign(new EventEmitter(), {
    pid: 4242,
    unref: vi.fn(),
    kill: vi.fn(),
  });
}

describe('start (lanzamiento del servidor)', () => {
  let carpeta: string;
  let rutaSpec: string;
  let front: string;
  let stdout: MockInstance<typeof process.stdout.write>;
  let stderr: MockInstance<typeof process.stderr.write>;

  const errores = () => stderr.mock.calls.map((c) => String(c[0])).join('');
  const argumentosDelServidor = (): string[] =>
    (spawn.mock.calls[0] as [string, string[]])[1].slice(1);

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-start-'));
    rutaSpec = join(carpeta, 'spec.json');
    front = join(carpeta, 'front');
    await writeFile(rutaSpec, '{}');
    await mkdir(front);
    await writeFile(join(front, 'index.html'), '<html></html>');
    spawn.mockImplementation(() => hijoFalso());
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('ok', { status: 200 })),
    );
    stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    spawn.mockReset();
    await rm(carpeta, { recursive: true, force: true });
  });

  it('sin panel, sin front y sin token: solo --spec y --port, y no consulta herdr', async () => {
    expect(await start({ spec: rutaSpec, port: '45678', front })).toBe(0);

    expect(spawn).toHaveBeenCalledTimes(1);
    expect(argumentosDelServidor()).toEqual([
      '--spec',
      rutaSpec,
      '--port',
      '45678',
      '--front',
      front,
    ]);
    // Solo se lanza el servidor: ninguna otra llamada a un proceso (herdr).
    expect(spawn.mock.calls[0]?.[0]).toBe(process.execPath);
  });

  it('reenvía --panel, --front (absoluta) y --token tal como se dan', async () => {
    const codigo = await start({
      spec: rutaSpec,
      panel: 'w1:p1',
      port: '45679',
      front,
      token: 'mi-token',
    });

    expect(codigo).toBe(0);
    expect(argumentosDelServidor()).toEqual([
      '--spec',
      rutaSpec,
      '--port',
      '45679',
      '--panel',
      'w1:p1',
      '--front',
      front,
      '--token',
      'mi-token',
    ]);
  });

  it('el entorno del hijo es el del proceso, sin añadir variables HM_*', async () => {
    await start({
      spec: rutaSpec,
      panel: 'w1:p1',
      port: '45680',
      front,
      token: 't',
    });

    const opciones = (
      spawn.mock.calls[0] as [string, string[], { env: object }]
    )[2];
    expect(opciones.env).toBe(process.env);
  });

  it('escribe el estado { pid, port, url } y cuenta la URL', async () => {
    await start({ spec: rutaSpec, port: '45681', front });

    const estado = JSON.parse(
      await readFile(join(carpeta, '.human-markdown.json'), 'utf8'),
    ) as object;
    expect(estado).toEqual({
      pid: 4242,
      port: 45681,
      url: 'http://127.0.0.1:45681/',
    });
    expect(stdout).toHaveBeenCalledWith('http://127.0.0.1:45681/\n');
  });

  it('espera con GET / sin cabeceras', async () => {
    await start({ spec: rutaSpec, port: '45682', front });

    const llamada = vi.mocked(fetch).mock.calls[0];
    expect(llamada?.[0]).toBe('http://127.0.0.1:45682/');
    expect((llamada?.[1] as RequestInit | undefined)?.headers).toBeUndefined();
  });

  it('--front relativa se reenvía absoluta', async () => {
    const relativa = join('.', 'front');
    const anterior = process.cwd();
    process.chdir(carpeta);
    try {
      await start({ spec: rutaSpec, port: '45683', front: relativa });
    } finally {
      process.chdir(anterior);
    }

    expect(argumentosDelServidor()).toContain(resolve(carpeta, 'front'));
  });

  it('--front sin index.html: falla antes de lanzar nada', async () => {
    const vacia = join(carpeta, 'vacia');
    await mkdir(vacia);

    expect(await start({ spec: rutaSpec, port: '45684', front: vacia })).toBe(
      1,
    );

    expect(errores()).toContain('vacia');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('si el servidor muere al arrancar (p. ej. el panel no tiene agente) cuenta las últimas líneas del log', async () => {
    spawn.mockImplementation(() => {
      const hijo = hijoFalso();
      // El servidor escribe su motivo en el log y sale con 1.
      void writeFile(
        join(carpeta, '.human-markdown.log'),
        'El panel w9:p9 no existe o no tiene ningún agente\n',
      ).then(() => hijo.emit('exit', 1));
      return hijo;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('sin servidor');
      }),
    );

    const codigo = await start({
      spec: rutaSpec,
      panel: 'w9:p9',
      port: '45685',
      front,
    });

    expect(codigo).toBe(1);
    expect(errores()).toContain('El servidor ha terminado al arrancar');
    expect(errores()).toContain('w9:p9');
  });
});
