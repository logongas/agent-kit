import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';

import { FlashService } from '../../../../core/navegacion/flash.service';
import { rutaDeCaso } from '../../../../core/spec/enlaces';
import { CasoUso } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { VistaPartidaItem } from '../../../../shared/ui/componentes/vista-partida-item/vista-partida-item';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { VistaPartida } from '../../../../shared/ui/layout/vista-partida/vista-partida';
import { ChipTipo } from '../../../referencia/componentes/chip-tipo/chip-tipo';
import { CasoUsoArtefacto } from '../../componentes/caso-uso/caso-uso';
import { PestanaCaso, resolverCaso, resumenDeCaso } from './resolver-caso';

/** Vista Casos de uso: la lista de casos a la izquierda y el elegido a la derecha, con la pestaña Flujo/Escenarios en la URL. */
@Component({
  imports: [Pagina, Titulo, VistaPartida, VistaPartidaItem, RevisionProgreso, ChipTipo, CasoUsoArtefacto, Nota],
  templateUrl: './caso-uso-pagina.html',
})
export class CasoUsoPagina {
  protected readonly spec = inject(SpecService);
  private readonly flash = inject(FlashService);
  private readonly router = inject(Router);

  /** `CU-nn` o `ESC-nn` de la URL. */
  readonly id = input<string>();
  /** `flujo` o `escenarios` de la URL. */
  readonly pestana = input<string>();

  protected readonly resolucion = computed(() => resolverCaso(this.spec.m, this.id(), this.pestana()));
  /** Última pestaña elegida: la usan los enlaces de la lista y un caso sin pestaña en la URL. */
  protected readonly recordada = signal<PestanaCaso>('flujo');
  protected readonly activa = computed(() => this.resolucion().pestana ?? this.recordada());

  protected readonly rutaDeCaso = rutaDeCaso;
  protected readonly resumen = (c: CasoUso) => resumenDeCaso(this.spec.m, c);

  constructor() {
    effect(() => {
      const pestana = this.resolucion().pestana;
      if (pestana) this.recordada.set(pestana);
    });
    effect(() => this.flash.destacar(this.resolucion().destacar));
  }

  /** Cambia de pestaña en la URL sin añadir una entrada al historial. */
  protected elegirPestana(pestana: PestanaCaso): void {
    this.recordada.set(pestana);
    const caso = this.resolucion().caso;
    if (caso) void this.router.navigate(rutaDeCaso(caso.id, pestana), { replaceUrl: true });
  }
}
