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
import { setTimeout as esperar } from 'node:timers/promises';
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
  MAIN,
  CLI,
  lanzarCli,
  lanzarMain,
  matar,
  ocuparPuerto,
  pidMuerto,
  puertoLibre,
  puertoSinServidor,
  vivo,
  type Entorno,
  type Salida,
} from './helpers/procesos.js';
import { leerTokenDe } from './helpers/token.js';

/**
 * Integración del comando `start`: lanza `node dist/cli.js start ...` como un
 * proceso de verdad (y el servidor que arranca es otro proceso), con el herdr
 * falso el primero en el PATH. Necesita `pnpm run build` antes.
 */

const PANEL = 'panel-de-prueba';

describe('Comando start (integración, procesos reales)', () => {
  let carpeta: string;
  let rutaSpec: string;
  let rutaEstado: string;
  let rutaLog: string;
  /** PIDs de servidores que se han arrancado: se matan siempre al final. */
  const pids = new Set<number>();
  const liberaciones: Array<() => Promise<void>> = [];

  beforeAll(() => {
    if (!existsSync(CLI) || !existsSync(MAIN)) {
      throw new Error(
        `Falta ${existsSync(CLI) ? MAIN : CLI}: ejecuta pnpm run build antes de los tests de integración`,
      );
    }
  });

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-start-'));
    await cp(join(BANCO, 'spec.json'), join(carpeta, 'spec.json'));
    await cp(join(BANCO, 'spec.md'), join(carpeta, 'spec.md'));
    rutaSpec = join(carpeta, 'spec.json');
    rutaEstado = join(carpeta, '.human-markdown.json');
    rutaLog = join(carpeta, '.human-markdown.log');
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
    for (const pid of pids) await matar(pid);
    for (const pid of pids) expect(vivo(pid)).toBe(false);
    pids.clear();
    for (const liberar of liberaciones.splice(0)) await liberar();
    await rm(carpeta, { recursive: true, force: true });
  });

  afterAll(() => {
    for (const pid of pids) if (vivo(pid)) process.kill(pid, 'SIGKILL');
  });

  const cli = lanzarCli;

  /** `start` con su panel; con `panel` a `null`, sin `--panel`. */
  const start = (
    puerto: number,
    entorno?: Entorno,
    panel: string | null = PANEL,
  ) =>
    cli(
      [
        'start',
        '--spec',
        rutaSpec,
        ...(panel === null ? [] : ['--panel', panel]),
        '--port',
        String(puerto),
      ],
      entorno,
    );

  /** Arranca bien y apunta el PID para matarlo al final. */
  async function arrancar(
    puerto: number,
    entorno?: Entorno,
    panel: string | null = PANEL,
  ): Promise<Salida> {
    const salida = await start(puerto, entorno, panel);
    try {
      const estado = JSON.parse(await readFile(rutaEstado, 'utf8')) as {
        pid: number;
      };
      pids.add(estado.pid);
    } catch {
      // Si no hay estado, el test que sigue fallará por otra cosa.
    }
    return salida;
  }

  const leerEstado = async () =>
    JSON.parse(await readFile(rutaEstado, 'utf8')) as {
      pid: number;
      port: number;
      url: string;
    };

  /** La carpeta no tiene ni estado ni log: no se escribió nada del arranque. */
  async function sinRastros() {
    expect(existsSync(rutaEstado)).toBe(false);
    expect(existsSync(rutaLog)).toBe(false);
    expect((await readdir(carpeta)).sort()).toEqual(['spec.json', 'spec.md']);
  }

  describe('arranque correcto', () => {
    it('sale con 0, imprime la URL y deja el servidor en marcha', async () => {
      const puerto = await puertoLibre();

      const { codigo, stdout, stderr } = await arrancar(puerto);

      expect(stderr).toBe('');
      expect(codigo).toBe(0);
      expect(stdout).toBe(`http://127.0.0.1:${puerto}/\n`);
      expect(vivo((await leerEstado()).pid)).toBe(true);
    }, 30_000);

    it('escribe .human-markdown.json válido: {pid, port, url}', async () => {
      const puerto = await puertoLibre();

      await arrancar(puerto);

      const texto = await readFile(rutaEstado, 'utf8');
      const estado = JSON.parse(texto) as Record<string, unknown>;
      expect(Object.keys(estado).sort()).toEqual(['pid', 'port', 'url']);
      expect(Number.isInteger(estado.pid)).toBe(true);
      expect(estado.pid).toBeGreaterThan(0);
      expect(estado.pid).not.toBe(process.pid);
      expect(vivo(estado.pid as number)).toBe(true);
      expect(estado.port).toBe(puerto);
      expect(estado.url).toBe(`http://127.0.0.1:${puerto}/`);
      expect(texto).toBe(JSON.stringify(estado, null, 2) + '\n');
    }, 30_000);

    it('no imprime el token', async () => {
      const { stdout, stderr } = await arrancar(await puertoLibre());

      const { url } = await leerEstado();
      const token = await leerTokenDe(url);
      expect(stdout).not.toContain(token);
      expect(stderr).not.toContain(token);
    }, 30_000);

    it('el PID del estado es el del servidor que escucha (main.js) y sigue vivo al acabar el CLI', async () => {
      const puerto = await puertoLibre();

      await arrancar(puerto);
      const { pid } = await leerEstado();

      const cmdline = (await readFile(`/proc/${pid}/cmdline`, 'utf8')).split(
        '\0',
      );
      expect(cmdline).toContain(MAIN);
      await esperar(300);
      expect(vivo(pid)).toBe(true);
    }, 30_000);

    it('GET /api/spec/version con X-HM-Token (y su Host) responde 200', async () => {
      const puerto = await puertoLibre();
      await arrancar(puerto);
      const { url } = await leerEstado();
      const token = await leerTokenDe(url);

      const respuesta = await fetch(`${url}api/spec/version`, {
        headers: { 'X-HM-Token': token },
      });

      expect(respuesta.status).toBe(200);
      await respuesta.arrayBuffer();
    }, 30_000);

    it('GET /api/spec/version sin token o con otro token responde 401', async () => {
      const puerto = await puertoLibre();
      await arrancar(puerto);
      const { url } = await leerEstado();

      const sinToken = await fetch(`${url}api/spec/version`);
      const otro = await fetch(`${url}api/spec/version`, {
        headers: { 'X-HM-Token': '0'.repeat(64) },
      });

      expect(sinToken.status).toBe(401);
      expect(otro.status).toBe(401);
      await sinToken.arrayBuffer();
      await otro.arrayBuffer();
    }, 30_000);

    it('sirve el front con un token de 64 hex en la meta hm-token', async () => {
      const puerto = await puertoLibre();
      await arrancar(puerto);
      const { url } = await leerEstado();

      const respuesta = await fetch(url);
      const html = await respuesta.text();

      expect(respuesta.status).toBe(200);
      expect(html).toMatch(/<meta name="hm-token" content="[0-9a-f]{64}">/);
    }, 30_000);

    it('el servidor trabaja con el spec.json de la carpeta (GET /api/spec.json)', async () => {
      const puerto = await puertoLibre();
      await arrancar(puerto);
      const { url } = await leerEstado();
      const token = await leerTokenDe(url);

      const respuesta = await fetch(`${url}api/spec.json`, {
        headers: { 'X-HM-Token': token },
      });

      expect(respuesta.status).toBe(200);
      expect(await respuesta.json()).toEqual(
        JSON.parse(await readFile(rutaSpec, 'utf8')),
      );
    }, 30_000);

    it('crea .human-markdown.log junto al spec.json', async () => {
      await arrancar(await puertoLibre());

      expect(existsSync(rutaLog)).toBe(true);
    }, 30_000);

    it('cada arranque genera un token distinto (el del meta del front)', async () => {
      await arrancar(await puertoLibre());
      const primero = await leerEstado();
      const tokenPrimero = await leerTokenDe(primero.url);
      await matar(primero.pid);
      await rm(rutaEstado);

      await arrancar(await puertoLibre());
      const segundo = await leerEstado();
      const tokenSegundo = await leerTokenDe(segundo.url);

      expect(tokenPrimero).toMatch(/^[0-9a-f]{64}$/);
      expect(tokenSegundo).toMatch(/^[0-9a-f]{64}$/);
      expect(tokenSegundo).not.toBe(tokenPrimero);
      expect(segundo.pid).not.toBe(primero.pid);
    }, 30_000);

    it('con --token fijo, el meta hm-token lleva ese token y solo ese vale', async () => {
      const puerto = await puertoLibre();
      const fijo = 'token-fijo-de-prueba';

      const salida = await cli([
        'start',
        '--spec',
        rutaSpec,
        '--panel',
        PANEL,
        '--port',
        String(puerto),
        '--token',
        fijo,
      ]);
      pids.add((await leerEstado()).pid);

      expect(salida.stderr).toBe('');
      expect(salida.codigo).toBe(0);
      const { url } = await leerEstado();
      expect(await leerTokenDe(url)).toBe(fijo);
      const bien = await fetch(`${url}api/spec/version`, {
        headers: { 'X-HM-Token': fijo },
      });
      const mal = await fetch(`${url}api/spec/version`, {
        headers: { 'X-HM-Token': '0'.repeat(64) },
      });
      expect(bien.status).toBe(200);
      expect(mal.status).toBe(401);
      await bien.arrayBuffer();
      await mal.arrayBuffer();
      expect(salida.stdout).not.toContain(fijo);
    }, 30_000);

    it('con el agente claude del herdr falso y sin tocar `agent prompt`', async () => {
      const prompt = join(carpeta, 'prompt.txt');
      await arrancar(await puertoLibre(), {
        extra: { HM_FAKE_HERDR_PROMPT_FILE: prompt },
      });

      expect(existsSync(prompt)).toBe(false);
    }, 30_000);
  });

  describe('sin --panel', () => {
    const MENSAJE =
      'El servidor se arrancó sin --panel: no hay agente al que mandar peticiones';

    it('arranca, y POST /api/Peticion y GET /api/Agente dan 409 con su mensaje', async () => {
      const puerto = await puertoLibre();

      const salida = await arrancar(puerto, undefined, null);

      expect(salida.stderr).toBe('');
      expect(salida.codigo).toBe(0);
      const { url } = await leerEstado();
      const token = await leerTokenDe(url);
      const peticion = await fetch(`${url}api/Peticion`, {
        method: 'POST',
        headers: { 'X-HM-Token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mensaje: 'hola' }),
      });
      const agente = await fetch(`${url}api/Agente`, {
        headers: { 'X-HM-Token': token },
      });
      expect(peticion.status).toBe(409);
      expect(await peticion.json()).toEqual({ mensajes: [MENSAJE] });
      expect(agente.status).toBe(409);
      expect(await agente.json()).toEqual({ mensajes: [MENSAJE] });
    }, 30_000);

    it('no consulta herdr: arranca aunque el herdr falso no tenga agente (`ninguno`)', async () => {
      const salida = await arrancar(
        await puertoLibre(),
        { agente: 'ninguno' },
        null,
      );

      expect(salida.stderr).toBe('');
      expect(salida.codigo).toBe(0);
      expect(vivo((await leerEstado()).pid)).toBe(true);
    }, 30_000);
  });

  describe('servidor ya arrancado o estado viejo', () => {
    it('un segundo start: código 1, «ya arrancado» con la URL, y el primero sigue vivo con su estado', async () => {
      const puerto = await puertoLibre();
      await arrancar(puerto);
      const antes = await readFile(rutaEstado, 'utf8');

      const segundo = await start(await puertoLibre());

      expect(segundo.codigo).toBe(1);
      expect(segundo.stderr.toLowerCase()).toContain('ya está arrancado');
      expect(segundo.stderr).toContain(`http://127.0.0.1:${puerto}/`);
      expect(segundo.stdout).toBe('');
      expect(await readFile(rutaEstado, 'utf8')).toBe(antes);
      expect(vivo((await leerEstado()).pid)).toBe(true);
    }, 30_000);

    it('el segundo start con el mismo puerto también dice «ya arrancado» (no «puerto ocupado»)', async () => {
      const puerto = await puertoLibre();
      await arrancar(puerto);

      const segundo = await start(puerto);

      expect(segundo.codigo).toBe(1);
      expect(segundo.stderr.toLowerCase()).toContain('ya está arrancado');
    }, 30_000);

    it('con un PID muerto en el estado: se borra y arranca de nuevo', async () => {
      const muerto = await pidMuerto();
      await writeFile(
        rutaEstado,
        JSON.stringify({
          pid: muerto,
          port: 1,
          url: 'http://127.0.0.1:1/',
        }),
      );
      const puerto = await puertoLibre();

      const { codigo, stdout, stderr } = await arrancar(puerto);

      expect(stderr).toBe('');
      expect(codigo).toBe(0);
      expect(stdout).toBe(`http://127.0.0.1:${puerto}/\n`);
      const estado = await leerEstado();
      expect(estado.pid).not.toBe(muerto);
      expect(estado.port).toBe(puerto);
      expect(vivo(estado.pid)).toBe(true);
    }, 30_000);

    it('con un estado que lleva token (formato antiguo): se trata como ilegible, se borra y arranca de nuevo', async () => {
      await writeFile(
        rutaEstado,
        JSON.stringify({
          pid: await pidMuerto(),
          port: 1,
          url: 'http://127.0.0.1:1/',
          token: 'viejo',
        }),
      );
      const puerto = await puertoLibre();

      const { codigo, stderr } = await arrancar(puerto);

      expect(stderr).toBe('');
      expect(codigo).toBe(0);
      const estado = await leerEstado();
      expect(Object.keys(estado).sort()).toEqual(['pid', 'port', 'url']);
      expect(estado.port).toBe(puerto);
      expect(vivo(estado.pid)).toBe(true);
    }, 30_000);

    it('con un estado que no se entiende (no es JSON): se borra y arranca', async () => {
      await writeFile(rutaEstado, 'basura');
      const puerto = await puertoLibre();

      const { codigo } = await arrancar(puerto);

      expect(codigo).toBe(0);
      expect((await leerEstado()).port).toBe(puerto);
    }, 30_000);

    it('con un PID muerto y un fallo después: el estado viejo ya no queda', async () => {
      await writeFile(
        rutaEstado,
        JSON.stringify({
          pid: await pidMuerto(),
          port: 1,
          url: 'http://127.0.0.1:1/',
        }),
      );

      const { codigo } = await start(await puertoLibre(), {
        agente: 'ninguno',
      });

      expect(codigo).toBe(1);
      expect(existsSync(rutaEstado)).toBe(false);
    }, 30_000);
  });

  describe('fallos: código 1, mensaje claro, sin estado y sin proceso', () => {
    it('spec.json inexistente: dice que se ejecute `build`', async () => {
      await rm(rutaSpec);
      const puerto = await puertoLibre();

      const { codigo, stdout, stderr } = await start(puerto);

      expect(codigo).toBe(1);
      expect(stderr).toContain('build');
      expect(stderr).toContain(rutaSpec);
      expect(stdout).toBe('');
      expect(existsSync(rutaEstado)).toBe(false);
      expect(existsSync(rutaLog)).toBe(false);
      await puertoSinServidor(puerto);
    }, 30_000);

    it('panel con otro agente (no claude): arranca igual', async () => {
      await arrancar(await puertoLibre(), { agente: 'otro' });

      expect((await leerEstado()).pid).toBeGreaterThan(0);
    }, 30_000);

    it('panel sin agente: el servidor sale, `start` cuenta el motivo con las últimas líneas del log y no arranca', async () => {
      const puerto = await puertoLibre();

      const { codigo, stdout, stderr } = await start(puerto, {
        agente: 'ninguno',
      });

      expect(codigo).toBe(1);
      expect(stderr).toContain('ha terminado al arrancar');
      expect(stderr).toContain(rutaLog);
      expect(stderr).toContain(PANEL);
      expect(stderr.toLowerCase()).toContain('agente');
      expect(stdout).toBe('');
      expect(await readFile(rutaLog, 'utf8')).toContain(PANEL);
      expect(existsSync(rutaEstado)).toBe(false);
      await puertoSinServidor(puerto);
    }, 30_000);

    it('puerto ocupado: lo dice con el número, no toca al que lo ocupa y no arranca', async () => {
      const ocupado = await ocuparPuerto();
      liberaciones.push(ocupado.liberar);

      const { codigo, stdout, stderr } = await start(ocupado.port);

      expect(codigo).toBe(1);
      expect(stderr).toContain(String(ocupado.port));
      expect(stderr.toLowerCase()).toContain('ocupado');
      expect(stdout).toBe('');
      await sinRastros();
    }, 30_000);

    it('front sin compilar (--front sin index.html): dice que se compile el front', async () => {
      const vacia = await mkdtemp(join(tmpdir(), 'hm-front-vacio-'));
      try {
        const puerto = await puertoLibre();

        const { codigo, stdout, stderr } = await start(puerto, {
          front: vacia,
        });

        expect(codigo).toBe(1);
        expect(stderr).toContain(join(vacia, 'index.html'));
        expect(stderr).toContain('ng build');
        expect(stdout).toBe('');
        await sinRastros();
        await puertoSinServidor(puerto);
      } finally {
        await rm(vacia, { recursive: true, force: true });
      }
    }, 30_000);

    it('--port inválido: lo dice, 1, y no arranca', async () => {
      const { codigo, stderr } = await cli([
        'start',
        '--spec',
        rutaSpec,
        '--panel',
        PANEL,
        '--port',
        'abc',
      ]);

      expect(codigo).toBe(1);
      expect(stderr).toContain('--port');
      await sinRastros();
    }, 30_000);

    it('sin --spec: uso y 1', async () => {
      const { codigo, stderr } = await cli(['start', '--panel', PANEL]);

      expect(codigo).toBe(1);
      expect(stderr).toContain('--spec');
      expect(stderr).toContain('Uso:');
      await sinRastros();
    }, 30_000);

    it('el servidor lanzado directo (node dist/main.js) sin --spec sale con 1 y `--spec: …`', async () => {
      const { codigo, stdout, stderr } = await lanzarMain([
        '--panel',
        PANEL,
        '--port',
        String(await puertoLibre()),
      ]);

      expect(codigo).toBe(1);
      expect(stdout).toBe('');
      expect(stderr).toContain('--spec: ');
      await sinRastros();
    }, 30_000);

    it('el servidor muere al arrancar: 1, enseña el log, borra nada que no deba y no deja proceso ni estado', async () => {
      // Un módulo precargado que solo falla en el proceso de `main.js`.
      const falla = join(carpeta, 'falla.mjs');
      await writeFile(
        falla,
        "if (process.argv[1].endsWith('main.js')) { console.error('fallo-del-hijo'); process.exit(3); }\n",
      );
      const puerto = await puertoLibre();

      const { codigo, stdout, stderr } = await start(puerto, {
        extra: { NODE_OPTIONS: `--import=${falla}` },
      });

      expect(codigo).toBe(1);
      expect(stdout).toBe('');
      expect(stderr).toContain('fallo-del-hijo');
      expect(stderr).toContain(rutaLog);
      expect(existsSync(rutaEstado)).toBe(false);
      expect(await readFile(rutaLog, 'utf8')).toContain('fallo-del-hijo');
      await puertoSinServidor(puerto);
    }, 30_000);
  });
});
