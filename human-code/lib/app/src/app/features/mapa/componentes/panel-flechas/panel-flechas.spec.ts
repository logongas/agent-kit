import { TestBed } from '@angular/core/testing';

import { PanelFlechas } from './panel-flechas';

describe('PanelFlechas', () => {
  it('cada check enseña lo suyo y avisa solo de lo suyo', async () => {
    const panel = TestBed.createComponent(PanelFlechas);
    panel.componentRef.setInput('loQueUsa', true);
    panel.componentRef.setInput('quienLoUsa', false);
    await panel.whenStable();
    const checks = [...(panel.nativeElement as HTMLElement).querySelectorAll('input')];
    expect(checks.map((c) => [c.labels?.[0]?.textContent?.trim(), c.checked])).toEqual([
      ['Lo que usa', true],
      ['Quién lo usa', false],
    ]);

    const avisos: [string, boolean][] = [];
    panel.componentInstance.loQueUsa.subscribe((si) => avisos.push(['loQueUsa', si]));
    panel.componentInstance.quienLoUsa.subscribe((si) => avisos.push(['quienLoUsa', si]));
    checks[1]?.click();
    checks[0]?.click();
    expect(avisos).toEqual([
      ['quienLoUsa', true],
      ['loQueUsa', false],
    ]);
  });
});
