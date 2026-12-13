import { resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { borrarEstado, leerEstado, pidVivo } from './estado.js';
const ESPERA_MAXIMA_MS = 5_000;
const INTERVALO_MS = 50;
export async function stop(opciones) {
    const rutaSpec = resolve(opciones.spec);
    const estado = await leerEstado(rutaSpec);
    if (estado === null) {
        await borrarEstado(rutaSpec);
        process.stdout.write('no estaba arrancado\n');
        return 0;
    }
    if (pidVivo(estado.pid)) {
        if (!(await terminar(estado.pid, 'SIGTERM'))) {
            process.stderr.write(`El servidor (PID ${estado.pid}) no ha terminado en ${ESPERA_MAXIMA_MS / 1000} s: SIGKILL\n`);
            if (!(await terminar(estado.pid, 'SIGKILL'))) {
                process.stderr.write(`No se pudo parar el servidor (PID ${estado.pid})\n`);
                return 1;
            }
        }
    }
    await borrarEstado(rutaSpec);
    process.stdout.write('parado\n');
    return 0;
}
async function terminar(pid, senal) {
    try {
        process.kill(pid, senal);
    }
    catch (error) {
        if (error.code === 'ESRCH')
            return true;
        throw error;
    }
    const limite = Date.now() + ESPERA_MAXIMA_MS;
    while (pidVivo(pid)) {
        if (Date.now() >= limite)
            return false;
        await esperar(INTERVALO_MS);
    }
    return true;
}
//# sourceMappingURL=stop.js.map