import { resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { borrarEstado, leerEstado, pidVivo } from './estado.js';

/** Lo máximo que se espera a que el servidor termine tras cada señal. */
const ESPERA_MAXIMA_MS = 5_000;

/** Cada cuánto se mira si el proceso ya no existe mientras se espera. */
const INTERVALO_MS = 50;

/** Lo que `stop` necesita saber (ya leído de la línea de comandos). */
export interface OpcionesStop {
  /** Ruta de `spec.json`; el estado es el `.human-markdown.json` de su carpeta. */
  spec: string;
}

/**
 * Comando `stop`: lee el estado junto al `spec.json`, para el servidor por su
 * PID (`SIGTERM` y, si en 5 s no ha terminado, `SIGKILL`) y borra el estado.
 * Sin estado, o con un PID que ya no existe, solo limpia y sale con 0. Si el
 * proceso no desaparece ni con `SIGKILL`, falla (1) y deja el estado.
 */
export async function stop(opciones: OpcionesStop): Promise<number> {
  const rutaSpec = resolve(opciones.spec);

  const estado = await leerEstado(rutaSpec);
  if (estado === null) {
    // Sin estado, o ilegible: no hay a quién parar; si había basura, se quita.
    await borrarEstado(rutaSpec);
    process.stdout.write('no estaba arrancado\n');
    return 0;
  }

  if (pidVivo(estado.pid)) {
    if (!(await terminar(estado.pid, 'SIGTERM'))) {
      process.stderr.write(
        `El servidor (PID ${estado.pid}) no ha terminado en ${ESPERA_MAXIMA_MS / 1000} s: SIGKILL\n`,
      );
      if (!(await terminar(estado.pid, 'SIGKILL'))) {
        process.stderr.write(
          `No se pudo parar el servidor (PID ${estado.pid})\n`,
        );
        return 1;
      }
    }
  }

  await borrarEstado(rutaSpec);
  process.stdout.write('parado\n');
  return 0;
}

/**
 * Manda la señal y espera hasta 5 s a que el proceso deje de existir. `true` si
 * ya no existe (también si desapareció antes de poder avisarle).
 */
async function terminar(pid: number, senal: NodeJS.Signals): Promise<boolean> {
  try {
    process.kill(pid, senal);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true;
    throw error;
  }
  const limite = Date.now() + ESPERA_MAXIMA_MS;
  while (pidVivo(pid)) {
    if (Date.now() >= limite) return false;
    await esperar(INTERVALO_MS);
  }
  return true;
}
