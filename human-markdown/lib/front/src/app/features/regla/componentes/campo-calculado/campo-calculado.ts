import { Component, computed, forwardRef } from '@angular/core';

import { textoPlano } from '../../../../core/spec/referencias';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Llamada } from '../../../../shared/ui/componentes/llamada/llamada';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactoRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Un campo calculado (CC): completa (check, id, el campo con su cuándo, el cálculo y los ejemplos y, con `conDonde`, dónde vive), como chip «código · texto» (`resumido`) o solo con su código (`solo-codigo`). */
@Component({
  selector: 'mlt-campo-calculado',
  imports: [ChipResumido, Llamada, Nota, Ref, forwardRef(() => ReglaDonde), RevisionCheck, TextoEnlazado],
  templateUrl: './campo-calculado.html',
  styleUrl: './campo-calculado.scss',
})
export class CampoCalculado extends ArtefactoRegla {
  /** El chip del `resumido` pone «campo · cuando», como el `completo`, y no el texto. */
  protected override readonly textoResumido = computed(() => `${this.artefacto().campo ?? ''} · ${textoPlano(this.artefacto().cuando)}`);
}
