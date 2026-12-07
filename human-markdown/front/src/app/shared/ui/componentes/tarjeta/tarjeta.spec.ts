import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Tarjeta } from './tarjeta';

@Component({
  imports: [Tarjeta],
  template: `
    <mlt-tarjeta titulo="T" [pulsable]="true" (click)="clics = clics + 1">
      <b inicio class="ini">I</b>
      <b acciones class="acc">A</b>
      <span class="cont">Contenido</span>
    </mlt-tarjeta>
  `,
})
class HostPrueba {
  clics = 0;
}

describe('Tarjeta', () => {
  async function crear(entradas: Record<string, unknown> = {}) {
    await TestBed.configureTestingModule({ imports: [Tarjeta] }).compileComponents();
    const fixture = TestBed.createComponent(Tarjeta);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    return { fixture, raiz, tarjeta: raiz.querySelector('mat-card') as HTMLElement };
  }

  it('se crea', async () => {
    const { fixture } = await crear({ titulo: 'Título' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta título e icono en la cabecera', async () => {
    const { raiz } = await crear({ titulo: 'Título', icono: 'star' });
    expect(raiz.querySelector('.c-tarjeta__titulo')?.textContent).toContain('Título');
    expect(raiz.querySelector('.c-tarjeta__icono')?.textContent).toContain('star');
  });

  it('sin título, icono ni plegable no hay cabecera', async () => {
    const { raiz } = await crear();
    expect(raiz.querySelector('.c-tarjeta__cabecera')).toBeNull();
  });

  it('sin plegable no hay botón de plegar', async () => {
    const { raiz } = await crear({ titulo: 'T' });
    expect(raiz.querySelector('.c-tarjeta__plegar')).toBeNull();
  });

  it('plegable: plegar oculta el contenido y desplegar lo muestra, con aria-expanded', async () => {
    const { fixture, raiz } = await crear({ titulo: 'T', plegable: true });
    const boton = () => raiz.querySelector<HTMLButtonElement>('.c-tarjeta__plegar')!;
    expect(boton().getAttribute('aria-expanded')).toBe('true');
    expect(raiz.querySelector('.c-tarjeta__contenido')).toBeTruthy();

    boton().click();
    await fixture.whenStable();
    expect(fixture.componentInstance.plegada()).toBe(true);
    expect(boton().getAttribute('aria-expanded')).toBe('false');
    expect(raiz.querySelector('.c-tarjeta__contenido')).toBeNull();

    boton().click();
    await fixture.whenStable();
    expect(fixture.componentInstance.plegada()).toBe(false);
    expect(boton().getAttribute('aria-expanded')).toBe('true');
    expect(raiz.querySelector('.c-tarjeta__contenido')).toBeTruthy();
  });

  it('plegada inicial con plegable oculta el contenido; sin plegable no tiene efecto', async () => {
    const a = await crear({ titulo: 'T', plegable: true, plegada: true });
    expect(a.raiz.querySelector('.c-tarjeta__contenido')).toBeNull();
    TestBed.resetTestingModule();
    const b = await crear({ titulo: 'T', plegada: true });
    expect(b.raiz.querySelector('.c-tarjeta__contenido')).toBeTruthy();
  });

  it('pulsar el botón de plegar no propaga el clic a la tarjeta', async () => {
    await TestBed.configureTestingModule({ imports: [Tarjeta] }).compileComponents();
    const fixture = TestBed.createComponent(Tarjeta);
    fixture.componentRef.setInput('titulo', 'T');
    fixture.componentRef.setInput('plegable', true);
    await fixture.whenStable();
    const alClic = vi.fn();
    (fixture.nativeElement as HTMLElement).addEventListener('click', alClic);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.c-tarjeta__plegar')!.click();
    expect(alClic).not.toHaveBeenCalled();
  });

  it('refleja tono, borde y discontinua en clases', async () => {
    const { tarjeta } = await crear({ tono: 'peligro', borde: 'izquierdo', discontinua: true });
    expect(tarjeta.classList).toContain('c-tarjeta--peligro');
    expect(tarjeta.classList).toContain('c-tarjeta--borde-izquierdo');
    expect(tarjeta.classList).toContain('c-tarjeta--discontinua');
    expect(tarjeta.classList).not.toContain('c-tarjeta--pulsable');
    expect(tarjeta.classList).not.toContain('c-tarjeta--borde-superior');
  });

  it('borde superior y tono por defecto', async () => {
    const { tarjeta } = await crear({ borde: 'superior' });
    expect(tarjeta.classList).toContain('c-tarjeta--borde-superior');
    expect(tarjeta.classList).toContain('c-tarjeta--neutro');
  });

  it('pulsable añade role, tabindex y clase; sin pulsable no', async () => {
    const a = await crear({ pulsable: true });
    expect(a.raiz.getAttribute('role')).toBe('button');
    expect(a.raiz.getAttribute('tabindex')).toBe('0');
    expect(a.tarjeta.classList).toContain('c-tarjeta--pulsable');
    TestBed.resetTestingModule();
    const b = await crear();
    expect(b.raiz.hasAttribute('role')).toBe(false);
    expect(b.raiz.hasAttribute('tabindex')).toBe(false);
  });

  it('ask se vuelca en data-ask del host', async () => {
    const { raiz } = await crear({ ask: 'Mi tarjeta' });
    expect(raiz.getAttribute('data-ask')).toBe('Mi tarjeta');
  });

  it('pulsable: Enter en el host dispara el click', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const tarjeta = (fixture.nativeElement as HTMLElement).querySelector('mlt-tarjeta') as HTMLElement;
    tarjeta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(fixture.componentInstance.clics).toBe(1);
    tarjeta.click();
    expect(fixture.componentInstance.clics).toBe(2);
  });

  it('sin pulsable, Enter no dispara el click', async () => {
    await TestBed.configureTestingModule({ imports: [Tarjeta] }).compileComponents();
    const fixture = TestBed.createComponent(Tarjeta);
    await fixture.whenStable();
    const alClic = vi.fn();
    (fixture.nativeElement as HTMLElement).addEventListener('click', alClic);
    (fixture.nativeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(alClic).not.toHaveBeenCalled();
  });

  it('proyecta las ranuras inicio y acciones y el contenido', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    const cabecera = raiz.querySelector('.c-tarjeta__cabecera')!;
    expect(cabecera.querySelector('.ini')).toBeTruthy();
    expect(cabecera.querySelector('.acc')).toBeTruthy();
    expect(raiz.querySelector('.c-tarjeta__contenido .cont')?.textContent).toBe('Contenido');
    expect(raiz.querySelector('.c-tarjeta__contenido .ini')).toBeNull();
  });
});
