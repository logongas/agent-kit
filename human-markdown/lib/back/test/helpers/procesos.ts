import { execFile, spawn } from 'node:child_process';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';

/** Ayudas de los e2e del CLI (`start`, `stop`): procesos reales, puertos y herdr falso. */

export const RAIZ = join(import.meta.dirname, '..', '..');
export const CLI = join(RAIZ, 'dist', 'cli.js');
export const MAIN = join(RAIZ, 'dist', 'main.js');
export const BIN_FALSO = join(import.meta.dirname, '..', 'fixtures', 'bin');
export const FRONT = join(import.meta.dirname, '..', 'fixtures', 'front');
export const BANCO = join(
  import.meta.dirname,
  '..',
  'fixtures',
  'banco-cuentas',
);

/** Resultado de lanzar el CLI. */
export interface Salida {
  codigo: number | null;
  stdout: string;
  stderr: string;
}

export type AgenteFalso = 'claude' | 'otro' | 'ninguno';

export interface Entorno {
  agente?: AgenteFalso;
  front?: string;
  extra?: Record<string, string>;
}

/** Un puerto libre: escucha en el 0, lee el que le da el sistema y cierra. */
export async function puertoLibre(): Promise<number> {
  const servidor = createServer();
  await new Promise<void>((fin) => servidor.listen(0, '127.0.0.1', fin));
  const { port } = servidor.address() as { port: number };
  await new Promise<void>((fin) => servidor.close(() => fin()));
  return port;
}

/** Ocupa un puerto libre hasta que se llama a `liberar`. */
export async function ocuparPuerto(): Promise<{
  port: number;
  liberar: () => Promise<void>;
}> {
  const servidor: Server = createServer();
  await new Promise<void>((fin) => servidor.listen(0, '127.0.0.1', fin));
  const { port } = servidor.address() as { port: number };
  return {
    port,
    liberar: () => new Promise<void>((fin) => servidor.close(() => fin())),
  };
}

/** Nada escucha ya en el puerto: se puede abrir (y se cierra). */
export async function puertoSinServidor(puerto: number): Promise<void> {
  const servidor = createServer();
  await new Promise<void>((fin, rechazar) => {
    servidor.once('error', rechazar);
    servidor.listen(puerto, '127.0.0.1', fin);
  });
  await new Promise<void>((fin) => servidor.close(() => fin()));
}

export function vivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Mata por PID (nunca por nombre) y espera a que el proceso no exista. */
export async function matar(pid: number): Promise<void> {
  if (!vivo(pid)) return;
  process.kill(pid, 'SIGTERM');
  for (let i = 0; i < 50 && vivo(pid); i++) await esperar(100);
  if (vivo(pid)) {
    process.kill(pid, 'SIGKILL');
    for (let i = 0; i < 50 && vivo(pid); i++) await esperar(100);
  }
}

/** PID de un proceso que ya ha terminado. */
export async function pidMuerto(): Promise<number> {
  const hijo = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise((fin) => hijo.once('exit', fin));
  return hijo.pid as number;
}

/** Entorno de los procesos: sin las `HM_*` heredadas y con el herdr falso el primero en el PATH. */
function entornoDeProceso(
  entorno: Entorno,
): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {};
  for (const [clave, valor] of Object.entries(process.env)) {
    if (!clave.startsWith('HM_')) env[clave] = valor;
  }
  env.PATH = `${BIN_FALSO}:${process.env.PATH ?? ''}`;
  // Variable del herdr falso (no de la app).
  env.HM_FAKE_HERDR_AGENTE = entorno.agente ?? 'claude';
  Object.assign(env, entorno.extra);
  return env;
}

function lanzarNode(
  args: string[],
  env: Record<string, string | undefined>,
): Promise<Salida> {
  return new Promise((fin, rechazar) => {
    execFile(
      process.execPath,
      args,
      { env, encoding: 'utf8', timeout: 25_000 },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== 'number') {
          rechazar(error);
          return;
        }
        fin({ codigo: error ? (error.code as number) : 0, stdout, stderr });
      },
    );
  });
}

/**
 * Lanza `node dist/cli.js <args>` con el herdr falso el primero en el PATH. El
 * front (`--front`) solo lo conoce `start`: se añade solo a ese comando.
 */
export function lanzarCli(
  args: string[],
  entorno: Entorno = {},
): Promise<Salida> {
  const todos =
    args[0] === 'start' ? [...args, '--front', entorno.front ?? FRONT] : args;
  return lanzarNode([CLI, ...todos], entornoDeProceso(entorno));
}

/** Lanza el servidor directo, `node dist/main.js <args>`, y espera a que salga. */
export function lanzarMain(
  args: string[],
  entorno: Entorno = {},
): Promise<Salida> {
  return lanzarNode([MAIN, ...args], entornoDeProceso(entorno));
}
