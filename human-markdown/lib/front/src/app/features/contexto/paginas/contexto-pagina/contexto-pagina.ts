import { Component, inject } from '@angular/core';

import { SpecService } from '../../../../core/spec/spec.service';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { ContextoSeccion } from '../../componentes/contexto-seccion/contexto-seccion';

/** Vista Contexto: el texto de inicio de la spec, con «Qué es» y «Qué duele hoy». */
@Component({
  imports: [Pagina, Titulo, ContextoSeccion],
  templateUrl: './contexto-pagina.html',
})
export class ContextoPagina {
  protected readonly spec = inject(SpecService);
}
