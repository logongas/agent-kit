import { TestBed } from '@angular/core/testing';

import { Conmutador } from './conmutador';

describe('Conmutador', () => {
  it('tiene nombre, marca la puesta y avisa de la que se pulsa', async () => {
    const fixture = TestBed.createComponent<Conmutador>(Conmutador);
    fixture.componentRef.setInput('nombre', 'Qué se ve');
    fixture.componentRef.setInput('opciones', [
      { valor: 'uno', nombre: 'Uno' },
      { valor: 'dos', nombre: 'Dos' },
    ]);
    fixture.componentRef.setInput('elegida', 'uno');
    await fixture.whenStable();
    const elemento = fixture.nativeElement as HTMLElement;
    const botones = [...elemento.querySelectorAll('button')];
    const puestas = (): (string | null)[] => botones.map((b) => b.getAttribute('aria-pressed'));
    expect(elemento.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Qué se ve');
    expect(botones.map((b) => b.textContent?.trim())).toEqual(['Uno', 'Dos']);
    expect(puestas()).toEqual(['true', 'false']);
    botones[1].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.elegida()).toBe('dos');
    expect(puestas()).toEqual(['false', 'true']);
  });
});
