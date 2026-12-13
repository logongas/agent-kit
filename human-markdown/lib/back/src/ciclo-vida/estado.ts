import { readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { escribirAtomico, textoJson } from '../common/escritura-atomica.js';

/** Nombre del fichero de estado, junto al `spec.json`. */
export const NOMBRE_ESTADO = '.human-markdown.json';

/** Nombre del fichero donde va la salida del servidor, junto al `spec.json`. */
export const NOMBRE_LOG = '.human-markdown.log';

/** Lo que se guarda de un servidor arrancado con `start`. */
export interface EstadoServidor {
  /** PID del proceso del servidor. */
  pid: number;
  /** Puerto donde escucha (en 127.0.0.1). */
  port: number;
  /** URL que se le da a la persona: `http://127.0.0.1:<puerto>/`. */
  url: string;
}

/** Ruta del fichero de estado del `spec.json` dado. */
export function rutaEstado(rutaSpec: string): string {
  return join(dirname(rutaSpec), NOMBRE_ESTADO);
}

/** Ruta del fichero de log del `spec.json` dado. */
export function rutaLog(rutaSpec: string): string {
  return join(dirname(rutaSpec), NOMBRE_LOG);
}

/** Escribe el estado de forma atómica. */
export async function escribirEstado(
  rutaSpec: string,
  estado: EstadoServidor,
): Promise<void> {
  await escribirAtomico(rutaEstado(rutaSpec), textoJson(estado));
}

/**
 * El estado guardado junto al `spec.json`. `null` si no existe o no tiene la
 * forma de un estado (no es JSON, le falta algún campo o lleva un `token` de
 * una versión anterior).
 */
export async function leerEstado(
  rutaSpec: string,
): Promise<EstadoServidor | null> {
  let texto: string;
  try {
    texto = await readFile(rutaEstado(rutaSpec), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    return comoEstado(JSON.parse(texto));
  } catch {
    return null;
  }
}

/** Borra el fichero de estado; no falla si no existe. */
export async function borrarEstado(rutaSpec: string): Promise<void> {
  await rm(rutaEstado(rutaSpec), { force: true });
}

/**
 * `true` si hay un proceso con ese PID. Un proceso de otro usuario (`EPERM`)
 * también existe.
 */
export function pidVivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function comoEstado(valor: unknown): EstadoServidor | null {
  if (typeof valor !== 'object' || valor === null) return null;
  // Un estado con `token` es de una versión anterior (que lo guardaba): se
  // trata como ilegible.
  if ('token' in valor) return null;
  const { pid, port, url } = valor as Record<string, unknown>;
  if (
    typeof pid === 'number' &&
    Number.isInteger(pid) &&
    pid > 0 &&
    typeof port === 'number' &&
    typeof url === 'string'
  ) {
    return { pid, port, url };
  }
  return null;
}
