import { Component } from '@angular/core';

import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Llamada } from '../../../../shared/ui/componentes/llamada/llamada';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactoRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Una regla de negocio (RN): completa (check, id, su texto y los ejemplos y, con `conDonde`, dónde vive) o resumida en una línea. */
@Component({
  selector: 'mlt-regla-negocio',
  imports: [Llamada, Ref, ReglaDonde, RevisionCheck, TextoEnlazado],
  templateUrl: './regla-negocio.html',
  styleUrl: './regla-negocio.scss',
})
export class ReglaNegocio extends ArtefactoRegla {}
