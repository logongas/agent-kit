import { Component, inject } from '@angular/core';

import { ProgresoService } from '../../../../core/revision/progreso.service';
import { SpecService } from '../../../../core/spec/spec.service';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { ProgresoGrupo } from '../../componentes/progreso-grupo/progreso-grupo';
import { ProgresoTotal } from '../../componentes/progreso-total/progreso-total';

/** Vista Progreso: el total de lo revisado y una tarjeta por grupo con una rueda por tipo de artefacto. */
@Component({
  imports: [Pagina, Titulo, ProgresoTotal, ProgresoGrupo],
  templateUrl: './progreso-pagina.html',
})
export class ProgresoPagina {
  protected readonly spec = inject(SpecService);
  protected readonly progreso = inject(ProgresoService);
}
