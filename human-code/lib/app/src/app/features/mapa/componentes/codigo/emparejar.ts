import { esComentario } from './palabras-distintas';

/** Lo que va junto, por posición: una línea de antes con las suyas de ahora, o una sola línea sin pareja. */
export interface Grupo {
  /** `null` en una línea nueva. */
  readonly antes: number | null;
  /** Seguidas. Ninguna en una línea borrada. */
  readonly ahora: readonly number[];
}

const LINEAS_MAXIMAS_POR_PAREJA = 10,
  PARECIDO_MINIMO = 0.5,
  /** Entre dos grupos igual de parecidos, el de menos líneas. */
  COSTE_POR_LINEA_DE_MAS = 0.005;

interface LineaPorComparar {
  readonly texto: string;
  readonly palabras: readonly string[];
  readonly esComentario: boolean;
}

/** Empareja cada línea de antes con las de ahora a las que más se parece, sin cruzar parejas. */
export function emparejar(antes: readonly string[], ahora: readonly string[]): Grupo[] {
  return conSignosSueltos(mejoresGrupos(antes, ahora), antes, ahora);
}

/**
 * La combinación de parejas que más parecido suma. Se mira desde el final: lo mejor desde la línea `i` de antes y la `j` de ahora
 * sale de lo mejor desde las siguientes. `elegido` guarda, para cada `i` y `j`, con cuántas líneas de ahora se empareja la `i`, o
 * qué línea se queda sin pareja.
 */
function mejoresGrupos(textosAntes: readonly string[], textosAhora: readonly string[]): Grupo[] {
  const BORRADA = 0,
    NUEVA = -1;
  const antes = textosAntes.map(porComparar),
    ahora = textosAhora.map(porComparar);
  const ancho = ahora.length + 1;
  const elegido = new Int8Array(antes.length * ancho);
  let sumasSiguientes = new Float64Array(ancho);
  for (let i = antes.length - 1; i >= 0; i--) {
    const sumas = new Float64Array(ancho);
    const parecidoCon = compararCon(antes[i]);
    for (let j = ahora.length - 1; j >= 0; j--) {
      let mejor = sumasSiguientes[j],
        eleccion = BORRADA;
      if (sumas[j + 1] >= mejor) {
        mejor = sumas[j + 1];
        eleccion = NUEVA;
      }
      parecidoCon(ahora, j).forEach((parecido, deMas) => {
        if (parecido < PARECIDO_MINIMO) return;
        const suma = parecido - deMas * COSTE_POR_LINEA_DE_MAS + sumasSiguientes[j + deMas + 1];
        if (suma > mejor) {
          mejor = suma;
          eleccion = deMas + 1;
        }
      });
      sumas[j] = mejor;
      elegido[i * ancho + j] = eleccion;
    }
    sumasSiguientes = sumas;
  }

  const grupos: Grupo[] = [];
  let i = 0,
    j = 0;
  while (i < antes.length || j < ahora.length) {
    const eleccion =
      i === antes.length ? NUEVA : j === ahora.length ? BORRADA : elegido[i * ancho + j];
    if (eleccion === NUEVA) {
      grupos.push({ antes: null, ahora: [j++] });
    } else {
      grupos.push({ antes: i++, ahora: Array.from({ length: eleccion }, () => j++) });
    }
  }
  return grupos;
}

function porComparar(texto: string): LineaPorComparar {
  return {
    texto: texto.trim(),
    palabras: texto.match(/[\p{L}\p{N}_]{2,}/gu) ?? [],
    esComentario: esComentario(texto),
  };
}

/** Da una función con lo que se parece esta línea a las de ahora desde `j`: a la primera, a las dos primeras... */
function compararCon(
  antes: LineaPorComparar,
): (ahora: readonly LineaPorComparar[], j: number) => number[] {
  const veces = contar(antes.palabras);
  return (ahora, j) => {
    const parecidos: number[] = [];
    const usadas = new Map<string, number>();
    let comunes = 0,
      palabras = 0;
    const hasta = Math.min(j + LINEAS_MAXIMAS_POR_PAREJA, ahora.length);
    for (let k = j; k < hasta && ahora[k].esComentario === antes.esComentario; k++) {
      palabras += ahora[k].palabras.length;
      for (const palabra of ahora[k].palabras) {
        const usada = usadas.get(palabra) ?? 0;
        if (usada >= (veces.get(palabra) ?? 0)) continue;
        usadas.set(palabra, usada + 1);
        comunes++;
      }
      const misma = k === j && antes.texto !== '' && antes.texto === ahora[k].texto;
      parecidos.push(misma ? 1 : parecido(comunes, antes.palabras.length, palabras));
    }
    return parecidos;
  };
}

/** De 0 a 1. Con una sola palabra en común no se parecen. A una línea a la que se ha añadido mucho le basta con conservar lo suyo. */
function parecido(comunes: number, deAntes: number, deAhora: number): number {
  if (comunes < 2) return 0;
  return Math.max((2 * comunes) / (deAntes + deAhora), (comunes / deAntes) * 0.8);
}

function contar(palabras: readonly string[]): Map<string, number> {
  const veces = new Map<string, number>();
  for (const palabra of palabras) veces.set(palabra, (veces.get(palabra) ?? 0) + 1);
  return veces;
}

/**
 * Mete en cada pareja la línea nueva de al lado que solo tiene signos, si la de antes empezaba o acababa por ellos: al repartir
 * `f({ a, b })`, la última línea es `})` y no se parece a nada.
 */
function conSignosSueltos(
  grupos: readonly Grupo[],
  antes: readonly string[],
  ahora: readonly string[],
): Grupo[] {
  const signosDe = (grupo: Grupo | undefined): string => {
    if (!grupo || grupo.antes !== null) return '';
    const texto = ahora[grupo.ahora[0]].trim();
    return /\p{L}/u.test(texto) ? '' : texto;
  };
  const hechos: Grupo[] = [];
  for (let i = 0; i < grupos.length; i++) {
    const grupo = grupos[i];
    if (grupo.antes === null || !grupo.ahora.length) {
      hechos.push(grupo);
      continue;
    }
    const entera = antes[grupo.antes].trim();
    const suyas = [...grupo.ahora];
    const siguiente = signosDe(grupos[i + 1]);
    if (
      siguiente &&
      entera.endsWith(siguiente) &&
      !ahora[suyas.at(-1)!].trim().endsWith(siguiente)
    ) {
      suyas.push(...grupos[++i].ahora);
    }
    const anterior = signosDe(hechos.at(-1));
    if (anterior && entera.startsWith(anterior) && !ahora[suyas[0]].trim().startsWith(anterior)) {
      suyas.unshift(...hechos.pop()!.ahora);
    }
    hechos.push({ antes: grupo.antes, ahora: suyas });
  }
  return hechos;
}
