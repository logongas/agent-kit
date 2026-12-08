import { Component, forwardRef } from '@angular/core';

import { Escenario } from '../../../../core/spec/modelo';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { EscenarioArtefacto } from '../escenario/escenario';

/** Los escenarios, completos y uno debajo de otro. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-escenarios',
  imports: [forwardRef(() => EscenarioArtefacto)],
  templateUrl: './escenarios.html',
  styleUrl: './escenarios.scss',
})
export class Escenarios extends Artefactos<Escenario> {}
