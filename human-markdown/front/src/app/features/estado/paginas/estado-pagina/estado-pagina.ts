import { Component, computed, inject, input } from '@angular/core';

import { rutaDeEstados } from '../../../../core/spec/enlaces';
import { elegir } from '../../../../core/spec/seleccion';
import { SpecService } from '../../../../core/spec/spec.service';
import { clavePosicionesEstados } from '../../../../core/vista/claves-posiciones';
import { CabeceraPanel } from '../../../../shared/common/cabecera-panel/cabecera-panel';
import { ColocacionAutomatica } from '../../../../shared/common/colocacion-automatica/colocacion-automatica';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { VistaPartidaItem } from '../../../../shared/ui/componentes/vista-partida-item/vista-partida-item';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { VistaPartida } from '../../../../shared/ui/layout/vista-partida/vista-partida';
import { DiagramaEstados } from '../../componentes/diagrama-estados/diagrama-estados';
import { resumenDeEstados } from './resumen-estados';

/** Vista Estados: la lista de entidades con ciclo de vida y, a la derecha, su diagrama de estados. */
@Component({
  imports: [Pagina, Titulo, VistaPartida, VistaPartidaItem, RevisionProgreso, CabeceraPanel, ColocacionAutomatica, DiagramaEstados, Nota],
  templateUrl: './estado-pagina.html',
})
export class EstadoPagina {
  protected readonly spec = inject(SpecService);

  /** Parámetro de la ruta: la entidad; sin él o desconocido, la primera. */
  readonly entidad = input<string>();

  protected readonly activo = computed(() => elegir(this.spec.m.estados, this.entidad(), (s) => s.entidad));

  protected readonly resumen = resumenDeEstados;
  protected readonly rutaDeEstados = rutaDeEstados;
  protected readonly clavePosicionesEstados = clavePosicionesEstados;
}
