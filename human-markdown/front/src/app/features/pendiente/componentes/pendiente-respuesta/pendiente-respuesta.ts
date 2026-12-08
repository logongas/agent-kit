import { Component, computed, inject, input, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';

import { mensajesError } from '../../../../api/api';
import { PeticionService } from '../../../../core/peticion/peticion.service';
import { Decision, PendienteService } from '../../../../core/revision/pendiente.service';
import { Pendiente } from '../../../../core/spec/modelo';
import { CampoEdicion } from '../../../../shared/ui/componentes/campo-edicion/campo-edicion';
import { Mensajes } from '../../../../shared/ui/componentes/mensajes/mensajes';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { nombreDePendiente } from '../pendiente-comun';

/**
 * Contestar un supuesto (confirmar o corregir) o una pregunta abierta (responder) y enviarlo al agente; ya enviado, dice
 * qué se envió. Lo usan el pendiente completo y la tabla de pendientes. El borrador es de cada instancia.
 */
@Component({
  selector: 'mlt-pendiente-respuesta',
  imports: [MatButton, CampoEdicion, Mensajes, Nota],
  templateUrl: './pendiente-respuesta.html',
  styleUrl: './pendiente-respuesta.scss',
  host: { class: 'c-pendiente-respuesta l-flex l-flex--direction-column l-flex--gap-2' },
})
export class PendienteRespuesta {
  private readonly pendientes = inject(PendienteService);
  private readonly peticion = inject(PeticionService);

  readonly pendiente = input.required<Pendiente>();

  protected readonly escribiendo = signal(false);
  protected readonly texto = signal('');
  protected readonly errores = signal<string[]>([]);
  protected readonly enviando = signal(false);

  protected readonly esPregunta = computed(() => this.pendiente().tipo === 'Q');
  protected readonly decision = computed(() => this.pendientes.decision(this.pendiente()));
  protected readonly aviso = computed(() => {
    const d = this.decision();
    return d ? this.pendientes.aviso(d) : '';
  });
  protected readonly campoVisible = computed(() => this.esPregunta() || this.escribiendo());

  protected confirmar(): Promise<void> {
    const id = this.pendiente().id;
    return this.enviar(
      `Supuesto confirmado.\nDéjalo escrito donde corresponda en la spec (si aún no lo está) y quita ${id} de «Supuestos».`,
      'confirmado',
    );
  }

  protected corregir(): void {
    this.escribiendo.set(true);
  }

  protected enviarTexto(): Promise<void> {
    const texto = this.texto().trim();
    if (!texto || this.enviando()) return Promise.resolve();
    const id = this.pendiente().id;
    return this.esPregunta()
      ? this.enviar(
          `Respuesta: ${texto}\nIncorpora la respuesta donde corresponda en la spec y quita ${id} de «Preguntas abiertas».`,
          'respondido',
          texto,
        )
      : this.enviar(
          `Supuesto corregido: ${texto}\nCambia la spec donde corresponda según esta corrección y quita ${id} de «Supuestos».`,
          'corregido',
          texto,
        );
  }

  /** El contexto es el de la vista Pendiente, se conteste desde donde se conteste. */
  private async enviar(pedido: string, decision: Decision, texto?: string): Promise<void> {
    const p = this.pendiente();
    const contexto = ['vista «Pendiente»', `${nombreDePendiente(p)} ${p.id} «${p.texto}»`];
    this.enviando.set(true);
    try {
      await this.peticion.enviar(contexto, pedido);
      await this.pendientes.marcar(p, decision, texto);
      this.escribiendo.set(false);
      this.texto.set('');
      this.errores.set([]);
    } catch (error) {
      this.errores.set(mensajesError(error));
    } finally {
      this.enviando.set(false);
    }
  }
}
