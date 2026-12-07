import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  BANCO,
  CLI,
  MAIN,
  lanzarCli,
  matar,
  pidMuerto,
  puertoLibre,
  puertoSinServidor,
  vivo,
  type Salida,
} from './helpers/procesos.js';

/**
 * Integración del comando `stop`: `start` y `stop` se lanzan como procesos de
 * verdad (`node dist/cli.js ...`, herdr falso el primero en el PATH). Necesita
 * `npm run build` antes.
 */

const PANEL = 'panel-de-prueba';

describe('Comando stop (integración, procesos reales)', () => {
  let carpeta: string;
  let rutaSpec: string;
  let rutaEstado: string;
  /** PIDs de procesos que se han arrancado: se matan siempre al final. */
  const pids = new Set<number>();
  const hijos: ChildProcess[] = [];

  beforeAll(() => {
    if (!existsSync(CLI) || !existsSync(MAIN)) {
      throw new Error(
        `Falta ${existsSync(CLI) ? MAIN : CLI}: ejecuta npm run build antes de los tests de integración`,
      );
    }
  });

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-stop-'));
    await cp(join(BANCO, 'spec.json'), join(carpeta, 'spec.json'));
    await cp(join(BANCO, 'spec.md'), join(carpeta, 'spec.md'));
    rutaSpec = join(carpeta, 'spec.json');
    rutaEstado = join(carpeta, '.human-markdown.json');
  });

  afterEach(async () => {
    // Cualquier servidor arrancado, esté o no en el fichero de estado.
    try {
      const estado = JSON.parse(await readFile(rutaEstado, 'utf8')) as {
        pid?: unknown;
      };
      if (typeof estado.pid === 'number') pids.add(estado.pid);
    } catch {
      // Sin estado (o roto): no hay nada más que matar por aquí.
    }
    for (const hijo of hijos.splice(0)) {
      if (hijo.pid !== undefined) pids.add(hijo.pid);
    }
    for (const pid of pids) await matar(pid);
    for (const pid of pids) expect(vivo(pid)).toBe(false);
    pids.clear();
    await rm(carpeta, { recursive: true, force: true });
  });

  afterAll(() => {
    for (const pid of pids) if (vivo(pid)) process.kill(pid, 'SIGKILL');
  });

  const stop = () => lanzarCli(['stop', '--spec', rutaSpec]);

  /** Arranca con `start` y apunta el PID para matarlo al final. */
  async function arrancar(puerto: number): Promise<Salida> {
    const salida = await lanzarCli([
      'start',
      '--spec',
      rutaSpec,
      '--panel',
      PANEL,
      '--port',
      String(puerto),
    ]);
    try {
      pids.add(await pidDelEstado());
    } catch {
      // Si no hay estado, el test que sigue fallará por otra cosa.
    }
    return salida;
  }

  const pidDelEstado = async () =>
    (JSON.parse(await readFile(rutaEstado, 'utf8')) as { pid: number }).pid;

  /** Un proceso node que ignora SIGTERM y dice «listo» cuando ya lo ignora. */
  async function procesoQueIgnoraSigterm(): Promise<number> {
    const hijo = spawn(
      process.execPath,
      [
        '-e',
        "process.on('SIGTERM', () => {}); console.log('listo'); setInterval(() => {}, 1000);",
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    );
    hijos.push(hijo);
    await new Promise<void>((fin, rechazar) => {
      hijo.once('error', rechazar);
      hijo.stdout?.once('data', () => fin());
    });
    return hijo.pid as number;
  }

  describe('tras start', () => {
    it('para el servidor: el PID ya no existe, el puerto queda libre y borra el estado', async () => {
      const puerto = await puertoLibre();
      expect((await arrancar(puerto)).codigo).toBe(0);
      const pid = await pidDelEstado();
      expect(vivo(pid)).toBe(true);

      const { codigo, stdout, stderr } = await stop();

      expect(stderr).toBe('');
      expect(codigo).toBe(0);
      expect(stdout).toBe('parado\n');
      expect(vivo(pid)).toBe(false);
      await puertoSinServidor(puerto);
      expect(existsSync(rutaEstado)).toBe(false);
    }, 30_000);

    it('SIGTERM basta: no hace falta SIGKILL (no avisa en stderr y es rápido)', async () => {
      await arrancar(await puertoLibre());

      const antes = Date.now();
      const { stderr } = await stop();

      expect(stderr).not.toContain('SIGKILL');
      expect(Date.now() - antes).toBeLessThan(4_000);
    }, 30_000);

    it('no deja el .lock ni ficheros temporales: solo quedan spec.json, spec.md y el log', async () => {
      await arrancar(await puertoLibre());

      await stop();

      expect(existsSync(`${rutaSpec}.lock`)).toBe(false);
      expect((await readdir(carpeta)).sort()).toEqual([
        '.human-markdown.log',
        'spec.json',
        'spec.md',
      ]);
    }, 30_000);

    it('no toca el spec.json', async () => {
      await arrancar(await puertoLibre());
      const antes = await readFile(rutaSpec, 'utf8');

      await stop();

      expect(await readFile(rutaSpec, 'utf8')).toBe(antes);
    }, 30_000);

    it('un segundo stop: «no estaba arrancado» y 0', async () => {
      await arrancar(await puertoLibre());
      await stop();

      const { codigo, stdout, stderr } = await stop();

      expect(stderr).toBe('');
      expect(codigo).toBe(0);
      expect(stdout).toBe('no estaba arrancado\n');
    }, 30_000);

    it('después de stop se puede volver a arrancar en el mismo puerto', async () => {
      const puerto = await puertoLibre();
      await arrancar(puerto);
      await stop();

      const { codigo, stdout } = await arrancar(puerto);

      expect(codigo).toBe(0);
      expect(stdout).toBe(`http://127.0.0.1:${puerto}/\n`);
      expect(vivo(await pidDelEstado())).toBe(true);
    }, 60_000);
  });

  describe('sin servidor que parar', () => {
    it('sin estado: «no estaba arrancado», 0 y no crea nada', async () => {
      const { codigo, stdout, stderr } = await stop();

      expect(codigo).toBe(0);
      expect(stdout).toBe('no estaba arrancado\n');
      expect(stderr).toBe('');
      expect((await readdir(carpeta)).sort()).toEqual(['spec.json', 'spec.md']);
    }, 30_000);

    it('con un estado cuyo PID ya no existe: borra el fichero y sale con 0', async () => {
      await writeFile(
        rutaEstado,
        JSON.stringify({
          pid: await pidMuerto(),
          port: 1,
          url: 'http://127.0.0.1:1/',
          token: 'viejo',
        }),
      );

      const { codigo, stdout, stderr } = await stop();

      expect(stderr).toBe('');
      expect(codigo).toBe(0);
      expect(stdout).toBe('parado\n');
      expect(existsSync(rutaEstado)).toBe(false);
    }, 30_000);

    it('con un estado que no se entiende: lo borra y sale con 0', async () => {
      await writeFile(rutaEstado, 'basura');

      const { codigo } = await stop();

      expect(codigo).toBe(0);
      expect(existsSync(rutaEstado)).toBe(false);
    }, 30_000);
  });

  describe('un proceso que no termina con SIGTERM', () => {
    it('tras 5 s lo mata con SIGKILL, borra el estado y sale con 0', async () => {
      const pid = await procesoQueIgnoraSigterm();
      await writeFile(
        rutaEstado,
        JSON.stringify({
          pid,
          port: 1,
          url: 'http://127.0.0.1:1/',
          token: 'x',
        }),
      );

      const antes = Date.now();
      const { codigo, stdout, stderr } = await stop();

      expect(Date.now() - antes).toBeGreaterThanOrEqual(5_000);
      expect(codigo).toBe(0);
      expect(stdout).toBe('parado\n');
      expect(stderr).toContain('SIGKILL');
      expect(vivo(pid)).toBe(false);
      expect(existsSync(rutaEstado)).toBe(false);
    }, 30_000);
  });

  describe('uso', () => {
    it('sin --spec: error, uso y 1', async () => {
      const { codigo, stdout, stderr } = await lanzarCli(['stop']);

      expect(codigo).toBe(1);
      expect(stdout).toBe('');
      expect(stderr).toContain('--spec');
      expect(stderr).toContain('Uso:');
    }, 30_000);
  });
});
