import { ChangeDetectionStrategy, Component } from '@angular/core';

import {
  GrupoRadios,
  type OpcionRadio,
} from '../../../../shared/ui/componentes/grupo-radios/grupo-radios';
import { Panel } from '../../../../shared/ui/componentes/panel/panel';

const PENDIENTE = { apagada: true, nota: 'más adelante' };

/** Qué mide la altura de un edificio. Solo está la primera, así que no avisa de nada. */
@Component({
  selector: 'hc-panel-altura',
  imports: [GrupoRadios, Panel],
  templateUrl: './panel-altura.html',
  styleUrl: './panel-altura.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelAltura {
  protected readonly opciones: readonly OpcionRadio[] = [
    { valor: 'cambiadas', nombre: 'Líneas cambiadas' },
    { valor: 'todas', nombre: 'Todas las líneas', ...PENDIENTE },
    { valor: 'cc', nombre: 'CC', ...PENDIENTE },
    { valor: 'crap', nombre: 'CRAP', ...PENDIENTE },
  ];
}
