import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { access, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { FRONT_POR_DEFECTO, PUERTO_POR_DEFECTO, esquemaPuerto, } from '../config/arranque.config.js';
import { borrarEstado, escribirEstado, leerEstado, pidVivo, rutaLog, } from './estado.js';
const HOST = '127.0.0.1';
const ESPERA_MAXIMA_MS = 10_000;
const INTERVALO_MS = 100;
const LINEAS_DE_LOG = 20;
export async function start(opciones) {
    const rutaSpec = resolve(opciones.spec);
    const yaArrancado = await servidorVivo(rutaSpec);
    if (yaArrancado !== null) {
        return fallar(`Ya está arrancado en ${yaArrancado}`);
    }
    const puerto = leerPuerto(opciones.port);
    if (typeof puerto === 'string')
        return fallar(puerto);
    const front = opciones.front ? resolve(opciones.front) : undefined;
    const problema = (await comprobarSpec(rutaSpec)) ??
        (await comprobarPuerto(puerto)) ??
        (await comprobarFront(front));
    if (problema !== null)
        return fallar(problema);
    const arrancado = await lanzar({
        spec: rutaSpec,
        panel: opciones.panel,
        puerto,
        front,
        token: opciones.token,
    });
    if (typeof arrancado === 'string')
        return fallar(arrancado);
    const url = `http://${HOST}:${puerto}/`;
    await escribirEstado(rutaSpec, { pid: arrancado, port: puerto, url });
    process.stdout.write(`${url}\n`);
    return 0;
}
function fallar(mensaje) {
    process.stderr.write(`${mensaje}\n`);
    return 1;
}
async function servidorVivo(rutaSpec) {
    const estado = await leerEstado(rutaSpec);
    if (estado !== null && pidVivo(estado.pid))
        return estado.url;
    await borrarEstado(rutaSpec);
    return null;
}
function leerPuerto(texto) {
    if (texto === undefined)
        return PUERTO_POR_DEFECTO;
    const resultado = esquemaPuerto.safeParse(texto);
    return resultado.success
        ? resultado.data
        : `--port: ${resultado.error.issues[0]?.message ?? 'no es válido'}`;
}
async function comprobarSpec(rutaSpec) {
    try {
        if ((await stat(rutaSpec)).isFile())
            return null;
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
    }
    return `No existe ${rutaSpec}: ejecuta antes \`build\``;
}
async function comprobarPuerto(puerto) {
    const libre = await new Promise((fin) => {
        const servidor = createServer();
        servidor.once('error', () => fin(false));
        servidor.listen(puerto, HOST, () => servidor.close(() => fin(true)));
    });
    return libre ? null : `El puerto ${puerto} está ocupado; usa --port`;
}
async function comprobarFront(front) {
    const carpeta = front ?? FRONT_POR_DEFECTO;
    try {
        await access(join(carpeta, 'index.html'));
        return null;
    }
    catch {
        return `No existe ${join(carpeta, 'index.html')}: compila el front: \`cd lib/front && pnpm exec ng build\``;
    }
}
async function lanzar(servidor) {
    const { spec, panel, puerto, front, token } = servidor;
    const log = rutaLog(spec);
    const salida = openSync(log, 'w');
    const argumentos = [
        join(import.meta.dirname, '..', 'main.js'),
        '--spec',
        spec,
        '--port',
        String(puerto),
    ];
    if (panel)
        argumentos.push('--panel', panel);
    if (front !== undefined)
        argumentos.push('--front', front);
    if (token !== undefined)
        argumentos.push('--token', token);
    let hijo;
    try {
        hijo = spawn(process.execPath, argumentos, {
            detached: true,
            windowsHide: true,
            stdio: ['ignore', salida, salida],
            env: process.env,
        });
    }
    finally {
        closeSync(salida);
    }
    let terminado = false;
    let errorLanzar;
    hijo.once('exit', () => (terminado = true));
    hijo.once('error', (error) => {
        errorLanzar = error;
        terminado = true;
    });
    const limite = Date.now() + ESPERA_MAXIMA_MS;
    while (!terminado && Date.now() < limite) {
        if (await responde(puerto)) {
            hijo.removeAllListeners();
            hijo.unref();
            return hijo.pid;
        }
        await esperar(INTERVALO_MS);
    }
    if (!terminado)
        hijo.kill('SIGKILL');
    hijo.removeAllListeners();
    hijo.unref();
    const motivo = errorLanzar
        ? errorLanzar.message
        : terminado
            ? 'El servidor ha terminado al arrancar'
            : `El servidor no ha respondido en ${ESPERA_MAXIMA_MS / 1000} s`;
    return `${motivo}. Últimas líneas de ${log}:\n${await ultimasLineas(log)}`;
}
async function responde(puerto) {
    try {
        const respuesta = await fetch(`http://${HOST}:${puerto}/`, {
            signal: AbortSignal.timeout(1000),
        });
        await respuesta.arrayBuffer();
        return respuesta.status === 200;
    }
    catch {
        return false;
    }
}
async function ultimasLineas(ruta) {
    const lineas = (await readFile(ruta, 'utf8')).trimEnd().split('\n');
    return lineas.slice(-LINEAS_DE_LOG).join('\n');
}
//# sourceMappingURL=start.js.map