import { booleanAttribute, Directive, input } from '@angular/core';

/**
 * Lo común de los componentes que enseñan **varios** artefactos del mismo tipo (las validaciones, las operaciones…).
 * Cada tipo tiene su componente con nombre concreto (`mlt-validaciones`), que hereda de esta clase.
 */
@Directive()
export abstract class Artefactos<T> {
  /** Los que se enseñan. */
  readonly artefactos = input.required<readonly T[]>();
  /** Enseña dónde vive cada artefacto. */
  readonly conDonde = input(false, { transform: booleanAttribute });
}
