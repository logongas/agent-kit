import { Pantalla } from '../../../../core/spec/modelo';
import { AristaDiagrama } from '../../../../shared/ui/componentes/diagrama/diagrama-layout';

/** Una arista por cada botón o enlace con destino entre pantallas de `items`; la ida y la vuelta se funden en una de dos puntas. */
export function aristasDePantallas(pantallas: Pantalla[], items: string[]): AristaDiagrama[] {
  const enDiagrama = new Set(items);
  const aristas: AristaDiagrama[] = [];
  for (const pantalla of pantallas.filter((p) => enDiagrama.has(p.id))) {
    for (const aff of pantalla.affs) {
      const destino = aff.destino;
      if (!destino || !enDiagrama.has(destino)) continue;
      const from = pantalla.id;
      const label = aff.nombre;
      const vuelta = aristas.find((x) => x.from === destino && x.to === from && !x.both);
      if (vuelta) {
        vuelta.both = true;
        vuelta.labelBack = label;
      } else if (!aristas.some((x) => x.from === from && x.to === destino && x.label === label)) {
        aristas.push({ from, to: destino, label });
      }
    }
  }
  return aristas;
}
