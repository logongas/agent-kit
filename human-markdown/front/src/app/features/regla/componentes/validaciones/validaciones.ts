import { booleanAttribute, Component, forwardRef, input } from '@angular/core';

import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactosRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Las validaciones (VAL) en una tabla: check, id, texto, «Mensaje si falla» y ejemplos, y con `conDonde`, dónde vive cada una. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-validaciones',
  imports: [Columna, forwardRef(() => ReglaDonde), RevisionCheck, Tabla, TextoEnlazado],
  templateUrl: './validaciones.html',
  styleUrl: './validaciones.scss',
})
export class Validaciones extends ArtefactosRegla {
  /** Dentro de la ficha de una operación: los ejemplos van debajo del texto en vez de en su columna. */
  readonly enFicha = input(false, { transform: booleanAttribute });
}
