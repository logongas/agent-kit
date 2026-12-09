import { booleanAttribute, Component, computed, forwardRef, inject, input } from '@angular/core';

import { rutaDeEntidad } from '../../../../core/spec/enlaces';
import { Campo } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';

/**
 * Un campo de una entidad. Completo: una línea con su nombre, tipo, si es obligatorio o calculado, notas y reglas.
 * Resumido: el chip con su nombre (con `conEntidad`, `Entidad.nombre` o con el `separador` que se pida) que lleva a su entidad y destaca allí el campo. No tiene check: se revisa con la entidad.
 */
@Component({
  selector: 'mlt-campo',
  imports: [Chip, ChipResumido, Nota, forwardRef(() => Ref), forwardRef(() => TextoEnlazado)],
  templateUrl: './campo.html',
  styleUrl: './campo.scss',
  host: {
    '[class.c-campo--resumido]': "estilo() === 'resumido'",
    // El resumido es un chip, que nunca lleva robot
    '[attr.data-ask]': "estilo() === 'completo' ? ask() : null",
  },
})
export class CampoArtefacto extends Artefacto<Campo> {
  private readonly spec = inject(SpecService);

  /** El chip resumido lleva delante la entidad: donde no se sabe por dónde se está. */
  readonly conEntidad = input(false, { transform: booleanAttribute });
  /** Lo que va entre la entidad y el nombre con `conEntidad`. */
  readonly separador = input('.');

  protected readonly texto = computed(() => {
    const c = this.artefacto();
    return this.conEntidad() ? `${c.entidad}${this.separador()}${c.nombre}` : c.nombre;
  });
  protected readonly ruta = computed(() => rutaDeEntidad(this.artefacto().entidad));
  protected readonly marcas = computed(() => {
    const c = this.artefacto();
    return [c.obligatorio ? 'obligatorio' : '', c.calculado ? 'calculado' : ''].filter(Boolean).join(' · ');
  });
  protected readonly reglas = computed(() => this.spec.m.reglasDe(this.artefacto().entidad, this.artefacto().nombre));

  readonly claveRevision = computed(() => '');
  /** Un campo no es el objetivo de ningún flash. */
  readonly idDom = computed(() => null);
  readonly ask = computed(() => `campo ${this.artefacto().nombre} de ${this.artefacto().entidad}`);
}
