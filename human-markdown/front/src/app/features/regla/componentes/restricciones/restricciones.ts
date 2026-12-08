import { booleanAttribute, Component, forwardRef, input } from '@angular/core';

import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Llamada } from '../../../../shared/ui/componentes/llamada/llamada';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactosRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Las restricciones (RES) en una tabla: check, id, texto, «Si no» y ejemplos, y con `conDonde`, dónde vive cada una. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-restricciones',
  imports: [Columna, Llamada, Ref, forwardRef(() => ReglaDonde), RevisionCheck, Tabla, TextoEnlazado],
  templateUrl: './restricciones.html',
  styleUrl: './restricciones.scss',
})
export class Restricciones extends ArtefactosRegla {
  /** Dentro de la ficha de una entidad: menos columnas, con los ejemplos debajo del texto. */
  readonly enFicha = input(false, { transform: booleanAttribute });
}
