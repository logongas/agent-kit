import { ActivatedRouteSnapshot } from '@angular/router';

/**
 * El valor de `data[clave]` más profundo de la ruta activa: se baja desde la raíz por `firstChild` y gana el último valor distinto de `undefined`
 * (una hija sin `data[clave]` no anula el de su padre). `undefined` si ninguna ruta lo define.
 */
export function datoDeRuta(raiz: ActivatedRouteSnapshot, clave: string): unknown {
  let valor: unknown;
  let ruta: ActivatedRouteSnapshot | null = raiz;
  while (ruta) {
    const dato = ruta.data?.[clave];
    if (dato !== undefined) valor = dato;
    ruta = ruta.firstChild;
  }
  return valor;
}
