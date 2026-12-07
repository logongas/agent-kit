import { Component, computed, input } from '@angular/core';

import { propietarioDeRegla, Regla } from '../../../../core/spec/modelo';
import { rutaDeEntidad, rutaDePantalla } from '../../../../core/spec/enlaces';
import { NOMBRES_TIPO } from '../../../../core/spec/referencias';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Llamada } from '../../../../shared/ui/componentes/llamada/llamada';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';

/** Una regla en una fila: check y referencia, su texto, mensaje, cálculo y ejemplos, y opcionalmente dónde vive. */
@Component({
  selector: 'mlt-regla-fila',
  imports: [Chip, Llamada, Nota, RevisionCheck, Ref, TextoEnlazado],
  templateUrl: './regla-fila.html',
  styleUrl: './regla-fila.scss',
})
export class ReglaFila {
  readonly regla = input.required<Regla>();
  /** Enseña también el propietario de la regla (con enlace) y los requisitos que cubre. */
  readonly conPropietario = input(false);

  protected readonly ask = computed(() => {
    const r = this.regla();
    return `${(NOMBRES_TIPO[r.tipo] ?? r.tipo).toLowerCase()} ${r.id} «${r.texto}»`;
  });
  protected readonly propietario = computed(() => propietarioDeRegla(this.regla()));
  protected readonly rutaPropietario = computed(() => {
    const r = this.regla();
    return r.pantalla ? rutaDePantalla(r.pantalla) : rutaDeEntidad(r.entidad ?? '');
  });
  protected readonly tituloPropietario = computed(() => {
    const r = this.regla();
    return r.pantalla ? 'Ver la pantalla' : `Ver la entidad ${r.entidad}`;
  });
}
