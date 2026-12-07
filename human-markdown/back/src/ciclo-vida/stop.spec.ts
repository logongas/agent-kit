import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  escribirEstado,
  leerEstado,
  pidVivo,
  rutaEstado,
  type EstadoServidor,
} from './estado.js';
import { stop } from './stop.js';

/** Lanza un proceso node que corre `codigo` y espera a que diga que está listo. */
async function lanzar(codigo: string): Promise<ChildProcess> {
  const hijo = spawn(process.execPath, ['-e', codigo], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  await new Promise<void>((fin, rechazar) => {
    hijo.once('error', rechazar);
    hijo.stdout?.once('data', () => fin());
  });
  return hijo;
}

/** PID de un proceso que ya ha terminado. */
async function pidMuerto(): Promise<number> {
  const hijo = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise((fin) => hijo.once('exit', fin));
  return hijo.pid as number;
}

describe('stop', () => {
  let carpeta: string;
  let rutaSpec: string;
  let hijos: ChildProcess[];
  let stdout: ReturnType<typeof vi.spyOn>;
  let stderr: ReturnType<typeof vi.spyOn>;

  const salida = () => stdout.mock.calls.map((c) => String(c[0])).join('');
  const errores = () => stderr.mock.calls.map((c) => String(c[0])).join('');
  const estadoDe = (pid: number): EstadoServidor => ({
    pid,
    port: 3456,
    url: 'http://127.0.0.1:3456/',
    token: 'a'.repeat(64),
  });

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-stop-'));
    rutaSpec = join(carpeta, 'spec.json');
    hijos = [];
    stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const hijo of hijos) if (hijo.exitCode === null) hijo.kill('SIGKILL');
    await rm(carpeta, { recursive: true, force: true });
  });

  it('sin estado: dice que no estaba arrancado, devuelve 0 y no escribe nada', async () => {
    expect(await stop({ spec: rutaSpec })).toBe(0);

    expect(salida()).toBe('no estaba arrancado\n');
    expect(errores()).toBe('');
    expect(await readdir(carpeta)).toEqual([]);
  });

  it('con un estado que no se entiende: lo borra, dice que no estaba arrancado y devuelve 0', async () => {
    await writeFile(rutaEstado(rutaSpec), 'basura');

    expect(await stop({ spec: rutaSpec })).toBe(0);

    expect(salida()).toBe('no estaba arrancado\n');
    expect(await readdir(carpeta)).toEqual([]);
  });

  it('con un PID que ya no existe: borra el estado, imprime parado y devuelve 0', async () => {
    await escribirEstado(rutaSpec, estadoDe(await pidMuerto()));
    const kill = vi.spyOn(process, 'kill');

    expect(await stop({ spec: rutaSpec })).toBe(0);

    expect(salida()).toBe('parado\n');
    expect(errores()).toBe('');
    expect(await readdir(carpeta)).toEqual([]);
    // Solo se comprobó que no existía (señal 0): no se mandó ninguna señal.
    expect(kill.mock.calls.filter(([, senal]) => senal !== 0)).toEqual([]);
  });

  it('con un proceso vivo: lo termina con SIGTERM, borra el estado e imprime parado', async () => {
    const hijo = await lanzar(
      "console.log('listo'); setInterval(() => {}, 1000);",
    );
    hijos.push(hijo);
    const pid = hijo.pid as number;
    const terminado = new Promise<NodeJS.Signals | null>((fin) =>
      hijo.once('exit', (_codigo, senal) => fin(senal)),
    );
    await escribirEstado(rutaSpec, estadoDe(pid));

    expect(await stop({ spec: rutaSpec })).toBe(0);

    expect(await terminado).toBe('SIGTERM');
    expect(pidVivo(pid)).toBe(false);
    expect(await leerEstado(rutaSpec)).toBeNull();
    expect(await readdir(carpeta)).toEqual([]);
    expect(salida()).toBe('parado\n');
    expect(errores()).toBe('');
  });

  it('espera a que el proceso termine de verdad antes de volver', async () => {
    // Tarda ~600 ms en salir tras recibir SIGTERM.
    const hijo = await lanzar(
      "process.on('SIGTERM', () => setTimeout(() => process.exit(0), 600)); console.log('listo'); setInterval(() => {}, 1000);",
    );
    hijos.push(hijo);
    const pid = hijo.pid as number;
    await escribirEstado(rutaSpec, estadoDe(pid));

    const antes = Date.now();
    expect(await stop({ spec: rutaSpec })).toBe(0);

    expect(Date.now() - antes).toBeGreaterThanOrEqual(500);
    expect(pidVivo(pid)).toBe(false);
  });

  it('la ruta del spec.json puede ser relativa', async () => {
    const hijo = await lanzar(
      "console.log('listo'); setInterval(() => {}, 1000);",
    );
    hijos.push(hijo);
    await escribirEstado(rutaSpec, estadoDe(hijo.pid as number));
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(carpeta);

    expect(await stop({ spec: 'spec.json' })).toBe(0);

    cwd.mockRestore();
    expect(pidVivo(hijo.pid as number)).toBe(false);
    expect(await readdir(carpeta)).toEqual([]);
  });

  it('no necesita que exista el spec.json', async () => {
    await escribirEstado(rutaSpec, estadoDe(await pidMuerto()));

    expect(await stop({ spec: rutaSpec })).toBe(0);
  });
});
