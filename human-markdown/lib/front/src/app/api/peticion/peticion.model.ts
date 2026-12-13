/** Una petición de cambio para el agente (el agente destino lo fija el arranque del back). */
export interface PeticionNueva {
  /** El texto completo que le llega al agente. */
  mensaje: string;
}

/** Respuesta del back cuando el agente ha recibido la petición. */
export interface PeticionEnviada {
  /** La salida de herdr, si trae algo. */
  aviso?: string;
}
