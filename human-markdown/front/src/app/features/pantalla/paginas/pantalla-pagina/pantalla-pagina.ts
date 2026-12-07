import { Component, computed, inject, input } from '@angular/core';

import { rutaDePantalla } from '../../../../core/spec/enlaces';
import { Pantalla } from '../../../../core/spec/modelo';
import { elegir } from '../../../../core/spec/seleccion';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { VistaPartidaItem } from '../../../../shared/ui/componentes/vista-partida-item/vista-partida-item';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { VistaPartida } from '../../../../shared/ui/layout/vista-partida/vista-partida';
import { ChipTipo } from '../../../referencia/componentes/chip-tipo/chip-tipo';
import { FichaPantalla } from '../../componentes/ficha-pantalla/ficha-pantalla';
import { resumenDePantalla } from './resumen-pantalla';

/** Vista Pantallas: la lista de pantallas y, a la derecha, la ficha de la elegida (la primera si no hay id o no existe). */
@Component({
  imports: [Pagina, Titulo, VistaPartida, VistaPartidaItem, RevisionProgreso, ChipTipo, FichaPantalla, Nota],
  templateUrl: './pantalla-pagina.html',
})
export class PantallaPagina {
  protected readonly spec = inject(SpecService);

  /** Parámetro `id` de la ruta: el id de la pantalla elegida. */
  readonly id = input<string>();

  protected readonly activa = computed(() => elegir(this.spec.m.pantallas, this.id(), (p) => p.id));

  protected readonly rutaDePantalla = rutaDePantalla;

  protected resumen(p: Pantalla): string {
    return resumenDePantalla(this.spec.m, p);
  }
}
