import { Component, computed, inject, input, output, viewChild } from '@angular/core';

import { clavePosicionesDiagrama } from '../../../../core/vista/claves-posiciones';
import { PosicionesService } from '../../../../core/vista/posiciones.service';
import { DiagramaVista } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Aviso } from '../../../../shared/ui/componentes/aviso/aviso';
import { Diagrama } from '../../../../shared/ui/componentes/diagrama/diagrama';
import { Punto } from '../../../../shared/ui/componentes/punto/punto';
import { aristasDeEntidades } from './aristas-entidades';

/** Diagrama de entidades: una caja por entidad con sus campos y una arista por relación, con verbo y multiplicidad. */
@Component({
  selector: 'mlt-diagrama-entidades',
  imports: [Diagrama, Aviso, Punto, RevisionProgreso],
  templateUrl: './diagrama-entidades.html',
  styleUrls: ['./diagrama-entidades.scss', './diagrama-entidades-campos.scss'],
})
export class DiagramaEntidades {
  protected readonly spec = inject(SpecService);
  protected readonly posiciones = inject(PosicionesService);

  readonly diagrama = input.required<DiagramaVista>();
  /** Nombre de la entidad pulsada; navegar o abrir su ficha es cosa de quien lo usa. */
  readonly entidadPulsada = output<string>();

  private readonly lienzo = viewChild.required(Diagrama);

  protected readonly clave = computed(() => clavePosicionesDiagrama('entidades', this.diagrama()));
  protected readonly nodos = computed(() => this.diagrama().items.map((id) => ({ id })));
  protected readonly aristas = computed(() =>
    aristasDeEntidades(this.spec.m.entidades, this.diagrama().items),
  );
  protected readonly ask = computed(() => `diagrama «${this.diagrama().nombre}»`);

  /** Resalta una entidad y sus relaciones; `null` quita el resaltado. */
  resaltar(nombre: string | null): void {
    this.lienzo().resaltar(nombre);
  }
}
