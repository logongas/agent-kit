/** Cuántos elementos son iguales al principio y, de los demás, cuántos al final. */
export function extremosIguales(
  antes: readonly string[],
  ahora: readonly string[],
): { principio: number; final: number } {
  const masCorta = Math.min(antes.length, ahora.length);
  let principio = 0,
    final = 0;
  while (principio < masCorta && antes[principio] === ahora[principio]) principio++;
  while (final < masCorta - principio && antes.at(-1 - final) === ahora.at(-1 - final)) final++;
  return { principio, final };
}
