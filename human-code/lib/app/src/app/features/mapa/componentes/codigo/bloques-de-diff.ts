import { conPunto, segun } from '../../../../shared/common/barra-estado/textos';
import type { Linea, Trozo } from './colorear';
import type { Fila, FilaPareja, Tramo } from './filas-de-diff';

/** Trozos seguidos de una línea que van apagados o encendidos. En `quitado` no hay ninguno: señala dónde falta algo. */
export interface Segmento {
  readonly tipo: 'apagado' | 'encendido' | 'quitado';
  readonly trozos: readonly Trozo[];
}

/** En una pareja, `antes` es la línea vieja y `cambiada` la que va debajo. Las que solo se han repartido son `igual`. */
export type TipoDeLinea = 'igual' | 'nueva' | 'borrada' | 'antes' | 'cambiada';

export interface LineaDeDiff {
  readonly tipo: TipoDeLinea;
  /** El de ahora. `null` si en ahora no está. */
  readonly numero: number | null;
  readonly segmentos: readonly Segmento[];
}

/** Lo que se pinta seguido. Un `aviso` no tiene líneas: habla de las que van detrás. */
export interface BloqueDeDiff {
  readonly tipo: 'lineas' | 'pareja' | 'plegado' | 'aviso';
  /** Lo que se dice encima o, si está plegado, en su lugar. */
  readonly texto: string | null;
  readonly lineas: readonly LineaDeDiff[];
}

const SIN_EMPAREJAR =
    'Aquí cambian demasiadas líneas para compararlas una a una: sale primero lo borrado y después lo nuevo',
  SOLO_ESPACIOS = 'Solo cambian los espacios';

/** Lo que se pinta de un diff, en orden y con los colores de cada versión. Lo igual que no está junto a un cambio sale plegado. */
export function bloquesDeDiff(
  filas: readonly Fila[],
  antes: readonly Linea[],
  ahora: readonly Linea[],
): BloqueDeDiff[] {
  const bloques: BloqueDeDiff[] = [];
  let sueltas: LineaDeDiff[] = [];
  const cerrarSueltas = (): void => {
    if (sueltas.length) bloques.push({ tipo: 'lineas', texto: null, lineas: sueltas });
    sueltas = [];
  };
  const cambia = (i: number): boolean => i in filas && filas[i].tipo !== 'igual';
  const estaLejos = (i: number): boolean =>
    i < filas.length && ![i - 1, i, i + 1].some((cercana) => cambia(cercana));

  for (let i = 0; i < filas.length; i++) {
    const fila = filas[i];
    if (fila.tipo === 'pareja') {
      cerrarSueltas();
      const anterior = filas[i - 1];
      // Un trozo entero que ha cambiado de sangría se lee junto, y se dice una vez
      const sigue = fila.soloEspacios && anterior?.tipo === 'pareja' && anterior.soloEspacios;
      const lineas = [
        ...(sigue ? bloques.pop()!.lineas : []),
        ...lineasDePareja(fila, antes, ahora),
      ];
      bloques.push({ tipo: 'pareja', texto: textoDePareja(fila), lineas });
    } else if (fila.tipo === 'igual') {
      let hasta = i;
      while (estaLejos(hasta)) hasta++;
      // Plegar una sola no ahorra nada
      if (hasta - i > 1) {
        cerrarSueltas();
        const lineas = filas
          .slice(i, hasta)
          .flatMap((lejana) =>
            lejana.tipo === 'igual' ? [lineaSuelta(lejana, antes, ahora)] : [],
          );
        bloques.push({ tipo: 'plegado', texto: textoDePlegado(lineas.length), lineas });
        i = hasta - 1;
      } else {
        sueltas.push(lineaSuelta(fila, antes, ahora));
      }
    } else {
      if (fila.demasiadoGrande && !esDemasiadoGrande(filas[i - 1])) {
        cerrarSueltas();
        bloques.push({ tipo: 'aviso', texto: SIN_EMPAREJAR, lineas: [] });
      }
      sueltas.push(lineaSuelta(fila, antes, ahora));
    }
  }
  cerrarSueltas();
  return bloques;
}

function esDemasiadoGrande(fila: Fila | undefined): boolean {
  return (fila?.tipo === 'borrada' || fila?.tipo === 'nueva') && fila.demasiadoGrande;
}

function textoDePlegado(cuantas: number): string {
  return `${conPunto(cuantas)} ${segun(cuantas, 'línea igual', 'líneas iguales')}`;
}

function textoDePareja({ partes, soloEspacios }: FilaPareja): string | null {
  if (soloEspacios) return SOLO_ESPACIOS;
  return partes.length > 1 ? `Antes era una sola línea; ahora son ${partes.length}` : null;
}

function lineaSuelta(
  fila: Exclude<Fila, FilaPareja>,
  antes: readonly Linea[],
  ahora: readonly Linea[],
): LineaDeDiff {
  if (fila.tipo === 'borrada') {
    const linea = antes[fila.antes - 1];
    const sangria = sangriaDe(linea).length;
    // Tachar la sangría solo pondría una raya delante
    const segmentos = segmentar(linea, { desde: 0, hasta: sangria }, []);
    const resto = recortar(linea, { desde: sangria, hasta: Infinity });
    return {
      tipo: 'borrada',
      numero: null,
      segmentos: [...segmentos, { tipo: 'encendido', trozos: resto }],
    };
  }
  const tipo = fila.tipo === 'nueva' ? 'encendido' : 'apagado';
  return {
    tipo: fila.tipo,
    numero: fila.ahora,
    segmentos: [{ tipo, trozos: ahora[fila.ahora - 1] }],
  };
}

/** Cada línea de ahora, con su parte de la de antes encima si hay algo que enseñar. */
function lineasDePareja(
  { antes: numeroAntes, partes, soloEspacios }: FilaPareja,
  antes: readonly Linea[],
  ahora: readonly Linea[],
): LineaDeDiff[] {
  const vieja = antes[numeroAntes - 1];
  return partes.flatMap((parte): LineaDeDiff[] => {
    const nueva = ahora[parte.ahora - 1];
    const cambiada: LineaDeDiff = {
      tipo: parte.antes || parte.encendidos.length ? 'cambiada' : 'igual',
      numero: parte.ahora,
      segmentos: segmentar(nueva, { desde: 0, hasta: Infinity }, parte.encendidos),
    };
    if (!parte.antes) return [cambiada];
    // Su parte empieza en una palabra: con la sangría queda alineada. Si se ha repartido, la de la línea que tiene debajo
    const sangria = soloEspacios ? '' : sangriaDe(partes.length > 1 ? nueva : vieja);
    const segmentos = segmentar(vieja, parte.antes, parte.antes.encendidos);
    if (sangria) segmentos.unshift({ tipo: 'apagado', trozos: [{ texto: sangria }] });
    return [{ tipo: 'antes', numero: null, segmentos }, cambiada];
  });
}

function sangriaDe(linea: Linea): string {
  const texto = linea.map((trozo) => trozo.texto).join('');
  return texto.slice(0, texto.length - texto.trimStart().length);
}

/** Lo encendido pierde su color: así se ve igual de bien en cualquier palabra. */
function segmentar(
  linea: Linea,
  { desde, hasta }: Tramo,
  encendidos: readonly Tramo[],
): Segmento[] {
  const segmentos: Segmento[] = [];
  const apagar = (tramo: Tramo): void => {
    const trozos = recortar(linea, tramo);
    if (trozos.length) segmentos.push({ tipo: 'apagado', trozos });
  };
  let vistoHasta = desde;
  for (const encendido of encendidos) {
    apagar({ desde: vistoHasta, hasta: encendido.desde });
    const trozos = recortar(linea, encendido).map(({ texto, cursiva }) => ({ texto, cursiva }));
    segmentos.push({ tipo: trozos.length ? 'encendido' : 'quitado', trozos });
    vistoHasta = encendido.hasta;
  }
  apagar({ desde: vistoHasta, hasta });
  return segmentos;
}

function recortar(linea: Linea, { desde, hasta }: Tramo): Trozo[] {
  const trozos: Trozo[] = [];
  let inicio = 0;
  for (const trozo of linea) {
    const texto = trozo.texto.slice(Math.max(0, desde - inicio), Math.max(0, hasta - inicio));
    if (texto) trozos.push({ ...trozo, texto });
    inicio += trozo.texto.length;
  }
  return trozos;
}
