import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Una tarjeta blanca con su título. El contenido lo pone quien la usa. */
@Component({
  selector: 'hc-panel',
  templateUrl: './panel.html',
  styleUrl: './panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Panel {
  readonly titulo = input.required<string>();
}
