import type { ComponentFixture } from '@angular/core/testing';

/** Lo que necesita el mapa y jsdom no tiene. Se llama dentro del `describe`, antes de sus `beforeEach`. */
export function simularNavegador(): void {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal('CSS', { escape: (texto: string) => texto });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 1600, 900),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: (texto: string) => ({ width: texto.length * 7 }),
    } as unknown as RenderingContext);

    SVGElement.prototype.setPointerCapture = () => {};
    document.elementsFromPoint = () => [];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}

/** Aprieta y suelta encima de lo que cumple el selector. Dónde cae cada cosa no lo sabe jsdom: se le dice. */
export async function pulsarEnElMapa(
  pieza: ComponentFixture<unknown>,
  selector: string,
): Promise<void> {
  const elemento = pieza.nativeElement as HTMLElement;
  document.elementFromPoint = () => elemento.querySelector(selector);
  for (const tipo of ['pointerdown', 'pointerup']) {
    elemento
      .querySelector('.c-visor svg')
      ?.dispatchEvent(new PointerEvent(tipo, { button: 0, isPrimary: true }));
  }
  await pieza.whenStable();
}
