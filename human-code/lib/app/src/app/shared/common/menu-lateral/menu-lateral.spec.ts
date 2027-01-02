import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { MenuLateral, type OpcionMenu } from './menu-lateral';

const PLANAS: OpcionMenu[] = [
  { id: 'a', nombre: 'Primera' },
  { id: 'b', nombre: 'Segunda' },
];
const CON_HIJAS: OpcionMenu[] = [
  { id: 'a', nombre: 'Primera', hijas: [] },
  {
    id: 'b',
    nombre: 'Segunda',
    hijas: [{ id: 'b1', nombre: 'Hija', hijas: [{ id: 'b11', nombre: 'Nieta' }] }],
  },
];

describe('MenuLateral', () => {
  let menu: ComponentFixture<MenuLateral>;

  async function pintar(opciones: readonly OpcionMenu[], elegida: string): Promise<void> {
    menu = TestBed.createComponent(MenuLateral);
    menu.componentRef.setInput('opciones', opciones);
    menu.componentRef.setInput('elegida', elegida);
    await menu.whenStable();
  }

  const buscar = (selector: string): HTMLElement[] => [
    ...(menu.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector),
  ];
  const textos = (selector: string): (string | undefined)[] =>
    buscar(selector).map((elemento) => elemento.textContent?.trim());

  it('pinta las opciones en su orden', async () => {
    await pintar(PLANAS, 'a');
    expect(textos('button')).toEqual(['Primera', 'Segunda']);
    expect(buscar('[role="group"]')).toEqual([]);
  });

  it('marca solo la elegida, y la cambia con ella', async () => {
    await pintar(PLANAS, 'a');
    expect(textos('[aria-pressed="true"]')).toEqual(['Primera']);
    menu.componentRef.setInput('elegida', 'b');
    await menu.whenStable();
    expect(textos('[aria-pressed="true"]')).toEqual(['Segunda']);
  });

  it('pinta las hijas dentro de la suya, a cualquier profundidad', async () => {
    await pintar(CON_HIJAS, 'b11');
    expect(textos('button')).toEqual(['Primera', 'Segunda', 'Hija', 'Nieta']);
    expect(textos('[role="group"][aria-label="Segunda"] button')).toEqual(['Hija', 'Nieta']);
    expect(textos('[role="group"] [role="group"][aria-label="Hija"] button')).toEqual(['Nieta']);
    expect(textos('[aria-pressed="true"]')).toEqual(['Nieta']);
  });

  it('avisa de la pulsada, también si es una hija, y no la marca por su cuenta', async () => {
    await pintar(CON_HIJAS, 'a');
    const pulsadas: string[] = [];
    menu.componentInstance.pulsada.subscribe((id) => pulsadas.push(id));
    for (const boton of buscar('button')) boton.click();
    await menu.whenStable();
    expect(pulsadas).toEqual(['a', 'b', 'b1', 'b11']);
    expect(textos('[aria-pressed="true"]')).toEqual(['Primera']);
  });
});
