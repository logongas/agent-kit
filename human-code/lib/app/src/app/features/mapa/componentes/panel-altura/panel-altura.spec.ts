import { TestBed } from '@angular/core/testing';

import { PanelAltura } from './panel-altura';

describe('PanelAltura', () => {
  it('solo se pueden usar las líneas cambiadas, y las demás dicen «más adelante»', async () => {
    const panel = TestBed.createComponent(PanelAltura);
    await panel.whenStable();
    const elemento = panel.nativeElement as HTMLElement;
    const radios = [...elemento.querySelectorAll('input')];
    const nota = (radio: HTMLInputElement): string | undefined => {
      const id = radio.getAttribute('aria-describedby');
      return id ? (elemento.querySelector(`[id="${id}"]`)?.textContent ?? undefined) : undefined;
    };
    for (const radio of radios) radio.click();
    await panel.whenStable();
    expect(
      radios.map((r) => [r.labels?.[0]?.textContent?.trim(), r.checked, r.disabled, nota(r)]),
    ).toEqual([
      ['Líneas cambiadas', true, false, undefined],
      ['Todas las líneas', false, true, 'más adelante'],
      ['CC', false, true, 'más adelante'],
      ['CRAP', false, true, 'más adelante'],
    ]);
  });
});
