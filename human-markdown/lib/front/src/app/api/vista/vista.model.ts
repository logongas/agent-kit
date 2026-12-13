/** Marca de «revisado» que manda el front: solo la huella (la fecha la pone el back). */
export interface MarcaRevisadoVista {
  huella: string;
}

/** Decisión sobre un supuesto o una pregunta. */
export interface DecisionPendienteVista {
  huella: string;
  decision: string;
  texto?: string;
}

/** Posición de un nodo de un diagrama. */
export interface PosicionNodoVista {
  x: number;
  y: number;
}

/**
 * Lo que se guarda de la «vista» en una sola llamada. Cada mapa es clave → valor y lo que no aparece no se toca;
 * un valor `null` borra la entrada (en `posiciones`, el diagrama vuelve a la colocación automática).
 */
export interface CambiosVista {
  revisado?: Record<string, MarcaRevisadoVista | null>;
  pendiente?: Record<string, DecisionPendienteVista | null>;
  posiciones?: Record<string, Record<string, PosicionNodoVista> | null>;
}

/** Respuesta de `PATCH /api/vista`: la versión del spec.json ya escrito. */
export interface VistaGuardada {
  version: string;
}
