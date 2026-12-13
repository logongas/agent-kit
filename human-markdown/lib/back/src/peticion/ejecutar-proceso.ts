import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/** Lo que devuelve un proceso que acaba bien: su salida, como texto. */
export interface SalidaProceso {
  stdout: string;
  stderr: string;
}

/**
 * Ejecuta un programa con sus argumentos, sin shell. Si el proceso acaba con
 * error (no existe, sale con código distinto de 0...) la promesa se rechaza con
 * un `Error` que lleva `stdout`, `stderr` y `code`, como el de `execFile`.
 */
export type EjecutarProceso = (
  programa: string,
  argumentos: string[],
) => Promise<SalidaProceso>;

/**
 * Token con el que se inyecta la función que ejecuta procesos, para poder
 * sustituirla en los tests (así nunca se ejecuta un `herdr` real).
 */
export const EJECUTAR_PROCESO = Symbol('EJECUTAR_PROCESO');

const execFileAsync = promisify(execFile);

/** La implementación real: `execFile` de `node:child_process`, promisificado. */
export const ejecutarProceso: EjecutarProceso = (programa, argumentos) =>
  execFileAsync(programa, argumentos, { encoding: 'utf8' });
