import { Component, computed, forwardRef } from '@angular/core';

import { rutaDeReferencia } from '../../../../core/spec/enlaces';
import { Requisito } from '../../../../core/spec/modelo';
import { textoPlano } from '../../../../core/spec/referencias';
import { Artefacto, EstiloArtefacto } from '../../../../shared/common/artefacto/artefacto';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Tono } from '../../../../shared/ui/tono';
import { tonoDeTipo } from '../../../referencia/componentes/chip-tipo/chip-tipo';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { RequisitoCobertura } from '../requisito-cobertura/requisito-cobertura';

/** Tono del chip de cada prioridad; las demás, neutro. */
const TONOS_PRIORIDAD: Record<string, Tono> = {
  imprescindible: 'peligro',
  deseable: 'aviso',
};

/**
 * Un requisito. Completo: check, referencia, texto con su prioridad y qué casos de uso, operaciones y reglas lo cubren.
 * Resumido: el chip «R-nn · texto» recortado que lleva a él. Solo código: `mlt-ref`.
 */
@Component({
  selector: 'mlt-requisito',
  imports: [
    Chip,
    ChipResumido,
    forwardRef(() => Ref),
    forwardRef(() => RequisitoCobertura),
    RevisionCheck,
    forwardRef(() => TextoEnlazado),
  ],
  templateUrl: './requisito.html',
  styleUrl: './requisito.scss',
})
export class RequisitoArtefacto extends Artefacto<Requisito, EstiloArtefacto> {
  readonly claveRevision = computed(() => this.artefacto().id);
  readonly idDom = computed(() => (this.estilo() === 'completo' && !this.sinId() ? this.artefacto().id : null));
  readonly ask = computed(() => `requisito ${this.artefacto().id}`);

  /** El texto sin marcas, el enlace y el tono del chip resumido. */
  protected readonly textoChip = computed(() => textoPlano(this.artefacto().texto));
  protected readonly ruta = computed(() => rutaDeReferencia(this.artefacto().id));
  protected readonly tonoChip = tonoDeTipo('R');

  protected readonly fuera = computed(() => this.artefacto().prioridad === 'fuera de alcance');
  protected readonly tonoPrioridad = computed<Tono>(() => TONOS_PRIORIDAD[this.artefacto().prioridad] ?? 'neutro');
}
