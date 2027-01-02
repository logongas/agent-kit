import { diffArrays } from 'diff';

import { partirEnLineas } from './colorear';
import { emparejar } from './emparejar';
import { extremosIguales } from './extremos-iguales';
import type { Fila } from './filas-de-diff';
import { compararPareja, contarSignos } from './palabras-distintas';

export interface Diff {
  /** Con cada línea de las dos versiones, una vez y en orden. */
  readonly filas: readonly Fila[];
  /** Los textos son distintos y las filas, todas iguales: solo cambian los `\r\n` o el último salto. */
  readonly soloFinalesDeLinea: boolean;
}

/** Líneas seguidas, todas iguales en las dos versiones o todas distintas. Las posiciones empiezan en 0. */
interface TramoDeLineas {
  readonly iguales: boolean;
  readonly desdeAntes: number;
  readonly desdeAhora: number;
  hastaAntes: number;
  hastaAhora: number;
}

/** Con más líneas quitadas y puestas, buscar cuáles son iguales tarda demasiado: lo que cambia es un solo tramo, sin emparejar. */
export const LINEAS_DISTINTAS_MAXIMAS = 2_000;

/**
 * Lo que se empareja en un fichero, como mucho: unas 200 líneas normales por otras 200. Un tramo pesa lo que tiene antes por lo que
 * tiene ahora, que es como crece el trabajo. Si entre todos pasan, los más grandes salen sin emparejar.
 */
const PESO_MAXIMO = 8_000_000;

/** Lo que pesa una línea, además de uno por cada palabra o signo: también cuesta la que está en blanco. */
const PESO_DE_LINEA = 4;

/** Lo que cambia entre dos textos, línea sobre línea. Tarda: el resultado lo guarda quien lo pide. */
export function calcularDiff(textoAntes: string, textoAhora: string): Diff {
  const antes = lineasDe(textoAntes),
    ahora = lineasDe(textoAhora);
  const buscados = buscarIguales(antes, ahora);
  const tramos = buscados ?? soloExtremosIguales(antes, ahora);
  const seEmparejan = buscados ? losQueCaben(buscados, antes, ahora) : new Set<TramoDeLineas>();
  return {
    filas: tramos.flatMap((tramo) => {
      if (tramo.iguales) return filasIguales(tramo);
      return seEmparejan.has(tramo)
        ? filasEmparejadas(tramo, antes, ahora)
        : filasSinEmparejar(tramo);
    }),
    soloFinalesDeLinea: textoAntes !== textoAhora && tramos.every(({ iguales }) => iguales),
  };
}

/** Las mismas que se pintan, salvo que un fichero vacío no tiene ninguna. */
function lineasDe(texto: string): string[] {
  return texto ? partirEnLineas(texto) : [];
}

/** Los tramos iguales y distintos, alternos. `null` si hay demasiadas líneas distintas. */
function buscarIguales(antes: string[], ahora: string[]): TramoDeLineas[] | null {
  const trozos = diffArrays(antes, ahora, { maxEditLength: LINEAS_DISTINTAS_MAXIMAS });
  if (!trozos) return null;
  const tramos: TramoDeLineas[] = [];
  let hastaAntes = 0,
    hastaAhora = 0;
  for (const { added, removed, count } of trozos) {
    const iguales = !added && !removed;
    let tramo = tramos.at(-1);
    if (!tramo || iguales || tramo.iguales) {
      const desde = { desdeAntes: hastaAntes, desdeAhora: hastaAhora };
      tramo = { iguales, ...desde, hastaAntes, hastaAhora };
      tramos.push(tramo);
    }
    if (!added) tramo.hastaAntes = hastaAntes += count;
    if (!removed) tramo.hastaAhora = hastaAhora += count;
  }
  return tramos;
}

/** Lo igual del principio, lo igual del final y, en medio, todo distinto. */
function soloExtremosIguales(antes: string[], ahora: string[]): TramoDeLineas[] {
  const { principio, final } = extremosIguales(antes, ahora);
  const medio = {
    desdeAntes: principio,
    desdeAhora: principio,
    hastaAntes: antes.length - final,
    hastaAhora: ahora.length - final,
  };
  return [
    { iguales: true, desdeAntes: 0, desdeAhora: 0, hastaAntes: principio, hastaAhora: principio },
    { iguales: false, ...medio },
    {
      iguales: true,
      desdeAntes: medio.hastaAntes,
      desdeAhora: medio.hastaAhora,
      hastaAntes: antes.length,
      hastaAhora: ahora.length,
    },
  ];
}

/** Los tramos distintos que se emparejan: de menor a mayor, mientras no se pase del peso máximo. */
function losQueCaben(
  tramos: readonly TramoDeLineas[],
  antes: string[],
  ahora: string[],
): Set<TramoDeLineas> {
  const pesoDe = (lineas: string[]): number =>
    lineas.reduce((peso, linea) => peso + PESO_DE_LINEA + contarSignos(linea), 0);
  const pesados = tramos
    .filter((tramo) => !tramo.iguales && tieneLasDos(tramo))
    .map((tramo) => ({
      tramo,
      peso:
        pesoDe(antes.slice(tramo.desdeAntes, tramo.hastaAntes)) *
        pesoDe(ahora.slice(tramo.desdeAhora, tramo.hastaAhora)),
    }))
    .sort((uno, otro) => uno.peso - otro.peso);
  let total = 0;
  return new Set(
    pesados.filter(({ peso }) => (total += peso) <= PESO_MAXIMO).map(({ tramo }) => tramo),
  );
}

function tieneLasDos({ desdeAntes, hastaAntes, desdeAhora, hastaAhora }: TramoDeLineas): boolean {
  return desdeAntes < hastaAntes && desdeAhora < hastaAhora;
}

function filasIguales({ desdeAntes, hastaAntes, desdeAhora }: TramoDeLineas): Fila[] {
  return Array.from({ length: hastaAntes - desdeAntes }, (_, i) => ({
    tipo: 'igual',
    antes: desdeAntes + i + 1,
    ahora: desdeAhora + i + 1,
  }));
}

/** Primero lo borrado y luego lo nuevo. Si solo hay de lo uno o de lo otro, no faltaba nada por emparejar. */
function filasSinEmparejar(tramo: TramoDeLineas): Fila[] {
  const demasiadoGrande = tieneLasDos(tramo);
  const filas: Fila[] = [];
  for (let i = tramo.desdeAntes; i < tramo.hastaAntes; i++) {
    filas.push({ tipo: 'borrada', antes: i + 1, demasiadoGrande });
  }
  for (let i = tramo.desdeAhora; i < tramo.hastaAhora; i++) {
    filas.push({ tipo: 'nueva', ahora: i + 1, demasiadoGrande });
  }
  return filas;
}

function filasEmparejadas(tramo: TramoDeLineas, antes: string[], ahora: string[]): Fila[] {
  const suyasAntes = antes.slice(tramo.desdeAntes, tramo.hastaAntes),
    suyasAhora = ahora.slice(tramo.desdeAhora, tramo.hastaAhora);
  return emparejar(suyasAntes, suyasAhora).map((grupo): Fila => {
    const numeroAhora = tramo.desdeAhora + (grupo.ahora[0] ?? 0) + 1;
    if (grupo.antes === null) return { tipo: 'nueva', ahora: numeroAhora, demasiadoGrande: false };
    const numeroAntes = tramo.desdeAntes + grupo.antes + 1;
    if (!grupo.ahora.length) return { tipo: 'borrada', antes: numeroAntes, demasiadoGrande: false };
    const lineas = grupo.ahora.map((i) => suyasAhora[i]);
    return {
      tipo: 'pareja',
      antes: numeroAntes,
      ...compararPareja(suyasAntes[grupo.antes], lineas, numeroAhora),
    };
  });
}
