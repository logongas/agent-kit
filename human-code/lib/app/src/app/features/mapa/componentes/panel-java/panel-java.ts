import { ChangeDetectionStrategy, Component, model } from '@angular/core';

import { Check } from '../../../../shared/ui/componentes/check/check';
import { Panel } from '../../../../shared/ui/componentes/panel/panel';

/** Si las implementaciones de cada interfaz salen por separado o como un solo edificio con ella. */
@Component({
  selector: 'hc-panel-java',
  imports: [Check, Panel],
  templateUrl: './panel-java.html',
  styleUrl: './panel-java.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelJava {
  readonly implementaciones = model.required<boolean>();
}
