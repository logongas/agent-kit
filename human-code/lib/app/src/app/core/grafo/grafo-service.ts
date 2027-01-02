import { DOCUMENT, inject, Injectable } from '@angular/core';

import { crearArbol, FORMATO, type Arbol, type Grafo } from '../../../../../grafo/index.ts';

export type MotivoError = 'sin-datos' | 'otro-formato' | 'ilegible';

export type Lectura =
  | { readonly correcta: true; readonly grafo: Grafo; readonly arbol: Arbol }
  | { readonly correcta: false; readonly motivo: MotivoError; readonly mensaje: string };

/** El grafo que lleva la página en `<script id="datos" type="application/json">`. Se lee una sola vez. */
@Injectable({ providedIn: 'root' })
export class GrafoService {
  readonly lectura: Lectura = leer(
    inject(DOCUMENT).querySelector('script#datos[type="application/json"]')?.textContent ?? '',
  );
}

function leer(texto: string): Lectura {
  // Sin datos, en su sitio sigue el hueco de la plantilla, que es un comentario
  if (!texto.trimStart().startsWith('{')) {
    return fallo(
      'sin-datos',
      'Esta página no lleva datos: es la plantilla de human-code. Hay que abrir la que se construye con los de una rama.',
    );
  }
  try {
    const grafo = JSON.parse(texto) as Grafo;
    if (grafo.formato !== FORMATO) {
      return fallo(
        'otro-formato',
        `Los datos tienen el formato ${grafo.formato ?? '(ninguno)'} y esta página lee el ${FORMATO}. Hay que volver a generarla con una sola versión de human-code.`,
      );
    }
    return { correcta: true, grafo, arbol: crearArbol(grafo) };
  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error);
    return fallo(
      'ilegible',
      `No se pueden leer los datos de esta página (${detalle}). Hay que volver a generarla.`,
    );
  }
}

function fallo(motivo: MotivoError, mensaje: string): Lectura {
  return { correcta: false, motivo, mensaje };
}
