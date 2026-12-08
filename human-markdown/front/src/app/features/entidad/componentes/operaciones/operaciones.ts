import { Component, forwardRef } from '@angular/core';

import { Operacion } from '../../../../core/spec/modelo';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { OperacionFicha } from '../operacion/operacion';

/** Las operaciones, completas y una debajo de otra. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-operaciones',
  imports: [forwardRef(() => OperacionFicha)],
  templateUrl: './operaciones.html',
  styleUrl: './operaciones.scss',
})
export class Operaciones extends Artefactos<Operacion> {}
