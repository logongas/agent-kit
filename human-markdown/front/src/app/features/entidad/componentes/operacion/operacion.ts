import { Component, computed, forwardRef, inject, input } from '@angular/core';

import { RevisionService } from '../../../../core/revision/revision.service';
import { rutaDeEntidad } from '../../../../core/spec/enlaces';
import { Operacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { ActorArtefacto } from '../../../actor/componentes/actor/actor';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { CABECERAS_REGLAS } from '../../../regla/componentes/regla-comun';
import { ReglasNegocio } from '../../../regla/componentes/reglas-negocio/reglas-negocio';
import { Validaciones } from '../../../regla/componentes/validaciones/validaciones';

/**
 * Una operación de una entidad. Completa: quién la hace, qué ve, qué comprueba antes y qué hace después; o que no se permite.
 * Resumida: el chip «Entidad › Operación» que lleva a la ficha de la entidad.
 */
@Component({
  selector: 'mlt-operacion',
  imports: [
    forwardRef(() => ActorArtefacto),
    ChipResumido,
    Nota,
    forwardRef(() => Ref),
    forwardRef(() => ReglasNegocio),
    RevisionCheck,
    RevisionProgreso,
    Tarjeta,
    forwardRef(() => TextoEnlazado),
    forwardRef(() => Validaciones),
  ],
  templateUrl: './operacion.html',
  styleUrl: './operacion.scss',
})
export class OperacionFicha extends Artefacto<Operacion> {
  private readonly spec = inject(SpecService);
  private readonly revision = inject(RevisionService);

  /** El título lleva delante la entidad: «Entidad › nombre». Solo en el estilo `completo` (el resumido la lleva siempre). */
  readonly conEntidad = input(false);

  protected readonly cabeceras = CABECERAS_REGLAS;

  protected readonly titulo = computed(() => {
    const o = this.artefacto();
    return this.conEntidad() ? `${o.entidad} › ${o.nombre}` : o.nombre;
  });
  /** Quiénes la hacen, para sus chips. */
  protected readonly actores = computed(() => this.spec.m.actoresDe(this.artefacto().actores));
  protected readonly noPermitida = computed(() => !!this.artefacto().no || this.artefacto().implicita);
  protected readonly sinReglas = computed(() => {
    const o = this.artefacto();
    return !o.valida.length && !o.hace.length && !o.alcance;
  });
  /** El enlace del chip resumido: la ficha de la entidad (con la operación en la consulta, para abrirla en ella). */
  protected readonly ruta = computed(() => rutaDeEntidad(this.artefacto().entidad));
  protected readonly tituloEnlace = computed(() => `Acción ${this.artefacto().nombre} de ${this.artefacto().entidad}`);

  readonly claveRevision = computed(() => `accion:${this.artefacto().key}`);
  /** El «0/5» va detrás del nombre, y solo si la operación tiene reglas que revisar dentro. */
  protected readonly conProgreso = computed(() => this.revision.progreso(this.claveRevision()).total > 1);
  /** Solo la tarjeta de una operación permitida es el objetivo del flash, y solo si no se pide `sinId`. */
  readonly idDom = computed(() => (this.estilo() === 'resumido' || this.sinId() || this.noPermitida() ? null : this.artefacto().key));
  /** Una operación permitida se nombra «acción»; una que no se permite, «operación». */
  readonly ask = computed(() => `${this.noPermitida() ? 'operación' : 'acción'} ${this.artefacto().nombre} de ${this.artefacto().entidad}`);
}
