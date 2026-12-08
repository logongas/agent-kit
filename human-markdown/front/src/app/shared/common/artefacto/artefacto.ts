import { booleanAttribute, Directive, input, Signal } from '@angular/core';

/** Cómo se enseña un artefacto: con todo lo que tiene, en una línea o solo con su código. */
export type EstiloArtefacto = 'completo' | 'resumido' | 'solo-codigo';
/** Los estilos de un tipo sin código (entidad, campo, actor, operación). */
export type EstiloSinCodigo = Exclude<EstiloArtefacto, 'solo-codigo'>;

/**
 * Lo común de los componentes que enseñan **un** artefacto de la spec (una validación, una operación…).
 * Cada tipo tiene su componente con nombre concreto (`mlt-validacion`), que hereda de esta clase.
 * `E` son los estilos que admite el tipo: los que tienen código ponen `EstiloArtefacto`.
 */
@Directive()
export abstract class Artefacto<T, E extends EstiloArtefacto = EstiloSinCodigo> {
  /** Lo que se enseña. */
  readonly artefacto = input.required<T>();
  readonly estilo = input<E>('completo' as E);
  /** No pone el `id` (el artefacto sale en un sitio, como la ficha emergente de una referencia, que puede estar a la vez que otro con ese id). */
  readonly sinId = input(false, { transform: booleanAttribute });

  /** La clave del check de revisión. */
  abstract readonly claveRevision: Signal<string>;
  /** El `id` del elemento que destaca el flash, o `null` si no lleva. */
  abstract readonly idDom: Signal<string | null>;
  /** El `data-ask`: cómo se nombra el artefacto en una petición. */
  abstract readonly ask: Signal<string>;
}
