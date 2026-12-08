import { Component, computed, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatListItem, MatListItemIcon, MatListItemMeta, MatListItemTitle, MatNavList } from '@angular/material/list';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { clavesDeVista, IdVista } from '../../../core/revision/claves-vista';
import { PendienteService } from '../../../core/revision/pendiente.service';
import { SpecService } from '../../../core/spec/spec.service';
import { RevisionProgreso } from '../revision-progreso/revision-progreso';
import { OPCIONES_MENU } from './opciones-menu';

@Component({
  selector: 'mlt-menu-lateral',
  imports: [MatNavList, MatListItem, MatListItemIcon, MatListItemTitle, MatListItemMeta, MatIcon, RouterLink, RouterLinkActive, RevisionProgreso],
  templateUrl: './menu-lateral.html',
  styleUrls: ['./menu-lateral.scss', './menu-lateral-detalle.scss'],
})
export class MenuLateral {
  private readonly spec = inject(SpecService);
  protected readonly pendiente = inject(PendienteService);

  protected readonly opciones = computed(() => {
    const m = this.spec.m;
    const claves = clavesDeVista(m);
    const cuenta: Record<IdVista, number | null> = {
      progreso: null,
      contexto: null,
      requisitos: m.requisitos.length,
      actores: m.actores.length,
      entidades: m.entidades.length,
      'diagramas-entidades': m.diagramasDe('entidades').length,
      pantallas: m.pantallas.length,
      'diagramas-pantallas': m.diagramasDe('pantallas').length,
      casos: m.casos.length,
      reglas: m.reglas.length,
      estados: m.estados.length,
      pendiente: null,
    };
    return OPCIONES_MENU.map((o) => ({ ...o, claves: claves[o.id] ?? null, n: cuenta[o.id] }));
  });
}
