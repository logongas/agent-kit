import { Component, computed, forwardRef, inject, input } from '@angular/core';

import { propietarioDeRegla, Regla } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { CampoArtefacto } from '../../../entidad/componentes/campo/campo';
import { EntidadArtefacto } from '../../../entidad/componentes/entidad/entidad';
import { OperacionFicha } from '../../../entidad/componentes/operacion/operacion';
import { PantallaArtefacto } from '../../../pantalla/componentes/pantalla/pantalla';
import { Ref } from '../../../referencia/componentes/ref/ref';

/**
 * El «Dónde» de una regla: su propietario (entidad, operación o pantalla; en un campo calculado, el campo con su entidad) en estilo `resumido` y los requisitos que cubre.
 * Esos cuatro enseñan reglas, que usan este componente: se importan entre sí, de ahí el `forwardRef`.
 */
@Component({
  selector: 'mlt-regla-donde',
  imports: [
    Chip,
    forwardRef(() => CampoArtefacto),
    forwardRef(() => EntidadArtefacto),
    forwardRef(() => OperacionFicha),
    forwardRef(() => PantallaArtefacto),
    forwardRef(() => Ref),
  ],
  templateUrl: './regla-donde.html',
  styleUrl: './regla-donde.scss',
})
export class ReglaDonde {
  private readonly spec = inject(SpecService);

  readonly regla = input.required<Regla>();

  /** El propietario en el modelo: la pantalla de una RUI, la operación de una VAL o RN o la entidad de una RES o CC. */
  protected readonly pantalla = computed(() => {
    const { pantalla } = this.regla();
    return pantalla ? this.spec.m.pantalla(pantalla) : undefined;
  });
  protected readonly operacion = computed(() => {
    const { pantalla, entidad, accion } = this.regla();
    return !pantalla && entidad && accion ? this.spec.m.accion(entidad, accion) : undefined;
  });
  /** El campo que calcula una CC, si su entidad está en el modelo. */
  protected readonly campo = computed(() => {
    const { tipo, entidad, campo } = this.regla();
    return tipo === 'CC' && entidad && campo && this.spec.m.entidad(entidad) ? this.spec.m.campoMencionado(entidad, campo) : undefined;
  });
  protected readonly entidad = computed(() => {
    const { pantalla, entidad, accion } = this.regla();
    return !pantalla && !accion && entidad ? this.spec.m.entidad(entidad) : undefined;
  });
  /** Lo que se pone, sin enlace, si el propietario no está en el modelo. */
  protected readonly propietario = computed(() => propietarioDeRegla(this.regla()));
}
