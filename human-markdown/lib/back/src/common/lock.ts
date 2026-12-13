import { open, readFile, rm, stat } from 'node:fs/promises';
import { setTimeout as esperar } from 'node:timers/promises';

/** Máximo que `conLock` espera a que se libere un lock. */
export const ESPERA_MAXIMA_LOCK_MS = 5000;
const REINTENTO_LOCK_MS = 50;
/** Un lock vacío (sin PID aún) más viejo que esto se da por huérfano. */
const EDAD_MAXIMA_LOCK_VACIO_MS = 1000;

export interface OpcionesLock {
  /** Máximo de espera antes de lanzar error (por defecto 5 s). */
  esperaMaximaMs?: number;
  /** Pausa entre reintentos (por defecto 50 ms). */
  reintentoMs?: number;
}

/**
 * Ejecuta `fn` con el lock `<rutaSpec>.lock`, que se comparte entre procesos
 * (el comando `build` y el back). El lock se crea en exclusiva (`wx`) con el PID
 * de quien lo tiene y se borra al acabar `fn`, también si lanza.
 *
 * Si el lock existe espera (reintentando) hasta `esperaMaximaMs` y luego lanza
 * un error. Si el PID del lock ya no existe, el lock es huérfano y se roba.
 */
export async function conLock<T>(
  rutaSpec: string,
  fn: () => Promise<T> | T,
  opciones: OpcionesLock = {},
): Promise<T> {
  const esperaMaximaMs = opciones.esperaMaximaMs ?? ESPERA_MAXIMA_LOCK_MS;
  const reintentoMs = opciones.reintentoMs ?? REINTENTO_LOCK_MS;
  const rutaLock = `${rutaSpec}.lock`;
  const limite = Date.now() + esperaMaximaMs;

  while (!(await crearLock(rutaLock))) {
    if (await robarSiHuerfano(rutaLock)) {
      continue;
    }
    if (Date.now() >= limite) {
      throw new Error(
        `No se pudo obtener el lock ${rutaLock} tras ${esperaMaximaMs} ms: ` +
          `lo tiene otro proceso (PID ${(await leerPid(rutaLock)) ?? 'desconocido'}). ` +
          'Si no hay ninguno en marcha, borra ese fichero.',
      );
    }
    await esperar(reintentoMs);
  }

  try {
    return await fn();
  } finally {
    await rm(rutaLock, { force: true });
  }
}

/** Crea el lock en exclusiva con nuestro PID dentro; `false` si ya existía. */
async function crearLock(rutaLock: string): Promise<boolean> {
  let fichero;
  try {
    fichero = await open(rutaLock, 'wx');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      return false;
    }
    throw error;
  }
  try {
    await fichero.writeFile(String(process.pid), 'utf8');
  } catch (error) {
    await rm(rutaLock, { force: true });
    throw error;
  } finally {
    await fichero.close();
  }
  return true;
}

async function leerPid(rutaLock: string): Promise<number | undefined> {
  try {
    const pid = Number.parseInt((await readFile(rutaLock, 'utf8')).trim(), 10);
    return Number.isInteger(pid) && pid > 0 ? pid : undefined;
  } catch {
    return undefined;
  }
}

function procesoVivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: existe pero es de otro usuario. Solo ESRCH significa que no existe.
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

/**
 * Borra el lock si es huérfano (su PID ya no existe, o está vacío y es viejo).
 * Devuelve `true` si el lock ya no existe y conviene reintentar al momento.
 */
async function robarSiHuerfano(rutaLock: string): Promise<boolean> {
  let contenido: string;
  try {
    contenido = await readFile(rutaLock, 'utf8');
  } catch (error) {
    // Lo han borrado entre medias: libre.
    return (error as NodeJS.ErrnoException).code === 'ENOENT';
  }

  const pid = await leerPid(rutaLock);
  if (pid === undefined) {
    // Puede que su dueño aún no haya escrito el PID: solo es huérfano si es viejo.
    const edad = await stat(rutaLock).then(
      (info) => Date.now() - info.mtimeMs,
      () => 0,
    );
    if (edad < EDAD_MAXIMA_LOCK_VACIO_MS) {
      return false;
    }
  } else if (procesoVivo(pid)) {
    return false;
  }

  // Releer justo antes de borrar para no tirar un lock que otro acaba de robar
  // y crear (la ventana que queda es mínima).
  try {
    if ((await readFile(rutaLock, 'utf8')) !== contenido) {
      return false;
    }
  } catch {
    return true;
  }
  await rm(rutaLock, { force: true });
  return true;
}
