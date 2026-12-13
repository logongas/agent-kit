import { booleanAttribute, Component, forwardRef, input } from '@angular/core';

import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactosRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Los campos calculados (CC) en una tabla: check, id, cuándo, cálculo y ejemplos, y con `conDonde`, dónde vive cada una. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-campos-calculados',
  imports: [Columna, forwardRef(() => ReglaDonde), RevisionCheck, Tabla, TextoEnlazado],
  templateUrl: './campos-calculados.html',
  styleUrl: './campos-calculados.scss',
})
export class CamposCalculados extends ArtefactosRegla {
  /** Dentro de la ficha de una entidad: menos columnas, con los ejemplos debajo del texto. */
  readonly enFicha = input(false, { transform: booleanAttribute });
}
