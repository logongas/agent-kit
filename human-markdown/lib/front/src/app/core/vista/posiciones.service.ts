import { inject, Injectable, linkedSignal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

import { mensajesError } from '../../api/api';
import { SpecPosicion } from '../../api/spec/spec.model';
import { VistaApi } from '../../api/vista/vista-api';
import { centrarPosiciones } from '../../shared/ui/componentes/diagrama/diagrama-layout';
import { Especificacion } from '../spec/modelo';
import { SpecService } from '../spec/spec.service';

/** Posición de cada nodo de un diagrama, por su id. */
export type Posiciones = Record<string, SpecPosicion>;

/**
 * Posiciones de las cajas de los diagramas. Se parte de vista.posiciones de la spec y cada cambio se guarda en el
 * back (PATCH /api/vista); si no hay nada para un diagrama, la colocación es automática (`null`).
 * La clave de un diagrama es `vista[/segmento]` (`diagramas-entidades/Cuentas`), la misma que usa spec.json.
 */
@Injectable({ providedIn: 'root' })
export class PosicionesService {
  private readonly spec = inject(SpecService);
  private readonly vistaApi = inject(VistaApi);
  private readonly snackBar = inject(MatSnackBar);

  private readonly guardadas = linkedSignal<Especificacion | null, Record<string, Posiciones>>({
    source: this.spec.modelo,
    computation: (m) => (m ? structuredClone(m.vista.posiciones ?? {}) : {}),
  });

  /** Las escrituras de un mismo diagrama se pisan entre sí, así que van una detrás de otra y en orden. */
  private cola: Promise<void> = Promise.resolve();

  /** Posiciones del diagrama, o `null` si hay que colocarlo automáticamente. `{}` también es automática. */
  posiciones(clave: string): Posiciones | null {
    return this.guardadas()[clave] ?? null;
  }

  /**
   * Recuerda las posiciones (redondeadas) de un diagrama y las guarda en el back. Se llama una vez por gesto (al
   * soltar la caja). Si el guardado falla se avisa, pero las posiciones locales se quedan.
   */
  guardar(clave: string, posiciones: Posiciones): Promise<void> {
    const redondeadas: Posiciones = Object.fromEntries(
      Object.entries(posiciones).map(([id, p]) => [id, { x: Math.round(p.x), y: Math.round(p.y) }]),
    );
    this.guardadas.update((g) => ({ ...g, [clave]: redondeadas }));
    return this.enviar(clave, redondeadas);
  }

  /** Centra el diagrama en horizontal y lo sube arriba sin cambiar las posiciones relativas de sus cajas, y lo guarda. */
  centrar(clave: string): Promise<void> {
    const actuales = this.posiciones(clave);
    if (!actuales || Object.keys(actuales).length === 0) return Promise.resolve();
    return this.guardar(clave, centrarPosiciones(actuales));
  }

  /** `true` si el diagrama tiene alguna posición efectiva. */
  personalizada(clave: string): boolean {
    return Object.keys(this.posiciones(clave) ?? {}).length > 0;
  }

  private enviar(clave: string, valor: Posiciones | null): Promise<void> {
    const modelo = this.spec.modelo();
    if (!modelo) return Promise.resolve();
    const envio = this.cola.then(async () => {
      try {
        const { version } = await this.vistaApi.guardar({ posiciones: { [clave]: valor } });
        this.spec.anotarVersion(version);
      } catch (error) {
        this.snackBar.open(`No se pudieron guardar las posiciones: ${mensajesError(error).join(' · ')}`, 'Cerrar', {
          duration: 6000,
        });
      }
    });
    this.cola = envio;
    return envio;
  }
}
