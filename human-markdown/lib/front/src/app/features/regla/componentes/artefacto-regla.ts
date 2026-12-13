import { booleanAttribute, computed, Directive, input } from '@angular/core';

import { parametrosDeReferencia, rutaDeReferencia } from '../../../core/spec/enlaces';
import { Regla } from '../../../core/spec/modelo';
import { textoPlano } from '../../../core/spec/referencias';
import { Artefacto, EstiloArtefacto } from '../../../shared/common/artefacto/artefacto';
import { Artefactos } from '../../../shared/common/artefacto/artefactos';
import { tonoDeTipo } from '../../referencia/componentes/chip-tipo/chip-tipo';
import { askDeRegla } from './regla-comun';

/**
 * Lo común de los componentes que enseñan **una** regla (`mlt-validacion`, `mlt-regla-negocio`…).
 * Cada tipo tiene su componente y su plantilla; aquí solo va lo que es igual en los cinco.
 */
@Directive()
export abstract class ArtefactoRegla extends Artefacto<Regla, EstiloArtefacto> {
  /** Enseña también dónde vive la regla (con enlace) y los requisitos que cubre. Solo en el estilo `completo`. */
  readonly conDonde = input(false, { transform: booleanAttribute });

  /** La clave del check de una regla es su id. */
  readonly claveRevision = computed(() => this.artefacto().id);
  /** Solo la regla completa es el objetivo del flash, y solo si no se pide `sinId`: los chips (`resumido` y `solo-codigo`) solo nombran a la regla. */
  readonly idDom = computed(() => (this.estilo() === 'completo' && !this.sinId() ? this.artefacto().id : null));
  readonly ask = computed(() => askDeRegla(this.artefacto()));

  /** A dónde lleva el chip del `resumido`: `/reglas/ID` o, en una `RES` de campo, su entidad. */
  protected readonly ruta = computed(() => rutaDeReferencia(this.artefacto().id, this.artefacto()));
  /** Los parámetros de `ruta`: el campo a destacar en una `RES` de campo. */
  protected readonly parametros = computed(() => parametrosDeReferencia(this.artefacto()));
  /** El tono del chip del `resumido`: el del tipo de la regla. */
  protected readonly tono = computed(() => tonoDeTipo(this.artefacto().tipo));
  /** Lo que pone el chip del `resumido` detrás del código, sin marcas de formato. */
  protected readonly textoResumido = computed(() => textoPlano(this.artefacto().texto));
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
