import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
export const EJECUTAR_PROCESO = Symbol('EJECUTAR_PROCESO');
const execFileAsync = promisify(execFile);
export const ejecutarProceso = (programa, argumentos) => execFileAsync(programa, argumentos, { encoding: 'utf8' });
//# sourceMappingURL=ejecutar-proceso.js.map