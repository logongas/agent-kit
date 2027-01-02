import { ChangeDetectionStrategy, Component, model } from '@angular/core';

import { Check } from '../../../../shared/ui/componentes/check/check';
import { Panel } from '../../../../shared/ui/componentes/panel/panel';

/** Qué flechas salen de lo seleccionado o de lo que está bajo el ratón. */
@Component({
  selector: 'hc-panel-flechas',
  imports: [Check, Panel],
  templateUrl: './panel-flechas.html',
  styleUrl: './panel-flechas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelFlechas {
  readonly loQueUsa = model.required<boolean>();
  readonly quienLoUsa = model.required<boolean>();
}
