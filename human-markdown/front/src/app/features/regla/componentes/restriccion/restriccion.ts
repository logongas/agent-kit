import { Component } from '@angular/core';

import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Llamada } from '../../../../shared/ui/componentes/llamada/llamada';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactoRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Una restricción (RES): completa (check, id, su texto, el mensaje de «Si no» y los ejemplos y, con `conDonde`, dónde vive) o resumida en una línea. */
@Component({
  selector: 'mlt-restriccion',
  imports: [Llamada, Ref, ReglaDonde, RevisionCheck, TextoEnlazado],
  templateUrl: './restriccion.html',
  styleUrl: './restriccion.scss',
})
export class Restriccion extends ArtefactoRegla {}
