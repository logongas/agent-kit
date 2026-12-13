import { ActivatedRouteSnapshot } from '@angular/router';

import { datoDeRuta } from './datos-ruta';

/** Una ruta mínima: solo lo que lee `datoDeRuta` (`data` y `firstChild`). */
function ruta(data: Record<string, unknown> | undefined, firstChild: ActivatedRouteSnapshot | null = null): ActivatedRouteSnapshot {
  return { data, firstChild } as unknown as ActivatedRouteSnapshot;
}

describe('datoDeRuta', () => {
  it('una raíz sin el dato devuelve undefined', () => {
    expect(datoDeRuta(ruta({}), 'robot')).toBeUndefined();
  });

  it('una ruta sin data devuelve undefined', () => {
    expect(datoDeRuta(ruta(undefined), 'robot')).toBeUndefined();
  });

  it('el dato del padre se mantiene si la hija no lo define', () => {
    const raiz = ruta({}, ruta({ robot: false }, ruta({ title: 'hija' })));
    expect(datoDeRuta(raiz, 'robot')).toBe(false);
  });

  it('gana la ruta más profunda: padre true e hija false da false', () => {
    const raiz = ruta({ robot: true }, ruta({ robot: false }));
    expect(datoDeRuta(raiz, 'robot')).toBe(false);
  });

  it('gana la ruta más profunda: padre false e hija true da true', () => {
    const raiz = ruta({}, ruta({ robot: false }, ruta({ robot: true })));
    expect(datoDeRuta(raiz, 'robot')).toBe(true);
  });

  it('un valor undefined explícito en la hija no anula el del padre', () => {
    const raiz = ruta({ robot: false }, ruta({ robot: undefined }));
    expect(datoDeRuta(raiz, 'robot')).toBe(false);
  });

  it('un valor falsy definido (0, cadena vacía) gana igualmente', () => {
    const raiz = ruta({ x: 5 }, ruta({ x: 0 }));
    expect(datoDeRuta(raiz, 'x')).toBe(0);
  });

  it('solo mira la clave pedida', () => {
    const raiz = ruta({ robot: false, otro: 1 });
    expect(datoDeRuta(raiz, 'otro')).toBe(1);
    expect(datoDeRuta(raiz, 'robot')).toBe(false);
  });

  it('solo sigue firstChild: no mira los children de otras ramas', () => {
    const otraRama = ruta({ robot: false });
    const primera = ruta({});
    const raiz = { data: {}, firstChild: primera, children: [primera, otraRama] } as unknown as ActivatedRouteSnapshot;
    expect(datoDeRuta(raiz, 'robot')).toBeUndefined();
  });
});
