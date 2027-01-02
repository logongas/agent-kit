import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { GrafoService } from './core/grafo/grafo-service';
import { Mapa } from './features/mapa/paginas/mapa/mapa';

@Component({
  selector: 'hc-app',
  imports: [Mapa],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly lectura = inject(GrafoService).lectura;
}
