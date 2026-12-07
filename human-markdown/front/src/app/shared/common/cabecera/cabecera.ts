import { Component, inject, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatToolbar } from '@angular/material/toolbar';

import { SpecService } from '../../../core/spec/spec.service';

@Component({
  selector: 'mlt-cabecera',
  imports: [MatToolbar, MatIconButton, MatIcon],
  templateUrl: './cabecera.html',
  styleUrl: './cabecera.scss',
})
export class Cabecera {
  protected readonly spec = inject(SpecService);

  readonly menuPulsado = output<void>();
}
