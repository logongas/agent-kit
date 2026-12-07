import { Component, computed, input } from '@angular/core';

import { Regla } from '../../../../core/spec/modelo';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Tono } from '../../../../shared/ui/tono';
import { ReglaFila } from '../regla-fila/regla-fila';

type TipoGrupo = 'val' | 'rn' | 'res' | 'cc';

const CABECERAS: Record<TipoGrupo, { titulo: string; nota: string; tono: Tono }> = {
  val: { titulo: '✋ Antes comprueba', nota: 'si algo falla, no cambia nada y se ve el mensaje', tono: 'peligro' },
  rn: { titulo: '⚙ Después hace', nota: 'automáticamente, una vez aceptada', tono: 'acento' },
  res: { titulo: '🔒 Siempre se cumple', nota: 'en todas sus acciones', tono: 'neutro' },
  cc: { titulo: '🧮 Lo calcula el sistema', nota: 'nadie lo escribe', tono: 'neutro' },
};

/** Lista de reglas de un tipo con su cabecera («Antes comprueba», «Después hace»…); sin reglas no pinta nada. */
@Component({
  selector: 'mlt-grupo-reglas',
  imports: [EtiquetaSeccion, ReglaFila],
  templateUrl: './grupo-reglas.html',
  styleUrl: './grupo-reglas.scss',
})
export class GrupoReglas {
  readonly tipo = input.required<TipoGrupo>();
  readonly reglas = input.required<Regla[]>();

  protected readonly cabecera = computed(() => CABECERAS[this.tipo()]);
}
