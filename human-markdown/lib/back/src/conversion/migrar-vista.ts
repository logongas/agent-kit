import type { SpecVista } from './spec.model.js';

/** `datos[/x]` → `diagramas-entidades[/x]`; `pantallas[-wf][/x]` → `diagramas-pantallas[/x]`. */
const posicionNueva = (k: string): string =>
  k
    .replace(/^datos(?=\/|$)/, 'diagramas-entidades')
    .replace(/^pantallas(-wf)?(?=\/|$)/, 'diagramas-pantallas');

/** `diagrama:datos[/x]` → `diagrama:entidades[/x]`. */
const revisadoNuevo = (k: string): string =>
  k.replace(/^diagrama:datos(?=\/|$)/, 'diagrama:entidades');

function renombrar<T>(
  o: Record<string, T>,
  f: (k: string) => string,
): Record<string, T> {
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]));
}

/**
 * Pone al día las claves de una `vista` de `spec.json` guardada con un formato
 * antiguo (portado de `migrarVista` de `hs-core.js` del prototipo): antes las
 * vistas de los diagramas se llamaban «datos» y «pantallas».
 *
 * - `posiciones`: `datos[/x]` → `diagramas-entidades[/x]` y
 *   `pantallas[-wf][/x]` → `diagramas-pantallas[/x]`.
 * - `revisado`: `diagrama:datos[/x]` → `diagrama:entidades[/x]`.
 *
 * Solo cambia las claves: no toca lo marcado ni lo colocado, ni `pendiente`.
 * Es pura (devuelve una copia, no cambia `vista`) y conserva el orden de las
 * claves. `undefined` da `undefined`.
 */
export function migrarVista(
  vista: SpecVista | undefined,
): SpecVista | undefined {
  if (!vista) return vista;
  const migrada: SpecVista = { ...vista };
  if (migrada.posiciones)
    migrada.posiciones = renombrar(migrada.posiciones, posicionNueva);
  if (migrada.revisado)
    migrada.revisado = renombrar(migrada.revisado, revisadoNuevo);
  return migrada;
}
