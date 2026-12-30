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
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BANCO,
  CLI,
  MAIN,
  lanzarCli,
  matar,
  puertoLibre,
  puertoSinServidor,
  vivo,
} from './helpers/procesos.js';
import { leerTokenDe } from './helpers/token.js';

/**
 * Prueba de extremo a extremo del CLI: lo que hacen Claude y la persona de
 * punta a punta, con procesos de verdad (`node dist/cli.js ...`, y el servidor
 * que arranca `start` es otro proceso), el herdr falso el primero en el PATH y
 * el front de fixture. Necesita `pnpm run build` antes.
 *
 * Los pasos van en orden y comparten estado (es un solo recorrido): si uno
 * falla, los siguientes fallan por arrastre. El servidor se para siempre al
 * final, por PID, aunque algo falle.
 */

const PANEL = 'panel-de-prueba';
const MENSAJE = 'Cambia el R-01 para que el saldo no sea negativo';
const HUELLA = 'a1b2c3d4';

/** La fecha local de hoy como AAAA-MM-DD, calculada aquí y no con el código del back. */
function hoy(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

type Mapa = Record<string, any>;

describe('CLI de punta a punta (procesos reales)', () => {
  let carpeta: string;
  let rutaSpec: string;
  let rutaMd: string;
  let rutaEstado: string;
  let rutaPrompt: string;
  let puerto: number;
  let url: string;
  let token: string;
  let pid: number;
  let versionInicial: string;

  /** PIDs de servidores arrancados: se matan siempre al final. */
  const pids = new Set<number>();

  const cabeceras = (extra: Record<string, string> = {}) => ({
    'X-HM-Token': token,
    ...extra,
  });

  const leerSpec = async () =>
    JSON.parse(await readFile(rutaSpec, 'utf8')) as Mapa;

  const leerEstado = async () =>
    JSON.parse(await readFile(rutaEstado, 'utf8')) as {
      pid: number;
      port: number;
      url: string;
    };

  const get = (ruta: string) =>
    fetch(`${url}${ruta}`, { headers: cabeceras() });

  const build = () => lanzarCli(['build', '--spec', rutaSpec]);

  beforeAll(async () => {
    if (!existsSync(CLI) || !existsSync(MAIN)) {
      throw new Error(
        `Falta ${existsSync(CLI) ? MAIN : CLI}: ejecuta pnpm run build antes de los tests de integración`,
      );
    }
    carpeta = await mkdtemp(join(tmpdir(), 'hm-cli-'));
    // Solo el spec.md: el spec.json lo tiene que crear `build`.
    await cp(join(BANCO, 'spec.md'), join(carpeta, 'spec.md'));
    rutaSpec = join(carpeta, 'spec.json');
    rutaMd = join(carpeta, 'spec.md');
    rutaEstado = join(carpeta, '.human-markdown.json');
    rutaPrompt = join(carpeta, 'prompt.txt');
    puerto = await puertoLibre();
  });

  afterAll(async () => {
    try {
      try {
        const estado = await leerEstado();
        pids.add(estado.pid);
      } catch {
        // Sin estado (o roto): no hay nada más que matar por aquí.
      }
      for (const p of pids) await matar(p);
      for (const p of pids) expect(vivo(p)).toBe(false);
    } finally {
      await rm(carpeta, { recursive: true, force: true });
    }
  });

  it('1. build crea spec.json', async () => {
    expect(existsSync(rutaSpec)).toBe(false);

    const { codigo, stdout, stderr } = await build();

    expect(stderr).toBe('');
    expect(codigo).toBe(0);
    expect(stdout).toBe('spec.json generado\n');
    const spec = await leerSpec();
    expect(spec.meta.version).toBe('0.4');
    expect(spec.vista).toEqual({});
  }, 30_000);

  it('2. start imprime la URL y deja la URL en .human-markdown.json', async () => {
    const { codigo, stdout, stderr } = await lanzarCli(
      ['start', '--spec', rutaSpec, '--panel', PANEL, '--port', String(puerto)],
      { extra: { HM_FAKE_HERDR_PROMPT_FILE: rutaPrompt } },
    );
    try {
      pid = (await leerEstado()).pid;
      pids.add(pid);
    } catch {
      // Sin estado: las comprobaciones de abajo fallan por esto.
    }

    expect(stderr).toBe('');
    expect(codigo).toBe(0);
    const estado = await leerEstado();
    expect(estado.url).toBe(`http://127.0.0.1:${puerto}/`);
    expect(estado.port).toBe(puerto);
    expect(Object.keys(estado).sort()).toEqual(['pid', 'port', 'url']);
    expect(stdout).toBe(`${estado.url}\n`);
    expect(vivo(estado.pid)).toBe(true);
    url = estado.url;
    token = await leerTokenDe(url);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  }, 30_000);

  it('3. GET / trae el meta con el token; con el token, /api/spec.json da la especificación y /api/spec/version la versión', async () => {
    const raiz = await fetch(url);
    expect(raiz.status).toBe(200);
    expect(await raiz.text()).toContain(
      `<meta name="hm-token" content="${token}">`,
    );

    const sinToken = await fetch(`${url}api/spec.json`);
    expect(sinToken.status).toBe(401);
    await sinToken.arrayBuffer();

    const spec = await get('api/spec.json');
    expect(spec.status).toBe(200);
    expect(await spec.json()).toEqual(await leerSpec());

    const version = await get('api/spec/version');
    expect(version.status).toBe(200);
    const cuerpo = (await version.json()) as { version: string };
    expect(cuerpo.version).toEqual(expect.any(String));
    versionInicial = cuerpo.version;
  }, 30_000);

  it('4. PATCH /api/vista guarda la marca de revisado en el fichero con la fecha de hoy', async () => {
    const respuesta = await fetch(`${url}api/vista`, {
      method: 'PATCH',
      headers: cabeceras({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ revisado: { 'R-01': { huella: HUELLA } } }),
    });

    expect(respuesta.status).toBe(200);
    const cuerpo = (await respuesta.json()) as { version: string };
    expect(cuerpo.version).toEqual(expect.any(String));
    expect(cuerpo.version).not.toBe(versionInicial);
    expect((await leerSpec()).vista.revisado).toEqual({
      'R-01': { huella: HUELLA, fecha: hoy() },
    });
    const version = await (await get('api/spec/version')).json();
    expect(version).toEqual({ version: cuerpo.version });
    versionInicial = cuerpo.version;
  }, 30_000);

  it('5. POST /api/Peticion llega al herdr falso como `agent prompt <panel> <mensaje>`', async () => {
    const respuesta = await fetch(`${url}api/Peticion`, {
      method: 'POST',
      headers: cabeceras({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ mensaje: MENSAJE }),
    });

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({});
    expect((await readFile(rutaPrompt, 'utf8')).split('\n')).toEqual([
      'agent',
      'prompt',
      PANEL,
      MENSAJE,
      '',
    ]);
  }, 30_000);

  it('6. cambiar spec.md y hacer build cambia la versión y conserva la marca de vista', async () => {
    const md = await readFile(rutaMd, 'utf8');
    expect(md).toContain('version: 0.4\n');
    await writeFile(rutaMd, md.replace('version: 0.4\n', 'version: 0.5\n'));

    const { codigo, stdout, stderr } = await build();

    expect(stderr).toBe('');
    expect(codigo).toBe(0);
    expect(stdout).toBe('spec.json generado\n');
    const version = await (await get('api/spec/version')).json();
    expect(version).not.toEqual({ version: versionInicial });
    const spec = (await (await get('api/spec.json')).json()) as Mapa;
    expect(spec.meta.version).toBe('0.5');
    expect(spec.vista.revisado).toEqual({
      'R-01': { huella: HUELLA, fecha: hoy() },
    });
    expect(await leerSpec()).toEqual(spec);
  }, 30_000);

  it('7. stop para el proceso, libera el puerto y borra .human-markdown.json', async () => {
    const { codigo, stdout, stderr } = await lanzarCli([
      'stop',
      '--spec',
      rutaSpec,
    ]);

    expect(stderr).toBe('');
    expect(codigo).toBe(0);
    expect(stdout).toBe('parado\n');
    expect(vivo(pid)).toBe(false);
    expect(existsSync(rutaEstado)).toBe(false);
    await puertoSinServidor(puerto);
    // Un apagado limpio no deja el .lock; todo lo demás vive en la carpeta temporal.
    expect(existsSync(`${rutaSpec}.lock`)).toBe(false);
    expect((await readdir(carpeta)).sort()).toEqual([
      '.human-markdown.log',
      'prompt.txt',
      'spec.json',
      'spec.md',
    ]);
  }, 30_000);
});
