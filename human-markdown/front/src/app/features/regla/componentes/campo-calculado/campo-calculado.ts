import { Component } from '@angular/core';

import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Llamada } from '../../../../shared/ui/componentes/llamada/llamada';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactoRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Un campo calculado (CC): completa (check, id, el campo con su cuándo, el cálculo y los ejemplos y, con `conDonde`, dónde vive) o resumida en una línea. */
@Component({
  selector: 'mlt-campo-calculado',
  imports: [Llamada, Nota, Ref, ReglaDonde, RevisionCheck, TextoEnlazado],
  templateUrl: './campo-calculado.html',
  styleUrl: './campo-calculado.scss',
})
export class CampoCalculado extends ArtefactoRegla {}
