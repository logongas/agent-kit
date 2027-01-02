import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { Check } from './check';

@Component({
  imports: [Check],
  template: `<hc-check etiqueta="Nuevo" [(marcado)]="marcado"><i muestra></i></hc-check>`,
})
class ConMuestra {
  readonly marcado = signal(true);
}

describe('Check', () => {
  let pieza: ComponentFixture<unknown>;

  async function pintar(entradas: Record<string, unknown>): Promise<Check> {
    const check = TestBed.createComponent(Check);
    pieza = check;
    for (const [nombre, valor] of Object.entries(entradas)) {
      check.componentRef.setInput(nombre, valor);
    }
    await check.whenStable();
    return check.componentInstance;
  }

  const buscar = (selector: string): HTMLElement | null =>
    (pieza.nativeElement as HTMLElement).querySelector(selector);
  const control = (): HTMLInputElement => buscar('input') as HTMLInputElement;
  const detalle = (): string | undefined =>
    (pieza.nativeElement as HTMLElement)
      .querySelector(`[id="${control().getAttribute('aria-describedby')}"]`)
      ?.textContent?.trim();

  it('se llama como su etiqueta y sale como se le diga', async () => {
    await pintar({ etiqueta: 'Nuevo', marcado: true });
    expect(control().labels?.[0]?.textContent?.trim()).toBe('Nuevo');
    expect(control().checked).toBe(true);
    expect(control().disabled).toBe(false);
  });

  it('al pulsar la etiqueta cambia y lo dice', async () => {
    const check = await pintar({ etiqueta: 'Nuevo' });
    const avisos: boolean[] = [];
    check.marcado.subscribe((marcado) => avisos.push(marcado));
    control().labels?.[0]?.click();
    control().labels?.[0]?.click();
    expect(avisos).toEqual([true, false]);
  });

  it('apagado no cambia', async () => {
    const check = await pintar({ etiqueta: 'Implementaciones', marcado: true, apagado: true });
    control().click();
    await pieza.whenStable();
    expect(control().disabled).toBe(true);
    expect(control().checked).toBe(true);
    expect(check.marcado()).toBe(true);
  });

  it('el número y la nota lo describen, sin ser parte de su nombre', async () => {
    await pintar({ etiqueta: 'Nuevo', numero: 0 });
    expect(detalle()).toBe('0');
    await pintar({ etiqueta: 'Nuevo', nota: 'más adelante' });
    expect(detalle()).toBe('más adelante');
    expect(control().labels?.[0]?.textContent?.trim()).toBe('Nuevo');
    await pintar({ etiqueta: 'Nuevo' });
    expect(detalle()).toBeUndefined();
  });

  it('pone la muestra junto al nombre y sigue a quien lo usa', async () => {
    const conMuestra = TestBed.createComponent(ConMuestra);
    pieza = conMuestra;
    await pieza.whenStable();
    expect(buscar('label [muestra]')).not.toBeNull();
    conMuestra.componentInstance.marcado.set(false);
    await pieza.whenStable();
    expect(control().checked).toBe(false);
    control().click();
    expect(conMuestra.componentInstance.marcado()).toBe(true);
  });
});
