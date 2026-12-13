import { Component, computed, forwardRef, inject } from '@angular/core';

import { PendienteService } from '../../../../core/revision/pendiente.service';
import { rutaDeReferencia } from '../../../../core/spec/enlaces';
import { Pendiente } from '../../../../core/spec/modelo';
import { textoPlano } from '../../../../core/spec/referencias';
import { Artefacto, EstiloArtefacto } from '../../../../shared/common/artefacto/artefacto';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { Check } from '../../../../shared/ui/componentes/check/check';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { tonoDeTipo } from '../../../referencia/componentes/chip-tipo/chip-tipo';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { askDePendiente, tituloCheckPendiente } from '../pendiente-comun';
import { PendienteRespuesta } from '../pendiente-respuesta/pendiente-respuesta';

/**
 * Un supuesto o una pregunta abierta. Completo: el check automático, la referencia, el texto y cómo contestarlo.
 * Resumido: el chip «S-nn · texto» recortado que lleva a él. Solo código: `mlt-ref`. No tiene check de revisión.
 */
@Component({
  selector: 'mlt-pendiente',
  imports: [Check, ChipResumido, Nota, PendienteRespuesta, forwardRef(() => Ref), forwardRef(() => TextoEnlazado)],
  templateUrl: './pendiente.html',
  styleUrl: './pendiente.scss',
})
export class PendienteArtefacto extends Artefacto<Pendiente, EstiloArtefacto> {
  private readonly pendientes = inject(PendienteService);

  readonly claveRevision = computed(() => '');
  readonly idDom = computed(() => (this.estilo() === 'completo' && !this.sinId() ? this.artefacto().id : null));
  readonly ask = computed(() => askDePendiente(this.artefacto()));

  /** El texto sin marcas, el enlace y el tono del chip resumido. */
  protected readonly textoChip = computed(() => textoPlano(this.artefacto().texto));
  protected readonly ruta = computed(() => rutaDeReferencia(this.artefacto().id));
  protected readonly tonoChip = computed(() => tonoDeTipo(this.artefacto().tipo));

  protected readonly enviado = computed(() => this.pendientes.enviado(this.artefacto()));
  protected readonly tituloCheck = computed(() => tituloCheckPendiente(this.artefacto(), this.enviado()));
}
