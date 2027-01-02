import { diffArrays } from 'diff';

import { extremosIguales } from './extremos-iguales';
import type { ParteDePareja, Tramo } from './filas-de-diff';

/** Una palabra o un signo, con su sitio. En las de ahora, `linea` es su posición en la pareja. */
interface Signo extends Tramo {
  readonly texto: string;
  readonly linea: number;
}

/** Signos seguidos, iguales o distintos en las dos versiones, por posición en la lista de cada una. */
interface Bloque {
  readonly igual: boolean;
  /** Las que tiene, si es igual. */
  readonly palabras: number;
  readonly desdeAntes: number;
  readonly desdeAhora: number;
  hastaAntes: number;
  hastaAhora: number;
}

/** Una palabra, `?.` o un signo suelto. Los espacios no cuentan. */
const SIGNOS = /\?\.|[\p{L}\p{N}_$]+|\S/gu;

/** Si la línea entera es de un comentario, aunque sea de los que ocupan varias. */
export function esComentario(linea: string): boolean {
  return /^(\/\/|\/?\*|<!--)/.test(linea.trim());
}

export function contarSignos(linea: string): number {
  return linea.match(SIGNOS)?.length ?? 0;
}

/** Enciende lo distinto de una línea de antes y de las de ahora en que se ha convertido. `primera` es el número de la primera. */
export function compararPareja(
  lineaAntes: string,
  lineasAhora: readonly string[],
  primera: number,
): { partes: ParteDePareja[]; soloEspacios: boolean } {
  const antes = partirEnSignos(lineaAntes, 0),
    ahora = lineasAhora.flatMap(partirEnSignos);
  const bloques = compararSignos(antes, ahora);
  const repartida = lineasAhora.length > 1;
  if (!repartida && bloques.every(({ igual }) => igual)) {
    return { partes: [enteras(lineaAntes, lineasAhora[0], primera)], soloEspacios: true };
  }

  const cortes = [...lineasAhora.keys()].map((linea) => dondeEmpieza(linea, ahora, bloques));
  cortes.push(antes.length);
  const distintos = juntarCercanos(bloques, ahora, esComentario(lineaAntes));
  const partes = lineasAhora.map((_, linea): ParteDePareja => {
    const encendidosAntes: Tramo[] = [],
      encendidosAhora: Tramo[] = [];
    for (const bloque of distintos) {
      const deAhora = ahora
        .slice(bloque.desdeAhora, bloque.hastaAhora)
        .filter((signo) => signo.linea === linea);
      const deAntes = antes.slice(
        Math.max(bloque.desdeAntes, cortes[linea]),
        Math.min(bloque.hastaAntes, cortes[linea + 1]),
      );
      // La coma que se pone detrás del último al repartir una lista no es un cambio
      const comaFinal =
        repartida && !deAntes.length && deAhora.length === 1 && deAhora[0].texto === ',';
      if (comaFinal) continue;
      if (deAhora.length) encendidosAhora.push(abarcar(deAhora));
      if (deAntes.length) encendidosAntes.push(abarcar(deAntes));
      if (deAntes.length && !deAhora.length) {
        encendidosAhora.push(...huecoDe(bloque, linea, ahora));
      }
    }
    const suyos = antes.slice(cortes[linea], cortes[linea + 1]);
    const seEnsena =
      suyos.length && (!repartida || encendidosAhora.length || encendidosAntes.length);
    return {
      ahora: primera + linea,
      encendidos: encendidosAhora,
      antes: seEnsena ? { ...abarcar(suyos), encendidos: encendidosAntes } : null,
    };
  });
  return { partes, soloEspacios: false };
}

function partirEnSignos(texto: string, linea: number): Signo[] {
  return Array.from(texto.matchAll(SIGNOS), ({ 0: signo, index }) => ({
    texto: signo,
    linea,
    desde: index,
    hasta: index + signo.length,
  }));
}

/** Las dos líneas encendidas de principio a fin, con su sangría. */
function enteras(antes: string, ahora: string, numero: number): ParteDePareja {
  const entera = { desde: 0, hasta: antes.length };
  return {
    ahora: numero,
    encendidos: [{ desde: 0, hasta: ahora.length }],
    antes: { ...entera, encendidos: [entera] },
  };
}

function abarcar(signos: readonly Signo[]): Tramo {
  return { desde: signos[0].desde, hasta: signos.at(-1)!.hasta };
}

/** El sitio de la línea donde estaba lo que se ha quitado, si es de ella. */
function huecoDe({ desdeAhora }: Bloque, linea: number, ahora: readonly Signo[]): Tramo[] {
  const siguiente = ahora[desdeAhora],
    anterior = ahora[desdeAhora - 1];
  if (siguiente?.linea === linea) return [{ desde: siguiente.desde, hasta: siguiente.desde }];
  if (anterior?.linea === linea) return [{ desde: anterior.hasta, hasta: anterior.hasta }];
  return [];
}

/** Bloques iguales y distintos, alternos. Lo igual de los extremos se aparta antes, para que lo distinto quede junto en medio. */
function compararSignos(antes: readonly Signo[], ahora: readonly Signo[]): Bloque[] {
  const textosAntes = antes.map(({ texto }) => texto),
    textosAhora = ahora.map(({ texto }) => texto);
  const { principio, final } = extremosIguales(textosAntes, textosAhora);
  const bloques: Bloque[] = [];
  let desdeAntes = 0,
    desdeAhora = 0;
  const anadirIgual = (cuantos: number, palabras: number): void => {
    if (!cuantos) return;
    const hastaAntes = desdeAntes + cuantos,
      hastaAhora = desdeAhora + cuantos;
    bloques.push({ igual: true, palabras, desdeAntes, desdeAhora, hastaAntes, hastaAhora });
    desdeAntes = hastaAntes;
    desdeAhora = hastaAhora;
  };

  // Los extremos nunca se juntan con lo distinto, tengan las palabras que tengan
  anadirIgual(principio, Infinity);
  const trozos = diffArrays(
    textosAntes.slice(principio, antes.length - final),
    textosAhora.slice(principio, ahora.length - final),
  );
  for (const { added, removed, count, value } of trozos) {
    if (!added && !removed) {
      anadirIgual(count, value.filter((texto) => /[\p{L}\p{N}]/u.test(texto)).length);
      continue;
    }
    let bloque = bloques.at(-1);
    if (!bloque || bloque.igual) {
      const vacio = { hastaAntes: desdeAntes, hastaAhora: desdeAhora };
      bloque = { igual: false, palabras: 0, desdeAntes, desdeAhora, ...vacio };
      bloques.push(bloque);
    }
    if (added) bloque.hastaAhora = desdeAhora += count;
    else bloque.hastaAntes = desdeAntes += count;
  }
  anadirIgual(final, Infinity);
  return bloques;
}

/** Dónde empieza, en la línea de antes, lo que ahora es esa línea de la pareja: así se parte por el mismo sitio. */
function dondeEmpieza(linea: number, ahora: readonly Signo[], bloques: readonly Bloque[]): number {
  if (!linea) return 0;
  const primero = ahora.findIndex((signo) => signo.linea >= linea);
  const bloque = bloques.find(
    ({ desdeAhora, hastaAhora }) => primero >= desdeAhora && primero < hastaAhora,
  );
  // Las últimas líneas están en blanco
  if (!bloque) return bloques.at(-1)!.hastaAntes;
  if (bloque.igual) return bloque.desdeAntes + primero - bloque.desdeAhora;
  return primero === bloque.desdeAhora ? bloque.desdeAntes : bloque.hastaAntes;
}

/**
 * Los bloques distintos, juntando en uno los de la misma línea separados por uno o dos signos. En un comentario se lee seguido:
 * también los junta una palabra suelta.
 */
function juntarCercanos(
  bloques: readonly Bloque[],
  ahora: readonly Signo[],
  enComentario: boolean,
): Bloque[] {
  const lineaDe = (signo: number): number => (ahora[signo] ?? ahora[0]).linea;
  const estorba = ({ palabras, desdeAhora, hastaAhora }: Bloque): boolean =>
    !(palabras === 0 && hastaAhora - desdeAhora <= 2) && !(enComentario && palabras <= 1);

  const distintos: Bloque[] = [];
  let separacion: Bloque | undefined;
  for (const bloque of bloques) {
    if (bloque.igual) {
      separacion = bloque;
      continue;
    }
    const anterior = distintos.at(-1);
    if (
      anterior &&
      separacion &&
      !estorba(separacion) &&
      lineaDe(anterior.desdeAhora) === lineaDe(bloque.hastaAhora - 1)
    ) {
      anterior.hastaAntes = bloque.hastaAntes;
      anterior.hastaAhora = bloque.hastaAhora;
    } else {
      distintos.push({ ...bloque });
    }
  }
  return distintos;
}
