import { TestBed } from '@angular/core/testing';

import { PanelJava } from './panel-java';

describe('PanelJava', () => {
  it('«Implementaciones» enseña lo suyo, se puede cambiar y avisa', async () => {
    const panel = TestBed.createComponent(PanelJava);
    panel.componentRef.setInput('implementaciones', false);
    await panel.whenStable();
    const check = (panel.nativeElement as HTMLElement).querySelector('input') as HTMLInputElement;
    expect(check.labels?.[0]?.textContent?.trim()).toBe('Implementaciones');
    expect([check.checked, check.disabled]).toEqual([false, false]);

    const avisos: boolean[] = [];
    panel.componentInstance.implementaciones.subscribe((si) => avisos.push(si));
    check.click();
    check.click();
    expect(avisos).toEqual([true, false]);
  });
});
