import { Component, input } from '@angular/core';

import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Texto } from '../../../../shared/ui/componentes/texto/texto';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';

/** Tarjeta de la vista Contexto («Qué es» o «Qué duele hoy») con su check de revisado y sus párrafos. */
@Component({
  selector: 'mlt-contexto-seccion',
  imports: [Tarjeta, RevisionCheck, Texto, TextoEnlazado, Nota],
  templateUrl: './contexto-seccion.html',
  styleUrl: './contexto-seccion.scss',
})
export class ContextoSeccion {
  /** «Qué es» o «Qué duele hoy». */
  readonly titulo = input.required<string>();
  /** Clave de revisión: `seccion:Resumen` o `seccion:Problema`. */
  readonly clave = input.required<string>();
  readonly parrafos = input.required<string[]>();
  /** Texto destacado (el «Qué es»). */
  readonly destacado = input(false);
  /** Borde grueso a la izquierda, del tono neutro como en el prototipo (el «Qué duele hoy»). */
  readonly dolor = input(false);
  /** Texto para `data-ask`, por ejemplo «sección «Qué es»». */
  readonly ask = input.required<string>();
}
