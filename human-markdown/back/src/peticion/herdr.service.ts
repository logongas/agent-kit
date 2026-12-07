import {
  BadGatewayException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { EJECUTAR_PROCESO, type EjecutarProceso } from './ejecutar-proceso.js';

/** Lo que herdr sabe del agente de un panel. */
export interface AgentePanel {
  /** Nombre del agente (`claude`). */
  agente?: string;
  /** Estado del agente (`idle`, `working`, `blocked`...). */
  estado?: string;
}

/** Lo que devuelve `enviar`: la salida de herdr, si trae algo. */
export interface PeticionEnviada {
  aviso?: string;
}

const PROGRAMA = 'herdr';

/**
 * Todas las llamadas a `herdr` están aquí, para sustituirlas en los tests. Los
 * argumentos van separados, nunca por shell, y no se espera a que el agente
 * termine (sin `--wait`).
 */
@Injectable()
export class HerdrService {
  constructor(
    @Inject(EJECUTAR_PROCESO) private readonly ejecutar: EjecutarProceso,
  ) {}

  /**
   * Manda `mensaje` al agente del `panel` con `herdr agent prompt`. Si el agente
   * espera un permiso (`agent_blocked`) lanza un 409; cualquier otro fallo, un 502.
   */
  async enviar(panel: string, mensaje: string): Promise<PeticionEnviada> {
    try {
      const { stdout } = await this.ejecutar(PROGRAMA, [
        'agent',
        'prompt',
        panel,
        mensaje,
      ]);
      const aviso = stdout.trim();
      return aviso === '' ? {} : { aviso };
    } catch (error) {
      const salida = detalleError(error);
      if (salida.stderr.includes('agent_blocked')) {
        throw new ConflictException(
          'El agente está esperando un permiso; respóndele en herdr y vuelve a enviar.',
        );
      }
      throw new BadGatewayException(salida.texto);
    }
  }

  /**
   * El agente del `panel` según `herdr agent get`. `null` si el panel no existe
   * o no tiene agente; cualquier otro fallo es un 502.
   */
  async agente(panel: string): Promise<AgentePanel | null> {
    let stdout: string;
    try {
      ({ stdout } = await this.ejecutar(PROGRAMA, ['agent', 'get', panel]));
    } catch (error) {
      const salida = detalleError(error);
      if (salida.stderr.includes('agent_not_found')) {
        return null;
      }
      throw new BadGatewayException(salida.texto);
    }

    const agente = leerAgente(stdout);
    if (agente === undefined) {
      throw new BadGatewayException(
        `Respuesta inesperada de herdr: ${stdout.trim() || '(vacía)'}`,
      );
    }
    return agente;
  }
}

/** El `stderr` de un error de `execFile` y el texto con el que contárselo al cliente. */
function detalleError(error: unknown): { stderr: string; texto: string } {
  const stderr =
    typeof (error as { stderr?: unknown } | null)?.stderr === 'string'
      ? (error as { stderr: string }).stderr.trim()
      : '';
  const mensaje = error instanceof Error ? error.message : String(error);
  return { stderr, texto: stderr || mensaje };
}

/**
 * Lee `{"result":{"agent":{"agent":"claude","agent_status":"idle",...}}}`.
 * `null` si el resultado no trae agente; `undefined` si no es JSON de herdr.
 */
function leerAgente(stdout: string): AgentePanel | null | undefined {
  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  const resultado = (json as { result?: unknown } | null)?.result;
  if (typeof resultado !== 'object' || resultado === null) {
    return undefined;
  }
  const info = (resultado as { agent?: unknown }).agent;
  if (typeof info !== 'object' || info === null) {
    return null;
  }
  const { agent, agent_status: estado } = info as {
    agent?: unknown;
    agent_status?: unknown;
  };
  const respuesta: AgentePanel = {};
  if (typeof agent === 'string' && agent !== '') respuesta.agente = agent;
  if (typeof estado === 'string' && estado !== '') respuesta.estado = estado;
  return respuesta.agente === undefined ? null : respuesta;
}
