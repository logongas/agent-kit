/** «4 estados · 6 cambios». Los estados son los distintos de las transiciones, sin contar «[*]». */
export function resumenDeEstados(st: { trans: { from: string; to: string }[] }): string {
  const estados = new Set(st.trans.flatMap((t) => [t.from, t.to]).filter((e) => e !== '[*]')).size;
  const cambios = st.trans.length;
  return `${estados} ${estados === 1 ? 'estado' : 'estados'} · ${cambios} ${cambios === 1 ? 'cambio' : 'cambios'}`;
}
