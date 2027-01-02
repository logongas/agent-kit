/** Lo que leen los tests: el esquema, el grafo mínimo y el ejemplo. Cada llamada da una copia nueva, que se puede romper. */
import { readFileSync } from 'node:fs';
import type { Grafo } from '../index.ts';

export interface Esquema {
  properties?: Record<string, Esquema>;
  required?: string[];
  $defs?: Record<string, Esquema>;
  [palabra: string]: unknown;
}

const leer = (ruta: string) => JSON.parse(readFileSync(new URL(ruta, import.meta.url), 'utf8'));

export const leerEsquema = (): Esquema => leer('../grafo.schema.json');
export const leerMinimo = (): Grafo => leer('./minimo.json');
export const leerEjemplo = (): Grafo => leer('../../../example/grafo.json');
