import { Component, inject } from '@angular/core';

import { SpecService } from '../../../core/spec/spec.service';

@Component({
  selector: 'mlt-pie',
  templateUrl: './pie.html',
  styleUrl: './pie.scss',
})
export class Pie {
  protected readonly spec = inject(SpecService);
}
