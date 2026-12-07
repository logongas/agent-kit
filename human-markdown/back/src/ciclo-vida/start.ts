import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { access, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import {
  FRONT_POR_DEFECTO,
  PUERTO_POR_DEFECTO,
  esquemaPuerto,
} from '../config/arranque.config.js';
import { HerdrService } from '../peticion/herdr.service.js';
import { ejecutarProceso } from '../peticion/ejecutar-proceso.js';
import {
  borrarEstado,
  escribirEstado,
  leerEstado,
  pidVivo,
  rutaLog,
} from './estado.js';

/** El back solo escucha en la máquina local (decisión 10 de back.md). */
const HOST = '127.0.0.1';

/** Lo máximo que se espera a que el servidor recién lanzado responda. */
const ESPERA_MAXIMA_MS = 10_000;

/** Cada cuánto se pregunta al servidor mientras se espera. */
const INTERVALO_MS = 100;

/** Cuántas líneas del log se enseñan si el servidor no arranca. */
const LINEAS_DE_LOG = 20;

/** Lo que `start` necesita saber (ya leído de la línea de comandos). */
export interface OpcionesStart {
  /** Ruta de `spec.json` (existente o no). */
  spec: string;
  /** Id del panel de herdr. */
  panel: string;
  /** Puerto como texto, tal como se escribió en `--port`; sin él, 3000. */
  port?: string;
}

/**
 * Comando `start`: comprueba que todo está listo, lanza el servidor (`main.js`
 * junto a este módulo compilado) en segundo plano, espera a que responda y
 * escribe el fichero de estado. Devuelve el código de salida: los fallos se
 * cuentan por `stderr` y no escriben el estado.
 */
export async function start(opciones: OpcionesStart): Promise<number> {
  const rutaSpec = resolve(opciones.spec);

  const yaArrancado = await servidorVivo(rutaSpec);
  if (yaArrancado !== null) {
    return fallar(`Ya está arrancado en ${yaArrancado}`);
  }

  const puerto = leerPuerto(opciones.port);
  if (typeof puerto === 'string') return fallar(puerto);

  const problema =
    (await comprobarSpec(rutaSpec)) ??
    (await comprobarAgente(opciones.panel)) ??
    (await comprobarPuerto(puerto)) ??
    (await comprobarFront());
  if (problema !== null) return fallar(problema);

  const token = randomBytes(32).toString('hex');
  const arrancado = await lanzar(rutaSpec, opciones.panel, puerto, token);
  if (typeof arrancado === 'string') return fallar(arrancado);

  const url = `http://${HOST}:${puerto}/`;
  await escribirEstado(rutaSpec, { pid: arrancado, port: puerto, url, token });
  process.stdout.write(`${url}\n`);
  return 0;
}

function fallar(mensaje: string): number {
  process.stderr.write(`${mensaje}\n`);
  return 1;
}

/**
 * La URL del servidor ya arrancado para ese `spec.json`, o `null` si no hay
 * ninguno. Un estado cuyo PID ya no existe (o que no se entiende) es de un
 * servidor muerto: se borra.
 */
async function servidorVivo(rutaSpec: string): Promise<string | null> {
  const estado = await leerEstado(rutaSpec);
  if (estado !== null && pidVivo(estado.pid)) return estado.url;
  await borrarEstado(rutaSpec);
  return null;
}

/** El puerto pedido (o el de por defecto), o el mensaje de error si no es válido. */
function leerPuerto(texto: string | undefined): number | string {
  if (texto === undefined) return PUERTO_POR_DEFECTO;
  const resultado = esquemaPuerto.safeParse(texto);
  return resultado.success
    ? resultado.data
    : `--port: ${resultado.error.issues[0]?.message ?? 'no es válido'}`;
}

async function comprobarSpec(rutaSpec: string): Promise<string | null> {
  try {
    if ((await stat(rutaSpec)).isFile()) return null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return `No existe ${rutaSpec}: ejecuta antes \`build\``;
}

async function comprobarAgente(panel: string): Promise<string | null> {
  let agente;
  try {
    agente = await new HerdrService(ejecutarProceso).agente(panel);
  } catch (error) {
    return `No se pudo consultar herdr: ${(error as Error).message}`;
  }
  if (agente === null) {
    return `El panel ${panel} no existe o no tiene ningún agente`;
  }
  if (agente.agente !== 'claude') {
    return `El panel ${panel} tiene el agente ${agente.agente}, no claude`;
  }
  return null;
}

/** Libre si se puede escuchar en él (y se cierra enseguida). */
async function comprobarPuerto(puerto: number): Promise<string | null> {
  const libre = await new Promise<boolean>((fin) => {
    const servidor = createServer();
    servidor.once('error', () => fin(false));
    servidor.listen(puerto, HOST, () => servidor.close(() => fin(true)));
  });
  return libre ? null : `El puerto ${puerto} está ocupado; usa --port`;
}

/** El front es el de `HM_FRONT` si está puesta (el servidor la hereda), si no el de por defecto. */
async function comprobarFront(): Promise<string | null> {
  const carpeta = process.env.HM_FRONT
    ? resolve(process.env.HM_FRONT)
    : FRONT_POR_DEFECTO;
  try {
    await access(join(carpeta, 'index.html'));
    return null;
  } catch {
    return `No existe ${join(carpeta, 'index.html')}: compila el front: \`cd front && npx ng build\``;
  }
}

/**
 * Lanza el servidor desacoplado y espera a que responda. Devuelve su PID, o el
 * mensaje de error (con las últimas líneas del log) si no ha arrancado a
 * tiempo; en ese caso el proceso queda muerto.
 */
async function lanzar(
  rutaSpec: string,
  panel: string,
  puerto: number,
  token: string,
): Promise<number | string> {
  const log = rutaLog(rutaSpec);
  const salida = openSync(log, 'w');
  let hijo;
  try {
    hijo = spawn(
      process.execPath,
      [join(import.meta.dirname, '..', 'main.js')],
      {
        detached: true,
        stdio: ['ignore', salida, salida],
        env: {
          ...process.env,
          HM_SPEC: rutaSpec,
          HM_PANEL: panel,
          HM_PORT: String(puerto),
          HM_TOKEN: token,
        },
      },
    );
  } finally {
    closeSync(salida);
  }

  let terminado = false;
  let errorLanzar: Error | undefined;
  hijo.once('exit', () => (terminado = true));
  hijo.once('error', (error) => {
    errorLanzar = error;
    terminado = true;
  });

  const limite = Date.now() + ESPERA_MAXIMA_MS;
  while (!terminado && Date.now() < limite) {
    if (await responde(puerto, token)) {
      hijo.removeAllListeners();
      hijo.unref();
      return hijo.pid as number;
    }
    await esperar(INTERVALO_MS);
  }

  if (!terminado) hijo.kill('SIGKILL');
  hijo.removeAllListeners();
  hijo.unref();
  const motivo = errorLanzar
    ? errorLanzar.message
    : terminado
      ? 'El servidor ha terminado al arrancar'
      : `El servidor no ha respondido en ${ESPERA_MAXIMA_MS / 1000} s`;
  return `${motivo}. Últimas líneas de ${log}:\n${await ultimasLineas(log)}`;
}

/** `true` si `GET /api/spec/version` con el token responde 200. */
async function responde(puerto: number, token: string): Promise<boolean> {
  try {
    const respuesta = await fetch(`http://${HOST}:${puerto}/api/spec/version`, {
      headers: { 'X-HM-Token': token },
      signal: AbortSignal.timeout(1000),
    });
    await respuesta.arrayBuffer();
    return respuesta.status === 200;
  } catch {
    return false;
  }
}

async function ultimasLineas(ruta: string): Promise<string> {
  const lineas = (await readFile(ruta, 'utf8')).trimEnd().split('\n');
  return lineas.slice(-LINEAS_DE_LOG).join('\n');
}
