import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { readFile, stat } from 'node:fs/promises';
import { ArranqueConfig } from '../config/arranque.config.js';

/** El contenido de `spec.json` ya parseado (siempre un objeto). */
export type SpecJson = Record<string, unknown>;

/** Lo que devuelve `leer()`: el JSON y la versión del fichero que lo dio. */
export interface SpecLeido {
  json: SpecJson;
  /** Texto opaco: cambia cuando cambia el fichero (`<mtimeMs>-<size>`). */
  version: string;
}

/**
 * Lee `spec.json` de forma tolerante a escrituras a medias y calcula su
 * versión. Es lo que leen los endpoints de lectura y lo que usará la
 * escritura de `vista`.
 *
 * Solo hace `stat` mientras el fichero no cambia: si la fecha de modificación
 * y el tamaño son los de la última lectura buena devuelve la cacheada sin
 * volver a leer ni a parsear. Si cambian lee y parsea; si no parsea (escritura
 * a medias, JSON roto) devuelve la última buena **con su versión**, y si no
 * hay ninguna buena lanza un 503.
 */
@Injectable()
export class SpecFileService {
  private readonly logger = new Logger(SpecFileService.name);

  /** Última lectura buena. */
  private ultimaBuena?: SpecLeido;
  /** Versión del fichero que se leyó; distinta de `ultimaBuena.version` solo tras `invalidar()`. */
  private versionLeida?: string;
  /** Versión del fichero que no se pudo parsear, para no repetirlo mientras no cambie. */
  private versionFallida?: string;
  private motivoFallo = 'no se ha podido leer';

  constructor(private readonly config: ArranqueConfig) {}

  /** El JSON de `spec.json` y su versión (ver la descripción de la clase). */
  async leer(): Promise<SpecLeido> {
    let version: string;
    try {
      const { mtimeMs, size } = await stat(this.config.spec);
      version = `${mtimeMs}-${size}`;
    } catch (error) {
      return this.devolverUltimaBuena(
        `no se puede acceder: ${mensaje(error)}`,
        true,
      );
    }

    if (this.ultimaBuena && version === this.versionLeida) {
      return this.ultimaBuena;
    }
    if (version === this.versionFallida) {
      return this.devolverUltimaBuena(this.motivoFallo, false);
    }

    try {
      const json = parsearObjeto(await readFile(this.config.spec, 'utf8'));
      this.ultimaBuena = { json, version };
      this.versionLeida = version;
      this.versionFallida = undefined;
      return this.ultimaBuena;
    } catch (error) {
      this.versionFallida = version;
      this.motivoFallo = `no es un JSON válido: ${mensaje(error)}`;
      return this.devolverUltimaBuena(this.motivoFallo, true);
    }
  }

  /** La versión de `leer()`. */
  async version(): Promise<string> {
    return (await this.leer()).version;
  }

  /**
   * Fuerza que la próxima `leer()` vuelva a leer el fichero (la fase de
   * escritura la llama tras escribir). Conserva la última lectura buena como
   * respaldo por si la relectura coge el fichero a medias.
   */
  invalidar(): void {
    this.versionLeida = undefined;
    this.versionFallida = undefined;
  }

  /** `avisar`: escribe el aviso en el log (no en cada consulta repetida del mismo fallo). */
  private devolverUltimaBuena(motivo: string, avisar: boolean): SpecLeido {
    if (this.ultimaBuena) {
      if (avisar) {
        this.logger.warn(
          `spec.json ${motivo}: se devuelve la última versión buena`,
        );
      }
      return this.ultimaBuena;
    }
    throw new ServiceUnavailableException(
      `No se puede leer ${this.config.spec} y no hay una versión buena anterior: ${motivo}`,
    );
  }
}

function parsearObjeto(texto: string): SpecJson {
  const valor: unknown = JSON.parse(texto);
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw new Error('la raíz no es un objeto');
  }
  return valor as SpecJson;
}

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
