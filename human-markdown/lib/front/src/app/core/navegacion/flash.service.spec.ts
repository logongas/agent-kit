import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FlashService } from './flash.service';

describe('FlashService', () => {
  let servicio: FlashService;
  let documento: Document;
  let ventana: Window;
  let scroll: ReturnType<typeof vi.fn>;
  /** Fotogramas simulados pendientes: `avanzar()` ejecuta los que había al llamarlo. */
  let fotogramas: Map<number, FrameRequestCallback>;
  let siguienteFotograma: number;
  let creados: HTMLElement[];

  function avanzar(): void {
    const pendientes = [...fotogramas.entries()];
    fotogramas.clear();
    for (const [, cb] of pendientes) cb(0);
  }

  function crearElemento(id: string): HTMLElement {
    const el = documento.createElement('div');
    el.id = id;
    documento.body.appendChild(el);
    creados.push(el);
    return el;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    servicio = TestBed.inject(FlashService);
    documento = TestBed.inject(DOCUMENT);
    ventana = documento.defaultView!;
    creados = [];
    fotogramas = new Map();
    siguienteFotograma = 1;
    vi.spyOn(ventana, 'requestAnimationFrame').mockImplementation((cb) => {
      const n = siguienteFotograma++;
      fotogramas.set(n, cb);
      return n;
    });
    vi.spyOn(ventana, 'cancelAnimationFrame').mockImplementation((n) => {
      fotogramas.delete(n);
    });
    scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll as unknown as typeof Element.prototype.scrollIntoView;
  });

  afterEach(() => {
    creados.forEach((el) => el.remove());
    vi.restoreAllMocks();
    vi.useRealTimers();
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('encuentra el elemento, hace scroll al centro y le pone g--flash', () => {
    const el = crearElemento('R-01');
    servicio.destacar('R-01');
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(scroll.mock.contexts[0]).toBe(el);
    expect(el.classList.contains('g--flash')).toBe(true);
  });

  it('quita g--flash cuando termina su propia animación', () => {
    const el = crearElemento('R-01');
    servicio.destacar('R-01');
    el.dispatchEvent(new Event('animationend'));
    expect(el.classList.contains('g--flash')).toBe(false);
  });

  it('ignora un animationend que viene de un descendiente (burbujea)', () => {
    const el = crearElemento('R-01');
    const hijo = documento.createElement('span');
    el.appendChild(hijo);
    servicio.destacar('R-01');

    hijo.dispatchEvent(new Event('animationend', { bubbles: true }));
    expect(el.classList.contains('g--flash')).toBe(true);

    el.dispatchEvent(new Event('animationend', { bubbles: true }));
    expect(el.classList.contains('g--flash')).toBe(false);
  });

  it('como red de seguridad quita la clase aunque no llegue animationend', () => {
    const el = crearElemento('R-01');
    servicio.destacar('R-01');
    expect(el.classList.contains('g--flash')).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(el.classList.contains('g--flash')).toBe(false);
  });

  it('si el elemento aparece en un fotograma posterior lo encuentra', () => {
    servicio.destacar('R-02');
    expect(scroll).not.toHaveBeenCalled();
    expect(fotogramas.size).toBe(1);

    avanzar();
    expect(scroll).not.toHaveBeenCalled();

    const el = crearElemento('R-02');
    avanzar();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(el.classList.contains('g--flash')).toBe(true);
    expect(fotogramas.size).toBe(0);
  });

  it('si el elemento nunca aparece no falla y deja de esperar', () => {
    expect(() => {
      servicio.destacar('NO-EXISTE');
      for (let i = 0; i < 100; i++) avanzar();
    }).not.toThrow();
    expect(scroll).not.toHaveBeenCalled();
    expect(fotogramas.size).toBe(0);
  });

  it.each([null, undefined, ''])('destacar(%j) no hace nada', (id) => {
    crearElemento('R-01');
    servicio.destacar(id);
    expect(scroll).not.toHaveBeenCalled();
    expect(ventana.requestAnimationFrame).not.toHaveBeenCalled();
    expect(documento.querySelector('.g--flash')).toBeNull();
  });

  it('una nueva llamada cancela la espera de la anterior', () => {
    servicio.destacar('TARDE');
    servicio.destacar(null);
    expect(fotogramas.size).toBe(0);

    const el = crearElemento('TARDE');
    avanzar();
    expect(scroll).not.toHaveBeenCalled();
    expect(el.classList.contains('g--flash')).toBe(false);
  });

  it('solo hay un destacado a la vez: al destacar otro se quita la clase del anterior', () => {
    const a = crearElemento('A');
    const b = crearElemento('B');
    servicio.destacar('A');
    expect(a.classList.contains('g--flash')).toBe(true);
    servicio.destacar('B');
    expect(a.classList.contains('g--flash')).toBe(false);
    expect(b.classList.contains('g--flash')).toBe(true);
  });

  it('destacar de nuevo el mismo elemento reinicia la animación y sigue teniendo la clase', () => {
    const el = crearElemento('R-01');
    servicio.destacar('R-01');
    servicio.destacar('R-01');
    expect(el.classList.contains('g--flash')).toBe(true);
    expect(scroll).toHaveBeenCalledTimes(2);
    el.dispatchEvent(new Event('animationend'));
    expect(el.classList.contains('g--flash')).toBe(false);
  });
});
