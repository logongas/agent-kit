import { DestroyRef, inject, Injectable, linkedSignal, Signal } from '@angular/core';

import { SpecApi } from '../../api/spec/spec-api';
import { SpecJson } from '../../api/spec/spec.model';
import { Especificacion } from './modelo';

/** Cada cuántos milisegundos se pregunta al back por la versión del spec.json. */
export const INTERVALO_VERSION_MS = 2000;

/**
 * La especificación cargada del API y su modelo con las referencias cruzadas. Pregunta la versión del spec.json al
 * crearse y luego cada `INTERVALO_VERSION_MS` y, si ha cambiado, lo vuelve a leer sin tapar la pantalla.
 *
 * Línea base: el spec.json que se carga y la primera versión que se conoce no se piden a la vez, así que no se puede
 * saber si coinciden (un cambio entre una y otra se perdería). Por eso, con la primera versión conocida se hace una
 * única recarga: la petición sale ya con esa versión conocida y cualquier cambio posterior se ve como un cambio de
 * versión.
 */
@Injectable({ providedIn: 'root' })
export class SpecService {
  private readonly api = inject(SpecApi);

  readonly recurso = this.api.getSpec();

  /**
   * `null` mientras carga por primera vez o si nunca ha cargado. Si una recarga falla, conserva el último modelo
   * bueno (un `httpResource` en error no tiene valor).
   */
  readonly modelo: Signal<Especificacion | null> = linkedSignal<
    SpecJson | null | undefined,
    Especificacion | null
  >({
    // `undefined` = el recurso no tiene valor ahora; `null` = tiene valor y es nulo.
    source: () => (this.recurso.hasValue() ? (this.recurso.value() ?? null) : undefined),
    computation: (json, previous) =>
      json === undefined ? (previous?.value ?? null) : json ? new Especificacion(json) : null,
  }).asReadonly();

  /** La última versión del spec.json que se conoce; `null` hasta la primera respuesta. */
  private versionConocida: string | null = null;
  /**
   * Falta una recarga del spec.json: la de la línea base (no hay garantía de que lo cargado sea de la versión
   * conocida), la de un cambio de versión o la de una carga fallida. Se mantiene hasta que `reload()` consigue
   * lanzarla (no puede mientras el recurso está cargando).
   */
  private recargaPendiente = true;
  /** Hay una consulta de versión en vuelo: no se lanza otra encima. */
  private consultando = false;
  /** Sube con `anotarVersion` para descartar la consulta que estaba en vuelo. */
  private generacion = 0;

  constructor() {
    // La primera consulta sale ya, sin esperar un intervalo: cuanto antes se conoce la versión, menos ventana hay.
    void this.comprobarVersion();
    const intervalo = setInterval(() => void this.comprobarVersion(), INTERVALO_VERSION_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(intervalo));
  }

  /**
   * Da por conocida esta versión (la que devuelve una escritura propia, como `PATCH /api/vista`) para que no
   * provoque una recarga del spec.json. Descarta la consulta de versión que estuviera en vuelo.
   */
  anotarVersion(version: string): void {
    this.versionConocida = version;
    this.generacion++;
  }

  /** Un tick del polling: si la versión cambia, la carga falló o falta la línea base, vuelve a leer el spec.json. */
  private async comprobarVersion(): Promise<void> {
    if (this.consultando) return;
    this.consultando = true;
    const generacion = this.generacion;
    try {
      const { version } = await this.api.version();
      if (generacion !== this.generacion) return;
      const cambio = this.versionConocida !== null && version !== this.versionConocida;
      this.versionConocida = version;
      if (cambio || this.recurso.status() === 'error') this.recargaPendiente = true;
      // `reload()` devuelve `false` si el recurso está cargando: se queda pendiente para el siguiente tick.
      if (this.recargaPendiente && this.recurso.reload()) this.recargaPendiente = false;
    } catch {
      // Back parado o sin red: se ignora y se vuelve a intentar en el siguiente tick.
    } finally {
      this.consultando = false;
    }
  }

  /** El modelo, para las páginas que se pintan cuando ya ha cargado (`mlt-recurso` en el marco). */
  get m(): Especificacion {
    const m = this.modelo();
    if (!m) throw new Error('La especificación aún no se ha cargado');
    return m;
  }
}
