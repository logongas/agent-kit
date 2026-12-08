import { Component, computed, forwardRef, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { Pantalla, vistasDePestanas } from '../../../../core/spec/modelo';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Wireframe } from '../wireframe/wireframe';

/** Tarjeta de una pantalla: su id, su nombre y su boceto en miniatura; pulsable si lleva `enlace`. */
@Component({
  selector: 'mlt-tarjeta-pantalla',
  imports: [Tarjeta, Chip, RevisionProgreso, forwardRef(() => Wireframe)],
  templateUrl: './tarjeta-pantalla.html',
  styleUrl: './tarjeta-pantalla.scss',
})
export class TarjetaPantalla {
  private readonly router = inject(Router);

  readonly pantalla = input.required<Pantalla>();
  /** Si se da, enseña el boceto de esa pestaña y la nombra tras el nombre de la pantalla. */
  readonly pestana = input<string | null>(null);
  /** Enseña el progreso de revisado de la pantalla a la derecha del título. */
  readonly progreso = input(false);
  /** Si se da, la tarjeta es pulsable y navega a ella. */
  readonly enlace = input<string | unknown[]>();

  protected readonly vista = computed(() => {
    const pantalla = this.pantalla();
    const pestana = this.pestana();
    return (pestana && vistasDePestanas(pantalla).find((vista) => vista.pestana === pestana)) || pantalla;
  });
  protected readonly ask = computed(
    () => `pantalla ${this.pantalla().id} · ${this.pantalla().nombre}` + (this.pestana() ? ` › pestaña ${this.pestana()}` : ''),
  );

  protected pulsar(evento: Event): void {
    const enlace = this.enlace();
    if (!enlace) return;
    if ((evento.target as HTMLElement | null)?.closest('a, mlt-ref')) return;
    if (typeof enlace === 'string') {
      void this.router.navigateByUrl(enlace);
    } else {
      void this.router.navigate(enlace);
    }
  }
}
