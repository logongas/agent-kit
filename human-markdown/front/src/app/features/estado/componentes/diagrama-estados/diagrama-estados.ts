import { Component, computed, inject, input } from '@angular/core';

import { clavePosicionesEstados } from '../../../../core/vista/claves-posiciones';
import { PosicionesService } from '../../../../core/vista/posiciones.service';
import { SpecService } from '../../../../core/spec/spec.service';
import { Aviso } from '../../../../shared/ui/componentes/aviso/aviso';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Diagrama } from '../../../../shared/ui/componentes/diagrama/diagrama';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Punto } from '../../../../shared/ui/componentes/punto/punto';
import { CampoArtefacto } from '../../../entidad/componentes/campo/campo';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { FIN, grafoDeEstados, INICIO, partirEtiqueta } from './grafo-estados';

/**
 * Diagrama de estados de una entidad sobre `mlt-diagrama`.
 * Convenio de las etiquetas: la arista lleva `label` = `texto` o `texto + '\n' + guarda` (ver `grafoDeEstados`).
 */
@Component({
  selector: 'mlt-diagrama-estados',
  imports: [CampoArtefacto, Diagrama, Chip, Punto, Nota, Aviso, TextoEnlazado],
  templateUrl: './diagrama-estados.html',
  styleUrl: './diagrama-estados.scss',
})
export class DiagramaEstados {
  private readonly spec = inject(SpecService);
  protected readonly posiciones = inject(PosicionesService);

  /** Nombre de la entidad (hay un `Estados` con ese nombre en `m.estados`). */
  readonly entidad = input.required<string>();

  protected readonly inicio = INICIO;
  protected readonly fin = FIN;
  protected readonly partirEtiqueta = partirEtiqueta;

  protected readonly clave = computed(() => clavePosicionesEstados(this.entidad()));
  protected readonly estados = computed(() => this.spec.m.estados.find((x) => x.entidad === this.entidad()));
  protected readonly grafo = computed(() => {
    const st = this.estados();
    return st && st.trans.length ? grafoDeEstados(st) : null;
  });
  /** Campo de la entidad que guarda el estado, o `null`. */
  protected readonly campo = computed(() => {
    const nombre = this.spec.m.campoDeEstado(this.entidad());
    return nombre ? this.spec.m.campoMencionado(this.entidad(), nombre) : null;
  });
}
