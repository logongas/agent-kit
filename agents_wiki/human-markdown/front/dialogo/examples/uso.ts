// Dentro de una página o de cualquier componente: se inyecta el servicio del diálogo, nunca MatDialog.

private readonly dialogoMensajeService = inject(DialogoMensajeService);
private readonly dialogoConfirmarService = inject(DialogoConfirmarService);

guardar(): void {
  this.dialogoMensajeService.open({ titulo: 'Producto guardado' }, 'El producto se ha guardado correctamente.');
}

async borrar(): Promise<void> {
  const aceptado = await this.dialogoConfirmarService.open(
    { titulo: 'Borrar producto' },
    'Se borrará el producto y no se podrá recuperar.',
  );

  if (aceptado) {
    // Pulsó Aceptar: true
  } else {
    // Pulsó Cancelar, la ×, Escape o el fondo: false
  }
}
