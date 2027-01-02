/** Todos los números y colores del mapa que se pueden retocar. Los colores de los estados no: vienen en el JSON. */

import type { IdEstado } from '../grafo/index.ts';

/** En unidades del suelo. `carpeta` es su canto; `cerrada`, el lado de una carpeta cerrada. */
export const FIGURA = { lado: 1, base: 0.9, porLineas: 0.5, carpeta: 0.3, cerrada: 2 };
export const alturaDe = (lineas: number): number => FIGURA.base + FIGURA.porLineas * Math.log10(1 + lineas);

/** `x` e `y`, entre hermanos, van por profundidad (la 0 es entre raíces). Lo demás, entre la carpeta y lo de dentro. */
export const HUECO = { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, 0.8, 0.7, 0.7, 0.7], borde: 0.45, arriba: 0.35, nombre: 0.85 };

/** `directo`, `abre` y `soloTipo` son lo que pesa cada relación al ordenar. */
export const ORDEN = { porColumna: 4, barridos: 12, directo: 10, abre: 20, soloTipo: 1 };

/** Lo que le cuesta a una flecha cada cosa. Con más de `celdasMax` celdas se usa `celdaGrande`. */
export const COSTE = {
  celda: 0.2, celdaGrande: 0.3, celdasMax: 15000,
  girar: 0.9, cruzar: 1.6, encima: 1.2, pisar: 6, sombra: 1.6, junto: 1.5, nombre: 0.6,
  // Ir sobre una de sus dos piezas, al lado de otra flecha, salir lejos del centro y salir por donde ya sale o llega otra
  propio: 0.5, pegada: 0.12, descentrar: 0.8, ocupada: 3,
  /** Suelo libre alrededor del mapa, por si hay que rodearlo. */
  margen: 2,
};

/** Las caras de una figura: cuánto color les queda a las dos de los lados (la de arriba lo lleva entero) y, en píxeles, sus bordes. El de `foco` rodea la figura por detrás: se ve la mitad. `contorno`, el de lo que aún no existía en «Antes», con sus trazos. */
export const CARA = { izquierda: 0.78, derecha: 0.55, borde: 0.7, bordeCarpeta: 1.2, elegida: 2.5, encendida: 2, foco: 9, contorno: 1.4, trazos: '5 4' };

/** El nombre de una carpeta abierta, escrito en el suelo: la letra más grande, su distancia a la esquina y su contorno (por letra). */
export const NOMBRE = { letra: 0.58, x: 0.25, y: 0.24, contorno: 0.32 };
export const FUENTE = 'Inter, "Noto Sans", system-ui, sans-serif';

/**
 * En píxeles, menos `actual`, que multiplica el grosor de su paso, y `punta`, que va en grosores.
 * Una relación va de `fina` a `gruesa`, y engorda `porDoble` cada vez que se dobla lo que junta. Por debajo de `escala`, en píxeles
 * por unidad, adelgazan con el mapa, hasta `fina`: si no, en uno pequeño la punta de un paso sería más larga que su flecha.
 */
export const FLECHA = {
  paso: 4, actual: 1.5, vuelta: 1.8, fina: 2.2, gruesa: 5, porDoble: 0.5,
  esquina: 9, trazos: '7 5', punta: 4.4, zona: 12, escala: 26,
};

/** En píxeles. `separacion`, entre los centros de dos; `paso`, lo que se corre cada vez para buscar sitio. */
export const BOTON = { radio: 8, separacion: 18, paso: 2, signo: 3.5, trazo: 1.6 };

/**
 * En píxeles. `lejos`, cuánto se separa como mucho de su pieza, va por prioridad (0 a 5): las dos primeras no tienen tope, para que
 * no se pierdan nunca. `tejado` y `nombre`, lo que cuesta pisar un tejado ajeno o un nombre del suelo; `propia`, en `compacto`, tapar medio edificio suyo, que ahí es perderlo; `paso`, cada cuánto se prueba un sitio; `relleno`, a cada lado del texto.
 */
export const ROTULO = {
  alto: 22, letra: 13, relleno: 7, aire: 2, paso: 6,
  maximo: 40, lejos: [Infinity, Infinity, 110, 70, 60, 50], tejado: 25, nombre: 10, propia: 30, guia: 9, minSuelo: 9,
  // Cómo se ve: sus esquinas, lo que se mete dentro del rótulo el recuadro del número o de la marca, la línea guía y lo que rodea al del paso actual, que no pasa de `aire`
  radio: 5, metido: 3, grosorGuia: 1, actual: 2,
};

/** El borde del rótulo dice el estado sin contar con el color. En píxeles; `grosor` 0, sin borde. Con las puntas redondas, `0 4` son puntos. */
export const BORDE: Record<IdEstado, { grosor: number; trazos: string | null }> = {
  nuevo: { grosor: 2.5, trazos: null }, cambiado: { grosor: 1, trazos: null }, receta: { grosor: 2, trazos: '0 4' },
  borrado: { grosor: 1.5, trazos: '5 4' }, igual: { grosor: 0, trazos: null },
};

/** El número de una flecha que junta varias. En píxeles; `paso`, cada cuánto se prueba un sitio a lo largo de la flecha. */
export const PILDORA = { alto: 18, letra: 12, relleno: 7, paso: 6, borde: 1.5 };

/** En píxeles. `tapar`, lo que cuesta tapar un rótulo sin número o un botón de otra carpeta: los números y los botones suyos no se tapan. */
export const FICHA = { linea: 18, letra: 13, relleno: 9, radio: 6, tapar: 25 };

/**
 * `arrastre`, los píxeles desde los que mover el ratón apretado ya no es pulsar. `escala`, en píxeles por unidad: mínima, máxima al
 * encajar y máxima con la rueda. `espera`, lo que se tarda en avisar, en milisegundos, de que el ratón está sobre otro nodo. `rueda`, cuánto acerca cada píxel que gira. `margen`, el que deja encajar.
 * `asomar`, lo que se separa del borde de la ventana el nodo al que se llega con el teclado.
 */
export const MOVIMIENTO = { ms: 250, espera: 60, arrastre: 5, escala: [8, 46, 110], rueda: 0.0015, margen: 30, asomar: 12 };

/** `contorno` es el de lo que aún no existía en «Antes»: a 0, no sale. De un rótulo apagado, `rotulo` es el fondo y `letra`, lo escrito: tiene que poder leerse. */
export const OPACIDAD = { pieza: 0.15, carpeta: 0.4, encima: 0.3, contorno: 1, pasos: 0.35, rotulo: 0.35, letra: 0.7 };

/** `suelo`, el de las carpetas abiertas, va por profundidad. `hueco` es el contorno de lo que aún no existía. `carpeta` es el fondo de su rótulo; `oscuro` y `claro`, las dos letras. */
export const COLOR = {
  fondo: '#1a2b3e', borde: '#0e1a27', elegido: '#ffffff', encendido: '#ffe27a', foco: '#b6ff3c',
  suelo: ['#1d3247', '#234059', '#2b4d6c', '#345b7e', '#3c678e'],
  cerrada: '#56708a', canto: '#47698c', nombre: '#eaf4ff', contorno: '#1f3d57', hueco: '#8fb0cf',
  flecha: '#a9c4de', http: '#7fe0c3', ciclo: '#ff6f91', paso: '#f4f8fc', actual: '#ff3d78', elegida: '#ffe27a', comparar: '#c2bdb4',
  boton: '#1a2b3e', carpeta: '#1a2b3e', numero: '#e0245e', letraDelNumero: '#ffffff', oscuro: '#14212f', claro: '#eef4fa',
};
