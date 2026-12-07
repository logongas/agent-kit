import { Component, computed, effect, inject, input } from '@angular/core';

import { FlashService } from '../../../../core/navegacion/flash.service';
import { cuantos } from '../../../../core/spec/referencias';
import { SpecService } from '../../../../core/spec/spec.service';
import { CabeceraPanel } from '../../../../shared/common/cabecera-panel/cabecera-panel';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { VistaPartidaItem } from '../../../../shared/ui/componentes/vista-partida-item/vista-partida-item';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { VistaPartida } from '../../../../shared/ui/layout/vista-partida/vista-partida';
import { ChipTipo } from '../../../referencia/componentes/chip-tipo/chip-tipo';
import { ReglaFila } from '../../componentes/regla-fila/regla-fila';
import { GrupoRegla, gruposDeReglas, resolverGrupoRegla } from './tipos-regla';

/** Vista Reglas y validaciones: los cinco tipos de regla a la izquierda y, a la derecha, las reglas del elegido con su propietario. */
@Component({
  imports: [CabeceraPanel, ChipTipo, Nota, Pagina, ReglaFila, RevisionProgreso, Tarjeta, Titulo, VistaPartida, VistaPartidaItem],
  templateUrl: './regla-pagina.html',
})
export class ReglaPagina {
  private readonly spec = inject(SpecService);
  private readonly flash = inject(FlashService);

  /** Un tipo de regla o el id de una regla; sin él (o desconocido) se elige el primer tipo. */
  readonly id = input<string>();

  protected readonly cuantos = cuantos;
  protected readonly grupos = computed(() => gruposDeReglas(this.spec.m));
  protected readonly resolucion = computed(() => resolverGrupoRegla(this.spec.m, this.id()));

  constructor() {
    effect(() => this.flash.destacar(this.resolucion().destacar));
  }

  protected idsDe(g: GrupoRegla): string[] {
    return g.reglas.map((r) => r.id);
  }
}
