/** Respuesta de `GET /api/Agente`: el agente al que van las peticiones. */
export interface Agente {
  /** Panel de herdr donde está el agente (p. ej. `w11:p2`); lo fija el arranque del back. */
  panel: string;
}
