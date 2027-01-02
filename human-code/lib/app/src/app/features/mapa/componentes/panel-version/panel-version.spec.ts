import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { PanelVersion } from './panel-version';

describe('PanelVersion', () => {
  let panel: ComponentFixture<PanelVersion>;

  const radios = (): [string | undefined, HTMLInputElement][] =>
    [...(panel.nativeElement as HTMLElement).querySelectorAll('input')].map((radio) => [
      radio.labels?.[0]?.textContent?.trim(),
      radio,
    ]);

  it('enseña la versión que se mira y avisa de la que se elige', async () => {
    panel = TestBed.createComponent(PanelVersion);
    panel.componentRef.setInput('version', 'ahora');
    await panel.whenStable();
    expect(radios().map(([nombre, { checked }]) => [nombre, checked])).toEqual([
      ['Antes', false],
      ['Después', true],
    ]);

    const avisos: string[] = [];
    panel.componentInstance.version.subscribe((version) => avisos.push(version));
    for (const [, radio] of radios()) {
      radio.click();
      await panel.whenStable();
    }
    expect(avisos).toEqual(['antes', 'ahora']);
  });
});
