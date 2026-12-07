import { Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { escribirAtomico, textoJson } from '../common/escritura-atomica.js';
import { conLock } from '../common/lock.js';
import { ArranqueConfig } from '../config/arranque.config.js';
import type {
  SpecPendienteDecidido,
  SpecPunto,
} from '../conversion/spec.model.js';
import { SpecFileService } from '../spec/spec-file.service.js';

/**
 * Lo que la persona cambia en la `vista`. Cada mapa va de clave a valor; un
 * `null` borra esa clave. Lo que no aparece no se toca.
 */
export interface CambiosVista {
  /** `revisado[clave] = { huella }`: el back pone la fecha (hoy). */
  revisado?: Record<string, { huella: string } | null>;
  /** `pendiente[id]`: supuesto o pregunta decidido. */
  pendiente?: Record<string, SpecPendienteDecidido | null>;
  /** `posiciones[claveDiagrama]` reemplaza todo el mapa de ese diagrama. */
  posiciones?: Record<string, Record<string, SpecPunto> | null>;
}

/** Lo que devuelve `aplicar`: la versión del `spec.json` ya escrito. */
export interface VistaAplicada {
  version: string;
}

type Mapa = Record<string, unknown>;

/**
 * Guarda en `vista` de `spec.json` lo que hace la persona sin pisar lo que haya
 * escrito `build` ni otra petición a la vez: todo ocurre dentro de `conLock`,
 * releyendo el fichero del disco (no la caché de `SpecFileService`).
 */
@Injectable()
export class VistaService {
  constructor(
    private readonly config: ArranqueConfig,
    private readonly specFile: SpecFileService,
  ) {}

  /**
   * Fusiona `cambios` en la `vista` (creándola si falta), escribe `spec.json`
   * de forma atómica y devuelve la versión del fichero escrito. El resto del
   * JSON queda igual (mismo orden de claves). Si al borrar se vacía un mapa,
   * se queda como `{}`.
   *
   * Lanza un error, sin escribir, si el fichero del disco no es un objeto JSON.
   */
  async aplicar(cambios: CambiosVista): Promise<VistaAplicada> {
    return conLock(this.config.spec, async () => {
      const spec = await this.leerDelDisco();
      const vista = objetoONuevo(spec['vista']);

      fusionar(vista, 'revisado', cambios.revisado, ({ huella }) => ({
        huella,
        fecha: fechaHoy(),
      }));
      fusionar(vista, 'pendiente', cambios.pendiente, (valor) => valor);
      fusionar(vista, 'posiciones', cambios.posiciones, (valor) => valor);

      spec['vista'] = vista;
      await escribirAtomico(this.config.spec, textoJson(spec));
      this.specFile.invalidar();
      return { version: await this.specFile.version() };
    });
  }

  /** `spec.json` tal como está en el disco ahora mismo. */
  private async leerDelDisco(): Promise<Mapa> {
    const texto = await readFile(this.config.spec, 'utf8');
    let valor: unknown;
    try {
      valor = JSON.parse(texto);
    } catch (error) {
      throw new Error(
        `No se puede guardar la vista: ${this.config.spec} no es un JSON válido (${error instanceof Error ? error.message : String(error)})`,
      );
    }
    if (!esObjeto(valor)) {
      throw new Error(
        `No se puede guardar la vista: ${this.config.spec} no es un objeto JSON`,
      );
    }
    return valor;
  }
}

/** La fecha local de hoy como `AAAA-MM-DD` (los tests la fijan con `vi.setSystemTime`). */
export function fechaHoy(): string {
  const ahora = new Date();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

function esObjeto(valor: unknown): valor is Mapa {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/** El objeto si lo es; si no (falta o es de otro tipo), uno vacío. */
function objetoONuevo(valor: unknown): Mapa {
  return esObjeto(valor) ? valor : {};
}

/**
 * Aplica `cambios` al mapa `vista[nombre]`: `null` borra la clave, otro valor la guarda.
 * Las claves se guardan y se borran como propiedades propias (`defineProperty`):
 * con `mapa[clave] = …` una clave `__proto__` cambiaría el prototipo del mapa y
 * no se guardaría.
 */
function fusionar<T>(
  vista: Mapa,
  nombre: string,
  cambios: Record<string, T | null> | undefined,
  convertir: (valor: T) => unknown,
): void {
  if (cambios === undefined) {
    return;
  }
  const mapa = objetoONuevo(vista[nombre]);
  for (const [clave, valor] of Object.entries(cambios)) {
    if (valor === null) {
      Reflect.deleteProperty(mapa, clave);
    } else {
      Object.defineProperty(mapa, clave, {
        value: convertir(valor),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  vista[nombre] = mapa;
}
