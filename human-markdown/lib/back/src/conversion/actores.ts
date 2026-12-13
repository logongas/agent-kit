/** Minúsculas y sin tildes. */
export const normalizar = (s: string): string =>
  s.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Los actores declarados a los que corresponde el `actor` de una operación o un caso de uso:
 * cada trozo separado por comas vale por el actor con ese nombre o por los que empiezan por él
 * seguido de un espacio («Cliente» → «Cliente particular» y «Cliente empresa»), sin contar
 * mayúsculas ni tildes. Devuelve los nombres tal como están declarados, sin repetir, en el orden
 * de la declaración, y los trozos que no encajan con ninguno.
 */
export function resolverActores(
  texto: string,
  actores: readonly string[],
): { actores: string[]; noExisten: string[] } {
  const declarados = actores.map((nombre) => ({
    nombre,
    normalizado: normalizar(nombre),
  }));
  const encontrados = new Set<string>();
  const noExisten: string[] = [];
  for (const trozo of texto.split(',')) {
    const n = normalizar(trozo);
    const encajan = declarados.filter(
      (a) => a.normalizado === n || a.normalizado.startsWith(`${n} `),
    );
    if (!encajan.length) noExisten.push(trozo.trim());
    for (const a of encajan) encontrados.add(a.nombre);
  }
  return {
    actores: [...new Set(actores.filter((a) => encontrados.has(a)))],
    noExisten,
  };
}
