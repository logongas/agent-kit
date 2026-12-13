import { Component, computed, inject, input, output, viewChild } from '@angular/core';

import { DiagramaVista } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { clavePosicionesDiagrama } from '../../../../core/vista/claves-posiciones';
import { PosicionesService } from '../../../../core/vista/posiciones.service';
import { Aviso } from '../../../../shared/ui/componentes/aviso/aviso';
import { Diagrama } from '../../../../shared/ui/componentes/diagrama/diagrama';
import { TarjetaPantalla } from '../../../pantalla/componentes/tarjeta-pantalla/tarjeta-pantalla';
import { aristasDePantallas } from './aristas-pantallas';

/** Diagrama de pantallas: una tarjeta por pantalla y una flecha por cada botón o enlace que lleva a otra. */
@Component({
  selector: 'mlt-diagrama-pantallas',
  imports: [Diagrama, Aviso, TarjetaPantalla],
  templateUrl: './diagrama-pantallas.html',
})
export class DiagramaPantallas {
  protected readonly spec = inject(SpecService);
  protected readonly posiciones = inject(PosicionesService);

  readonly diagrama = input.required<DiagramaVista>();
  /** Id de la pantalla pulsada; navegar o abrir su ficha es cosa de quien lo usa. */
  readonly pantallaPulsada = output<string>();

  private readonly lienzo = viewChild.required(Diagrama);

  protected readonly clave = computed(() => clavePosicionesDiagrama('pantallas', this.diagrama()));
  protected readonly nodos = computed(() => this.diagrama().items.map((id) => ({ id })));
  protected readonly aristas = computed(() =>
    aristasDePantallas(this.spec.m.pantallas, this.diagrama().items),
  );
  protected readonly roots = computed(() => this.diagrama().items.slice(0, 1));
  protected readonly ask = computed(() => `diagrama «${this.diagrama().nombre}»`);

  /** Resalta una pantalla y sus flechas; `null` quita el resaltado. */
  resaltar(id: string | null): void {
    this.lienzo().resaltar(id);
  }
}
