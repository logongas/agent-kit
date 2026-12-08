import { booleanAttribute, Component, forwardRef, inject, input } from '@angular/core';

import { PendienteService } from '../../../../core/revision/pendiente.service';
import { Pendiente } from '../../../../core/spec/modelo';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Check } from '../../../../shared/ui/componentes/check/check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { askDePendiente, tituloCheckPendiente } from '../pendiente-comun';
import { PendienteRespuesta } from '../pendiente-respuesta/pendiente-respuesta';
import { PendienteArtefacto } from '../pendiente/pendiente';

/**
 * Los supuestos y preguntas en una tabla: check automático, código, texto y respuesta. Sin título; vacía no pinta nada.
 * Cada fila se conserva por su código, así que lo que se está escribiendo no se pierde al recargar la spec.
 */
@Component({
  selector: 'mlt-pendientes',
  imports: [Check, Columna, forwardRef(() => PendienteArtefacto), PendienteRespuesta, Tabla, forwardRef(() => TextoEnlazado)],
  templateUrl: './pendientes.html',
  styleUrl: './pendientes.scss',
})
export class Pendientes extends Artefactos<Pendiente> {
  private readonly pendientes = inject(PendienteService);

  /** Las filas no ponen su `id` (la tabla sale en un sitio que puede estar a la vez que otro con esos ids). */
  readonly sinId = input(false, { transform: booleanAttribute });
  /** Sin tarjeta es para ir dentro de una ficha, y entonces las celdas van compactas. */
  readonly conTarjeta = input(true, { transform: booleanAttribute });

  protected readonly claveFila = (p: Pendiente): string => p.id;
  protected readonly idFila = (p: Pendiente): string => p.id;
  protected readonly askFila = askDePendiente;

  protected enviado(p: Pendiente): boolean {
    return this.pendientes.enviado(p);
  }

  protected tituloCheck(p: Pendiente): string {
    return tituloCheckPendiente(p, this.enviado(p));
  }
}
