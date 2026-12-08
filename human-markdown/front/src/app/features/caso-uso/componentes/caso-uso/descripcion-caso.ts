import type { CasoUso, Paso } from '../../../../core/spec/modelo';

/** Un paso como en `spec.md`: `3. Pulsa «Registrarse» [Cliente.Crear] -> P-23`. */
function lineaDePaso(p: Paso): string {
  const accion = p.accion ? ` [${p.accion.entidad}.${p.accion.nombre}]` : '';
  const pantalla = p.llevaA ? ` -> ${p.llevaA}` : '';
  return `    ${p.n}. ${p.text}${accion}${pantalla}`;
}

/** El caso de uso en texto, con la misma forma que su bloque `caso-uso` de `spec.md`. */
export function descripcionDeCaso(c: CasoUso): string {
  const lineas = [`${c.id} · ${c.nombre}`, `  actor: ${c.actor}`];
  if (c.requisitos.length) lineas.push(`  requisitos: ${c.requisitos.join(', ')}`);
  if (c.pantallas.length) lineas.push(`  pantallas: ${c.pantallas.join(', ')}`);
  lineas.push('  pasos:', ...c.pasos.map(lineaDePaso));
  if (c.alternativas.length) lineas.push('  alternativas:', ...c.alternativas.map(lineaDePaso));
  return lineas.join('\n');
}
