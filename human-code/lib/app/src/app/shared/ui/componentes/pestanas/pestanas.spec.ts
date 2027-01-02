import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { Pestanas } from './pestanas';

@Component({
  imports: [Pestanas],
  template: `<hc-pestanas [pestanas]="pestanas" [(activa)]="activa">
    <p>Lo de {{ activa() }}</p>
  </hc-pestanas>`,
})
class Prueba {
  readonly pestanas = [
    { id: 'uno', titulo: 'Uno', nota: 'el primero' },
    { id: 'dos', titulo: 'Dos' },
  ];
  readonly activa = signal('uno');
}

describe('Pestanas', () => {
  let prueba: ComponentFixture<Prueba>;
  beforeEach(async () => {
    prueba = TestBed.createComponent(Prueba);
    await prueba.whenStable();
  });
  const elemento = (): HTMLElement => prueba.nativeElement as HTMLElement;
  const pestanas = (): HTMLElement[] => [
    ...elemento().querySelectorAll<HTMLElement>('button[role="tab"]'),
  ];

  it('pinta una por elemento, con su nota si la tiene', () => {
    expect(pestanas().map((p) => p.querySelector('.c-pestanas__titulo')?.textContent)).toEqual([
      'Uno',
      'Dos',
    ]);
    expect(pestanas().map((p) => p.querySelector('small')?.textContent)).toEqual([
      'el primero',
      undefined,
    ]);
  });

  it('pulsar otra la activa, y el contenido va en su panel', async () => {
    const elegidas = (): (string | null)[] =>
      pestanas().map((p) => p.getAttribute('aria-selected'));
    expect(elegidas()).toEqual(['true', 'false']);
    pestanas()[1].click();
    await prueba.whenStable();
    expect(elegidas()).toEqual(['false', 'true']);
    expect(elemento().querySelector('[role="tabpanel"]')?.textContent?.trim()).toBe('Lo de dos');
  });
});
