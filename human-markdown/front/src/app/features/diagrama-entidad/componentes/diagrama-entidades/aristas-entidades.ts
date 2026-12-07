import { Entidad } from '../../../../core/spec/modelo';
import { AristaDiagrama } from '../../../../shared/ui/componentes/diagrama/diagrama-layout';

/** Multiplicidad en notación UML: `0..N` es `*` y `1..N` es `1..*`; el resto no cambia. */
export const multiplicidadUml = (card: string): string =>
  card === '0..N' ? '*' : card === '1..N' ? '1..*' : card;

/** Una arista por cada par de entidades de `items` relacionadas, con el verbo de ida y el de vuelta si existe. */
export function aristasDeEntidades(entidades: Entidad[], items: string[]): AristaDiagrama[] {
  const enDiagrama = new Set(items);
  const vistos = new Set<string>();
  const aristas: AristaDiagrama[] = [];
  for (const entidad of entidades.filter((e) => enDiagrama.has(e.nombre))) {
    for (const relacion of entidad.relaciones.filter((r) => enDiagrama.has(r.destino))) {
      const par = [entidad.nombre, relacion.destino].sort().join('|');
      if (vistos.has(par)) continue;
      vistos.add(par);
      const vuelta = entidades
        .find((e) => e.nombre === relacion.destino)
        ?.relaciones.find((r) => r.destino === entidad.nombre);
      aristas.push({
        from: entidad.nombre,
        to: relacion.destino,
        label: relacion.verbo + (vuelta ? ' / ' + vuelta.verbo : ''),
        ends: {
          from: vuelta ? multiplicidadUml(vuelta.card) : '',
          to: multiplicidadUml(relacion.card),
        },
      });
    }
  }
  return aristas;
}
