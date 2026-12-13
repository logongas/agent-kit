import { TestBed } from '@angular/core/testing';

import { Leyenda } from './leyenda';

describe('Leyenda', () => {
  async function crear() {
    const fixture = TestBed.createComponent(Leyenda);
    await fixture.whenStable();
    return { fixture, boton: (fixture.nativeElement as HTMLElement).querySelector('button')! };
  }

  const panel = () => document.querySelector('.c-popover');

  it('empieza cerrada', async () => {
    const { boton } = await crear();
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(panel()).toBeNull();
  });

  it('el botón abre y cierra la explicación de las siglas', async () => {
    const { fixture, boton } = await crear();
    boton.click();
    await fixture.whenStable();
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    expect(panel()!.textContent).toContain('caso de uso');
    boton.click();
    await fixture.whenStable();
    expect(panel()).toBeNull();
  });
});
