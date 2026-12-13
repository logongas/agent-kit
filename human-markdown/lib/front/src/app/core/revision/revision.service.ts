import { inject, Injectable, linkedSignal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

import { mensajesError } from '../../api/api';
import { SpecMarca } from '../../api/spec/spec.model';
import { VistaApi } from '../../api/vista/vista-api';
import { Especificacion } from '../spec/modelo';
import { SpecService } from '../spec/spec.service';

export type EstadoRevision = 'ok' | 'cambio' | 'no';

/** Recuento de artefactos por estado; `falta` = `cambio` + `no`. */
export interface Cuenta {
  ok: number;
  cambio: number;
  no: number;
  total: number;
  falta: number;
}

/**
 * Checks de revisado. Se parte de vista.revisado de la spec y cada cambio se guarda en el back (PATCH /api/vista).
 * Una marca vale si su huella coincide con la actual; si no, sale como «cambió desde que lo revisaste».
 */
@Injectable({ providedIn: 'root' })
export class RevisionService {
  private readonly spec = inject(SpecService);
  private readonly vistaApi = inject(VistaApi);
  private readonly snackBar = inject(MatSnackBar);

  private readonly marcas = linkedSignal<Especificacion | null, Record<string, SpecMarca>>({
    source: this.spec.modelo,
    computation: (m) => (m ? structuredClone(m.vista.revisado ?? {}) : {}),
  });

  has(key: string): boolean {
    return !!this.spec.modelo()?.revisables.has(key);
  }

  /** Lo que cubre la marca de este artefacto, para el título del check. */
  que(key: string): string {
    return this.spec.modelo()?.revisables.get(key)?.que ?? key;
  }

  fecha(key: string): string {
    return this.marcas()[key]?.fecha ?? '';
  }

  estado(key: string): EstadoRevision | null {
    const r = this.spec.modelo()?.revisables.get(key);
    if (!r) return null;
    const marca = this.marcas()[key];
    return !marca ? 'no' : marca.huella === r.huella ? 'ok' : 'cambio';
  }

  /** Un artefacto, y todo lo que tiene dentro. */
  private subarbol(keys: string[], out = new Set<string>()): Set<string> {
    const R = this.spec.modelo()?.revisables;
    for (const k of keys) {
      const r = R?.get(k);
      if (r && !out.has(k)) {
        out.add(k);
        this.subarbol(r.hijos, out);
      }
    }
    return out;
  }

  /** Cuántos artefactos de estos (y de lo que tienen dentro) están revisados. */
  progreso(keys: string | string[]): { hechos: number; total: number } {
    const todas = [...this.subarbol(([] as string[]).concat(keys))];
    return { hechos: todas.filter((k) => this.estado(k) === 'ok').length, total: todas.length };
  }

  /** Cuenta una a una las claves (solo el check propio de cada una; una clave desconocida cuenta como «no»). */
  cuenta(keys: string[]): Cuenta {
    const c = { ok: 0, cambio: 0, no: 0, total: keys.length, falta: 0 };
    for (const k of keys) c[this.estado(k) ?? 'no']++;
    c.falta = c.cambio + c.no;
    return c;
  }

  /**
   * Marca o desmarca un artefacto. El cambio se ve al momento y se guarda en el back; si el guardado falla se deshace
   * (solo esta clave) y se avisa. La fecha de la marca la pone el back: la local es provisional, solo para el título.
   */
  async toggle(key: string): Promise<void> {
    const modelo = this.spec.modelo();
    const r = modelo?.revisables.get(key);
    if (!r) return;
    const anterior = this.marcas()[key];
    const desmarcar = this.estado(key) === 'ok';
    this.cambiarMarca(key, desmarcar ? undefined : { huella: r.huella, fecha: new Date().toISOString().slice(0, 10) });
    try {
      const { version } = await this.vistaApi.guardar({ revisado: { [key]: desmarcar ? null : { huella: r.huella } } });
      this.spec.anotarVersion(version);
    } catch (error) {
      // Si entretanto se recargó la spec, el estado ya viene del back y no hay nada que deshacer.
      if (this.spec.modelo() === modelo) this.cambiarMarca(key, anterior);
      this.snackBar.open(`No se pudo guardar el revisado: ${mensajesError(error).join(' · ')}`, 'Cerrar', {
        duration: 6000,
      });
    }
  }

  /** Pone o quita (con `undefined`) la marca de una sola clave, sin tocar las demás. */
  private cambiarMarca(key: string, marca: SpecMarca | undefined) {
    this.marcas.update((marcas) => {
      const nuevo = { ...marcas };
      if (marca) nuevo[key] = marca;
      else delete nuevo[key];
      return nuevo;
    });
  }
}
