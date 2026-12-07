import { Component, computed, effect, inject, input } from '@angular/core';

import { FlashService } from '../../../../core/navegacion/flash.service';
import { cuantos } from '../../../../core/spec/referencias';
import { SpecService } from '../../../../core/spec/spec.service';
import { CabeceraPanel } from '../../../../shared/common/cabecera-panel/cabecera-panel';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { VistaPartidaItem } from '../../../../shared/ui/componentes/vista-partida-item/vista-partida-item';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { VistaPartida } from '../../../../shared/ui/layout/vista-partida/vista-partida';
import { RequisitoFila } from '../../componentes/requisito-fila/requisito-fila';
import { gruposDePrioridad, resolverPrioridad } from './prioridades';

/** Vista Requisitos: las tres prioridades en la lista y, en el panel, los requisitos de la elegida con lo que los cubre. */
@Component({
  imports: [CabeceraPanel, Chip, Nota, Pagina, RequisitoFila, RevisionProgreso, Tarjeta, Titulo, VistaPartida, VistaPartidaItem],
  templateUrl: './requisito-pagina.html',
})
export class RequisitoPagina {
  private readonly spec = inject(SpecService);
  private readonly flash = inject(FlashService);

  /** Una prioridad (`imprescindible`) o un `R-nn`; sin segmento llega `undefined`. */
  readonly id = input<string>();

  protected readonly cuantos = cuantos;
  protected readonly grupos = computed(() => gruposDePrioridad(this.spec.m));
  protected readonly resolucion = computed(() => resolverPrioridad(this.spec.m, this.id()));
  protected readonly sinCubrir = computed(() => this.spec.m.requisitosSinCubrir().length);
  /** Los ids de los requisitos de cada grupo, por clave, para el progreso de la lista. */
  protected readonly idsPorGrupo = computed(() =>
    Object.fromEntries(this.grupos().map((g) => [g.clave, g.requisitos.map((r) => r.id)])),
  );

  constructor() {
    effect(() => this.flash.destacar(this.resolucion().destacar));
  }
}
