import { Component } from '@angular/core';

import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactosRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Los campos calculados (CC) en una tabla: check, id, campo, cuándo, cálculo y ejemplos, y con `conDonde`, dónde vive cada una. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-campos-calculados',
  imports: [Columna, Ref, ReglaDonde, RevisionCheck, Tabla, TextoEnlazado],
  templateUrl: './campos-calculados.html',
  styleUrl: './campos-calculados.scss',
})
export class CamposCalculados extends ArtefactosRegla {}
