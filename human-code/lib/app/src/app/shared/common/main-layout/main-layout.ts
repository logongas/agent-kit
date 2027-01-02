import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * El marco de la pantalla. Ocupa la ventana entera y solo coloca: lo que va en cada sitio lo pone la página, con los
 * atributos `cabecera`, `menu`, `filtros` y `barra`. Lo que no lleva ninguno va en el centro.
 */
@Component({
  selector: 'hc-main-layout',
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainLayout {}
