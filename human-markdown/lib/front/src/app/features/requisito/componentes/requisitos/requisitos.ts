import { Component } from '@angular/core';

import { Requisito } from '../../../../core/spec/modelo';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { RequisitoCobertura } from '../requisito-cobertura/requisito-cobertura';
import { RequisitoArtefacto } from '../requisito/requisito';

/** Los requisitos en una tabla con tarjeta: check, código, texto y lo que lo cubre. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-requisitos',
  imports: [Columna, RequisitoArtefacto, RequisitoCobertura, RevisionCheck, Tabla, TextoEnlazado],
  templateUrl: './requisitos.html',
  styleUrl: './requisitos.scss',
})
export class Requisitos extends Artefactos<Requisito> {
  protected readonly idFila = (requisito: Requisito): string => requisito.id;
  protected readonly askFila = (requisito: Requisito): string => `requisito ${requisito.id}`;
  /** La clase la viste `styles/s04_components`: la fila la pinta `mlt-tabla`. */
  protected readonly claseFila = (requisito: Requisito): string | null =>
    requisito.prioridad === 'fuera de alcance' ? 'c-requisito-fila--fuera' : null;
}
