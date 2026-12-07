import type { TipoDiagrama } from './enlaces';
import type { DiagramaVista, Especificacion } from './modelo';

/** El elemento de la lista cuya clave es `clave`, o el primero si no hay clave o no existe; `undefined` si la lista está vacía. */
export function elegir<T>(items: readonly T[], clave: string | null | undefined, claveDe: (item: T) => string): T | undefined {
  if (!clave) return items[0];
  return items.find((item) => claveDe(item) === clave) ?? items[0];
}

/**
 * El diagrama que enseña la página: el llamado `nombre`; si hay `elemento` y no sale en él, el primer diagrama (declarados antes que el completo)
 * que lo tiene; sin `nombre`, el primero. `m.diagramasDe(tipo)` siempre trae al menos el diagrama completo (el último).
 */
export function diagramaActivo(m: Especificacion, tipo: TipoDiagrama, nombre?: string | null, elemento?: string | null): DiagramaVista {
  const diagramas = m.diagramasDe(tipo);
  const nombrado = nombre ? diagramas.find((d) => d.nombre === nombre) : undefined;
  if (elemento) {
    if (nombrado?.items.includes(elemento)) return nombrado;
    const conElemento = diagramas.find((d) => d.items.includes(elemento));
    if (conElemento) return conElemento;
  }
  return nombrado ?? diagramas[0];
}
