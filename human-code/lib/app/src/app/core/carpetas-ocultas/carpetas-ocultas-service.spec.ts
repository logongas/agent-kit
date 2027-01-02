import { TestBed } from '@angular/core/testing';

import { CarpetasOcultasService, CLAVE } from './carpetas-ocultas-service';

describe('CarpetasOcultasService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  /** El servicio de una página recién abierta. */
  function abrir(): CarpetasOcultasService {
    TestBed.resetTestingModule();
    return TestBed.inject(CarpetasOcultasService);
  }
  const guardadas = (): unknown => JSON.parse(localStorage.getItem(CLAVE) ?? 'null');

  it('la primera vez no hay ninguna, y leerlas no guarda nada', () => {
    expect(abrir().ids()).toEqual([]);
    expect(guardadas()).toBeNull();
  });

  it('recuerda en la siguiente página las que se marcan, y olvida las que se desmarcan', () => {
    const pagina = abrir();
    pagina.cambiar('front/util', true);
    pagina.cambiar('back/util', true);
    pagina.cambiar('back/util', true);
    expect(pagina.ids()).toEqual(['front/util', 'back/util']);
    expect(abrir().ids()).toEqual(['front/util', 'back/util']);
    abrir().cambiar('front/util', false);
    expect(abrir().ids()).toEqual(['back/util']);
  });

  it('al desmarcar una, las de dentro que estaban marcadas siguen', () => {
    const pagina = abrir();
    pagina.cambiar('back/shared/util', true);
    pagina.cambiar('back', true);
    expect(pagina.ids()).toEqual(['back/shared/util', 'back']);
    pagina.cambiar('back', false);
    expect(pagina.ids()).toEqual(['back/shared/util']);
    expect(abrir().ids()).toEqual(['back/shared/util']);
  });

  it('con dos páginas abiertas a la vez, una no borra lo que guarda la otra', () => {
    const una = abrir();
    const otra = abrir();
    una.cambiar('a', true);
    otra.cambiar('b', true);
    expect(otra.ids()).toEqual(['b']);
    expect(guardadas()).toEqual(['a', 'b']);
  });

  it.each(['', 'a', '{"a":1}', 'null', '3', '"a"', '["a"'])(
    'si lo guardado es «%s», empieza sin ninguna y se puede volver a guardar',
    (roto) => {
      localStorage.setItem(CLAVE, roto);
      const pagina = abrir();
      expect(pagina.ids()).toEqual([]);
      pagina.cambiar('a', true);
      expect(guardadas()).toEqual(['a']);
    },
  );

  it('de una lista con otras cosas, se queda con los textos', () => {
    localStorage.setItem(CLAVE, '["a", 3, null, {"id": "c"}, "b"]');
    expect(abrir().ids()).toEqual(['a', 'b']);
  });

  describe('si el navegador no deja', () => {
    const falla = (): never => {
      throw new DOMException('No se puede', 'SecurityError');
    };

    it.each([
      ['guardar', () => vi.spyOn(Storage.prototype, 'setItem').mockImplementation(falla)],
      ['leer', () => vi.spyOn(Storage.prototype, 'getItem').mockImplementation(falla)],
      [
        'ni mirar localStorage',
        () => vi.spyOn(window, 'localStorage', 'get').mockImplementation(falla),
      ],
    ])('%s, las marcadas valen mientras está abierta la página, sin errores', (_, impedir) => {
      const consola = vi.spyOn(console, 'error');
      const impedido = impedir();
      const pagina = abrir();
      expect(pagina.ids()).toEqual([]);
      pagina.cambiar('a', true);
      pagina.cambiar('b', true);
      pagina.cambiar('a', false);
      expect(pagina.ids()).toEqual(['b']);
      expect(impedido).toHaveBeenCalled();
      expect(consola).not.toHaveBeenCalled();
    });
  });
});
