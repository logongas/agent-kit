import { Component, forwardRef } from '@angular/core';

import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Llamada } from '../../../../shared/ui/componentes/llamada/llamada';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactoRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Una restricción (RES): completa (check, id, su texto, el mensaje de «Mensaje si falla» y los ejemplos y, con `conDonde`, dónde vive), como chip «código · texto» (`resumido`) o solo con su código (`solo-codigo`). */
@Component({
  selector: 'mlt-restriccion',
  imports: [ChipResumido, Llamada, Ref, forwardRef(() => ReglaDonde), RevisionCheck, TextoEnlazado],
  templateUrl: './restriccion.html',
  styleUrl: './restriccion.scss',
})
export class Restriccion extends ArtefactoRegla {}
