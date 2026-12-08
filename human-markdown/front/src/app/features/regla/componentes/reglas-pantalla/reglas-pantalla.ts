import { booleanAttribute, Component, forwardRef, input } from '@angular/core';

import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactosRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Las reglas de pantalla (RUI) en una tabla: check, id, texto y ejemplos, y con `conDonde`, dónde vive cada una. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-reglas-pantalla',
  imports: [Columna, Ref, forwardRef(() => ReglaDonde), RevisionCheck, Tabla, TextoEnlazado],
  templateUrl: './reglas-pantalla.html',
  styleUrl: './reglas-pantalla.scss',
})
export class ReglasPantalla extends ArtefactosRegla {
  /** Dentro de la ficha de una pantalla: los ejemplos van debajo del texto en vez de en su columna. */
  readonly enFicha = input(false, { transform: booleanAttribute });
}
