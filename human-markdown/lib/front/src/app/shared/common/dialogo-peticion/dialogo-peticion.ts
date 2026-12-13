import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogClose, MatDialogRef } from '@angular/material/dialog';

import { mensajesError } from '../../../api/api';
import { PeticionEnviada } from '../../../api/peticion/peticion.model';
import { PeticionService } from '../../../core/peticion/peticion.service';
import { CampoEdicion } from '../../ui/componentes/campo-edicion/campo-edicion';
import { Chip } from '../../ui/componentes/chip/chip';
import { Dialogo } from '../../ui/componentes/dialogo/dialogo';
import { EtiquetaSeccion } from '../../ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { FilaDato } from '../../ui/componentes/fila-dato/fila-dato';
import { Mensajes } from '../../ui/componentes/mensajes/mensajes';

export interface DatosDialogoPeticion {
  /** Los trozos de «sobre qué» va la petición (vista, artefacto…), como los calcula `contextoDe`. */
  contexto: string[];
}

/** Pide un cambio al agente: enseña a qué agente va (solo lectura) y sobre qué, recoge el texto y lo envía; si falla se queda abierto con el error. Se abre con DialogoPeticionService.open(). */
@Component({
  imports: [
    Dialogo,
    MatButton,
    MatDialogClose,
    CampoEdicion,
    Chip,
    EtiquetaSeccion,
    FilaDato,
    Mensajes,
  ],
  templateUrl: './dialogo-peticion.html',
  styleUrl: './dialogo-peticion.scss',
})
export class DialogoPeticion {
  protected readonly datos = inject<DatosDialogoPeticion>(MAT_DIALOG_DATA);
  private readonly referencia =
    inject<MatDialogRef<DialogoPeticion, PeticionEnviada>>(MatDialogRef);
  protected readonly peticion = inject(PeticionService);

  /** El panel de herdr del agente destino, que lee del back al abrirse. */
  protected readonly panel = this.peticion.panel;
  protected readonly texto = signal('');
  protected readonly enviando = signal(false);
  protected readonly errores = signal<string[]>([]);
  /** La vista previa del texto que le llegará al agente. */
  protected readonly mensaje = computed(() =>
    this.peticion.mensaje(this.datos.contexto, this.texto() || '…'),
  );
  protected readonly puedeEnviar = computed(() => !!this.texto().trim() && !this.enviando());

  constructor() {
    this.peticion.cargarAgente().catch((error: unknown) => this.errores.set(mensajesError(error)));
  }

  protected async enviar(): Promise<void> {
    if (!this.puedeEnviar()) return;
    this.enviando.set(true);
    this.errores.set([]);
    try {
      const respuesta = await this.peticion.enviar(this.datos.contexto, this.texto());
      this.referencia.close(respuesta);
    } catch (error) {
      this.errores.set(mensajesError(error));
    } finally {
      this.enviando.set(false);
    }
  }
}
