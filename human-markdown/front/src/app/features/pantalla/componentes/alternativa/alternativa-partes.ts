/** Las partes de un paso alternativo: «3a. IBAN incorrecto -> P-04 marca el campo: "…"». */
export interface PartesAlternativa {
  /** Lo anterior a `->`: cuándo ocurre. */
  cond: string;
  /** Lo posterior a `->`, sin la pantalla destino ni los mensajes. */
  res: string;
  /** Los textos entre comillas dobles. */
  mensajes: string[];
  /** Pantalla a la que lleva, o `null` si no lleva a ninguna o es la propia pantalla actual. */
  a: string | null;
}

/** Separa un paso alternativo en condición, resultado, mensajes y pantalla destino. */
export function partesDeAlternativa(texto: string, pantallaActual: string): PartesAlternativa {
  const [cond, ...resto] = texto.split('->');
  let res = resto.join('->').trim();
  const destino = res.match(/^(P-\d{2})\s*/);
  if (destino) res = res.slice(destino[0].length);
  const mensajes = [...res.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  res = res.replace(/:?\s*"[^"]+"/g, '').trim();
  return { cond: cond.trim(), res, mensajes, a: destino && destino[1] !== pantallaActual ? destino[1] : null };
}
