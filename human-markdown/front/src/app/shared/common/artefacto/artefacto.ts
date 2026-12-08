import { Directive, input, Signal } from '@angular/core';

/** Cómo se enseña un artefacto: con todo lo que tiene o en una línea. */
export type EstiloArtefacto = 'completo' | 'resumido';

/**
 * Lo común de los componentes que enseñan **un** artefacto de la spec (una validación, una operación…).
 * Cada tipo tiene su componente con nombre concreto (`mlt-validacion`), que hereda de esta clase.
 */
@Directive()
export abstract class Artefacto<T> {
  /** Lo que se enseña. */
  readonly artefacto = input.required<T>();
  readonly estilo = input<EstiloArtefacto>('completo');

  /** La clave del check de revisión. */
  abstract readonly claveRevision: Signal<string>;
  /** El `id` del elemento que destaca el flash, o `null` si no lleva. */
  abstract readonly idDom: Signal<string | null>;
  /** El `data-ask`: cómo se nombra el artefacto en una petición. */
  abstract readonly ask: Signal<string>;
}
