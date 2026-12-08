import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Cuenta } from '../../../../core/revision/revision.service';
import { GrupoContado } from '../../../../core/revision/progreso.service';
import { cuantos } from '../../../../core/spec/referencias';
import { rutaDeVista } from '../../../../core/spec/enlaces';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { ProgresoRueda } from '../../../../shared/ui/componentes/progreso-rueda/progreso-rueda';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Rejilla } from '../../../../shared/ui/layout/rejilla/rejilla';

/** Texto de lo que falta: «faltan 2 de 5» o «los 5 revisados». */
export function textoProgreso(cuenta: Cuenta): string {
  return cuenta.total > 0 && cuenta.falta === 0 ? `los ${cuenta.total} revisados` : `faltan ${cuenta.falta} de ${cuenta.total}`;
}

/** Tarjeta de un grupo de la vista Progreso, con una rueda por tipo de artefacto que lleva a la vista donde se revisa. */
@Component({
  selector: 'mlt-progreso-grupo',
  imports: [RouterLink, Tarjeta, Rejilla, ProgresoRueda, Nota, Chip],
  templateUrl: './progreso-grupo.html',
  styleUrl: './progreso-grupo.scss',
})
export class ProgresoGrupo {
  readonly grupo = input.required<GrupoContado>();

  protected readonly textoProgreso = textoProgreso;
  protected readonly rutaDeVista = rutaDeVista;
  protected readonly cuantos = cuantos;
}
