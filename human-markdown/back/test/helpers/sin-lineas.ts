/**
 * Copia de `valor` sin las claves de línea de `spec.md` del modelo intermedio
 * (`linea`, `lineaActor`, `lineasItems`…), para compararlo con lo que calculó el
 * prototipo, que no las guarda (`test/fixtures/banco-cuentas/prototipo-bloques.json`).
 * Las líneas se comprueban aparte.
 */
export function sinLineas(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(sinLineas);
  if (valor && typeof valor === 'object')
    return Object.fromEntries(
      Object.entries(valor)
        .filter(([k]) => !/^linea(s|[A-Z]|$)/.test(k))
        .map(([k, v]) => [k, sinLineas(v)]),
    );
  return valor;
}
