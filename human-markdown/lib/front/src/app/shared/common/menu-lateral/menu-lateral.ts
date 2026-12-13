import { Component, computed, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatListItem, MatListItemIcon, MatListItemMeta, MatListItemTitle, MatNavList } from '@angular/material/list';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { clavesDeVista } from '../../../core/revision/claves-vista';
import { PendienteService } from '../../../core/revision/pendiente.service';
import { SpecService } from '../../../core/spec/spec.service';
import { RevisionProgreso } from '../revision-progreso/revision-progreso';
import { GRUPOS_MENU } from './opciones-menu';

@Component({
  selector: 'mlt-menu-lateral',
  imports: [MatNavList, MatListItem, MatListItemIcon, MatListItemTitle, MatListItemMeta, MatIcon, RouterLink, RouterLinkActive, RevisionProgreso],
  templateUrl: './menu-lateral.html',
  styleUrl: './menu-lateral.scss',
})
export class MenuLateral {
  private readonly spec = inject(SpecService);
  protected readonly pendiente = inject(PendienteService);

  protected readonly grupos = computed(() => {
    const claves = clavesDeVista(this.spec.m);
    return GRUPOS_MENU.map((g) => ({ ...g, opciones: g.opciones.map((o) => ({ ...o, claves: claves[o.id] ?? null })) }));
  });
}
