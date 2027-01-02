import { inject, Injectable } from '@angular/core';
import { MatDialog, type MatDialogRef } from '@angular/material/dialog';

import { crearArbol } from '../../../../../../../grafo/index.ts';
import { DialogoCodigo, type DatosCodigo } from './dialogo-codigo';

/** Abre el código de un edificio. Es lo único que lo hace. */
@Injectable({ providedIn: 'root' })
export class CodigoService {
  private readonly dialog = inject(MatDialog);
  private abierto: MatDialogRef<DialogoCodigo> | null = null;

  /** Se cierra con la ✕, con Escape o pulsando fuera: solo se lee, así que no se pierde nada. Si ya hay uno, no hace nada. */
  abrir(datos: DatosCodigo): void {
    if (this.abierto) return;
    this.abierto = this.dialog.open<DialogoCodigo, DatosCodigo>(DialogoCodigo, {
      data: datos,
      width: 'var(--hc-sys-ancho-dialogo)',
      maxWidth: '90vw',
      height: 'var(--hc-sys-alto-dialogo)',
      ariaLabel: `Código de ${crearArbol(datos.grafo).nodo(datos.id).nombre}`,
      autoFocus: 'dialog',
    });
    this.abierto.afterClosed().subscribe(() => (this.abierto = null));
  }
}
