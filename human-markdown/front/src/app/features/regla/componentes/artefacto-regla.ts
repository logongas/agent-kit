import { booleanAttribute, computed, Directive, input } from '@angular/core';

import { Regla } from '../../../core/spec/modelo';
import { Artefacto } from '../../../shared/common/artefacto/artefacto';
import { Artefactos } from '../../../shared/common/artefacto/artefactos';
import { askDeRegla } from './regla-comun';

/**
 * Lo común de los componentes que enseñan **una** regla (`mlt-validacion`, `mlt-regla-negocio`…).
 * Cada tipo tiene su componente y su plantilla; aquí solo va lo que es igual en los cinco.
 */
@Directive()
export abstract class ArtefactoRegla extends Artefacto<Regla> {
  /** Enseña también dónde vive la regla (con enlace) y los requisitos que cubre. Solo en el estilo `completo`. */
  readonly conDonde = input(false, { transform: booleanAttribute });

  /** No pone el `id` (la regla sale en un sitio, como la ficha emergente de una referencia, que puede estar a la vez que su fila de una tabla). */
  readonly sinId = input(false, { transform: booleanAttribute });

  /** La clave del check de una regla es su id. */
  readonly claveRevision = computed(() => this.artefacto().id);
  /** Solo la regla completa es el objetivo del flash, y solo si no se pide `sinId`: la resumida es una línea que nombra a la regla. */
  readonly idDom = computed(() => (this.estilo() === 'completo' && !this.sinId() ? this.artefacto().id : null));
  readonly ask = computed(() => askDeRegla(this.artefacto()));
}

/**
 * Lo común de los componentes que enseñan **varias** reglas de un tipo en una tabla (`mlt-validaciones`…).
 * Cada tipo tiene su componente y su plantilla, con sus columnas.
 */
@Directive()
export abstract class ArtefactosRegla extends Artefactos<Regla> {
  /** El `id` de cada fila (el objetivo del flash): el id de la regla. */
  protected readonly idFila = (regla: Regla): string => regla.id;
  /** El `data-ask` de cada fila. */
  protected readonly askFila = askDeRegla;
}
