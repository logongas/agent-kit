import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

import { mensajesError } from '../../api/api';
import { VistaApi } from '../../api/vista/vista-api';
import { Especificacion, Pendiente } from '../spec/modelo';
import { huella } from '../spec/referencias';
import { SpecService } from '../spec/spec.service';

export type Decision = 'confirmado' | 'corregido' | 'respondido';
export interface DecisionPendiente {
  huella: string;
  decision: Decision;
  texto?: string;
}

const AVISOS: Record<Decision, (t?: string) => string> = {
  confirmado: () => 'Confirmado. Desaparecerá de aquí cuando Claude lo incorpore.',
  corregido: (t) => `Corrección enviada: «${t}». Desaparecerá de aquí cuando Claude la incorpore.`,
  respondido: (t) => `Respuesta enviada: «${t}». Desaparecerá de aquí cuando Claude la incorpore.`,
};

/**
 * Supuestos y preguntas ya decididos (confirmados, corregidos o respondidos y enviados a Claude). Se parte de
 * vista.pendiente de la spec y cada cambio se guarda en el back (PATCH /api/vista); si cambia el texto de uno,
 * vuelve a estar sin hacer.
 */
@Injectable({ providedIn: 'root' })
export class PendienteService {
  private readonly spec = inject(SpecService);
  private readonly vistaApi = inject(VistaApi);
  private readonly snackBar = inject(MatSnackBar);

  private readonly decididos = linkedSignal<Especificacion | null, Record<string, DecisionPendiente>>({
    source: this.spec.modelo,
    computation: (m) => (m ? structuredClone((m.vista.pendiente ?? {}) as Record<string, DecisionPendiente>) : {}),
  });

  readonly items = computed<Pendiente[]>(() => {
    const m = this.spec.modelo();
    return m ? [...m.supuestos, ...m.preguntas] : [];
  });
  readonly total = computed(() => this.items().length);
  readonly hechos = computed(() => this.items().filter((x) => this.enviado(x)).length);
  readonly texto = computed(() => `${this.hechos()}/${this.total()}`);
  readonly falta = computed(() => this.hechos() < this.total());

  enviado(x: Pendiente): boolean {
    return this.decididos()[x.id]?.huella === huella(x.texto);
  }

  decision(x: Pendiente): DecisionPendiente | null {
    return this.enviado(x) ? this.decididos()[x.id] : null;
  }

  aviso(d: { decision: Decision; texto?: string }): string {
    return AVISOS[d.decision](d.texto);
  }

  /**
   * Marca (confirmado, corregido o respondido) o desmarca (`null`) un supuesto o pregunta. El cambio se ve al
   * momento y se guarda en el back; si el guardado falla se deshace (solo este id) y se avisa.
   */
  async marcar(x: Pendiente, decision: Decision | null, texto?: string): Promise<void> {
    const modelo = this.spec.modelo();
    const anterior = this.decididos()[x.id];
    const nueva: DecisionPendiente | undefined = decision
      ? texto
        ? { huella: huella(x.texto), decision, texto }
        : { huella: huella(x.texto), decision }
      : undefined;
    this.cambiarDecision(x.id, nueva);
    try {
      const { version } = await this.vistaApi.guardar({ pendiente: { [x.id]: nueva ?? null } });
      this.spec.anotarVersion(version);
    } catch (error) {
      // Si entretanto se recargó la spec, el estado ya viene del back y no hay nada que deshacer.
      if (this.spec.modelo() === modelo) this.cambiarDecision(x.id, anterior);
      this.snackBar.open(`No se pudo guardar la decisión: ${mensajesError(error).join(' · ')}`, 'Cerrar', {
        duration: 6000,
      });
    }
  }

  /** Pone o quita (con `undefined`) la decisión de un solo id, sin tocar las demás. */
  private cambiarDecision(id: string, decision: DecisionPendiente | undefined) {
    this.decididos.update((decididos) => {
      const nuevo = { ...decididos };
      if (decision) nuevo[id] = decision;
      else delete nuevo[id];
      return nuevo;
    });
  }
}
