import { NgTemplateOutlet } from '@angular/common';
import { Component, forwardRef, input } from '@angular/core';

import { Pantalla } from '../../../../core/spec/modelo';
import { WireframeComponente } from '../wireframe-componente/wireframe-componente';

/** Boceto de baja fidelidad de una pantalla (o su miniatura, un diálogo o un dibujo de sistema). */
@Component({
  selector: 'mlt-wireframe',
  imports: [NgTemplateOutlet, forwardRef(() => WireframeComponente)],
  templateUrl: './wireframe.html',
  styleUrls: ['./wireframe.scss', './wireframe-dialogo.scss'],
})
export class Wireframe {
  /** Para una pestaña concreta, un elemento de `vistasDePestanas(pantalla)`. */
  readonly pantalla = input.required<Pantalla>();
  readonly mini = input(false);
}
