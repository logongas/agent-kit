import { booleanAttribute, Component, forwardRef, input } from '@angular/core';

import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Llamada } from '../../../../shared/ui/componentes/llamada/llamada';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactosRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Las validaciones (VAL) en una tabla: check, id, texto, «Si no» y ejemplos, y con `conDonde`, dónde vive cada una. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-validaciones',
  imports: [Columna, Llamada, Ref, forwardRef(() => ReglaDonde), RevisionCheck, Tabla, TextoEnlazado],
  templateUrl: './validaciones.html',
  styleUrl: './validaciones.scss',
})
export class Validaciones extends ArtefactosRegla {
  /** Dentro de la ficha de una operación: los ejemplos van debajo del texto en vez de en su columna. */
  readonly enFicha = input(false, { transform: booleanAttribute });
}
