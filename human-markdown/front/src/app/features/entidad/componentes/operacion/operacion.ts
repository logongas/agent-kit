import { Component, computed, input } from '@angular/core';

import { Operacion } from '../../../../core/spec/modelo';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { GrupoReglas } from '../../../regla/componentes/grupo-reglas/grupo-reglas';

/** Una operación de una entidad: quién la hace, qué puede enviar, qué comprueba antes y qué hace después; o que no se permite. */
@Component({
  selector: 'mlt-operacion',
  imports: [Chip, GrupoReglas, Nota, Ref, RevisionCheck, Tarjeta, TextoEnlazado],
  templateUrl: './operacion.html',
  styleUrl: './operacion.scss',
})
export class OperacionFicha {
  readonly operacion = input.required<Operacion>();
  /** El título lleva delante la entidad: «Entidad › nombre». */
  readonly conEntidad = input(false);
  /** No pone el `id` (la operación sale en un sitio donde ya hay otro con ese id). */
  readonly sinId = input(false);

  protected readonly titulo = computed(() => {
    const o = this.operacion();
    return this.conEntidad() ? `${o.entidad} › ${o.nombre}` : o.nombre;
  });
  protected readonly claveRevision = computed(() => `accion:${this.operacion().key}`);
  protected readonly noPermitida = computed(() => !!this.operacion().no || this.operacion().implicita);
  protected readonly askNoPermitida = computed(() => `operación ${this.operacion().nombre} de ${this.operacion().entidad}`);
  protected readonly ask = computed(() => `acción ${this.operacion().nombre} de ${this.operacion().entidad}`);
  protected readonly id = computed(() => (this.sinId() ? null : this.operacion().key));
  protected readonly sinReglas = computed(() => {
    const o = this.operacion();
    return !o.valida.length && !o.hace.length && !o.alcance;
  });
}
