import { ChangeDetectionStrategy, Component, model } from '@angular/core';

import type { Version } from '../../../../../../../grafo/index.ts';
import {
  GrupoRadios,
  type OpcionRadio,
} from '../../../../shared/ui/componentes/grupo-radios/grupo-radios';
import { Panel } from '../../../../shared/ui/componentes/panel/panel';

/** Si se ve el código de antes de la rama o el de después. */
@Component({
  selector: 'hc-panel-version',
  imports: [GrupoRadios, Panel],
  templateUrl: './panel-version.html',
  styleUrl: './panel-version.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelVersion {
  readonly version = model.required<Version>();

  protected readonly opciones: readonly OpcionRadio<Version>[] = [
    { valor: 'antes', nombre: 'Antes' },
    { valor: 'ahora', nombre: 'Después' },
  ];
}
