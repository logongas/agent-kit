import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ChipTipo, tonoDeTipo } from './chip-tipo';

@Component({
  imports: [ChipTipo],
  template: `<mlt-chip-tipo tipo="P"><b>P-03</b></mlt-chip-tipo>`,
})
class HostProyectado {}

describe('tonoDeTipo', () => {
  it('RN es acento y VAL es peligro', () => {
    expect(tonoDeTipo('RN')).toBe('acento');
    expect(tonoDeTipo('VAL')).toBe('peligro');
  });

  it.each(['R', 'RES', 'CC', 'RUI', 'CU', 'ESC', 'P', 'S', 'Q', 'raro', ''])('%s es neutro', (tipo) => {
    expect(tonoDeTipo(tipo)).toBe('neutro');
  });
});

describe('ChipTipo', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ChipTipo, HostProyectado], providers: [provideRouter([])] }).compileComponents();
  });

  async function crear(tipo: string) {
    const fixture = TestBed.createComponent(ChipTipo);
    fixture.componentRef.setInput('tipo', tipo);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea', async () => {
    const fixture = await crear('P');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('por defecto enseña el propio tipo', async () => {
    const fixture = await crear('VAL');
    expect(raiz(fixture).textContent!.trim()).toBe('VAL');
  });

  it('no es interactivo: ni button ni a', async () => {
    const fixture = await crear('CU');
    expect(raiz(fixture).querySelector('button')).toBeNull();
    expect(raiz(fixture).querySelector('a')).toBeNull();
    expect(raiz(fixture).querySelector('.c-chip')).not.toBeNull();
  });

  it('lleva la clase c-chip-tipo--<tipo>', async () => {
    const fixture = await crear('RUI');
    const chip = raiz(fixture).querySelector('mlt-chip')!;
    expect(chip.classList.contains('c-chip-tipo')).toBe(true);
    expect(chip.classList.contains('c-chip-tipo--RUI')).toBe(true);
  });

  it('pone como title el nombre del tipo y, si no lo conoce, el propio tipo', async () => {
    expect(raiz(await crear('RN')).querySelector('.c-chip')!.getAttribute('title')).toBe('Regla de negocio');
    expect(raiz(await crear('P')).querySelector('.c-chip')!.getAttribute('title')).toBe('Pantalla');
    expect(raiz(await crear('XYZ')).querySelector('.c-chip')!.getAttribute('title')).toBe('XYZ');
  });

  it('es mono y toma el tono del tipo', async () => {
    const rn = raiz(await crear('RN')).querySelector('.c-chip')!;
    expect(rn.classList.contains('c-chip--mono')).toBe(true);
    expect(rn.classList.contains('c-chip--acento')).toBe(true);

    expect(raiz(await crear('VAL')).querySelector('.c-chip')!.classList.contains('c-chip--peligro')).toBe(true);
    expect(raiz(await crear('R')).querySelector('.c-chip')!.classList.contains('c-chip--neutro')).toBe(true);
  });

  it('el contenido proyectado sustituye al tipo', async () => {
    const fixture = TestBed.createComponent(HostProyectado);
    await fixture.whenStable();
    const el = raiz(fixture);
    expect(el.querySelector('.c-chip b')!.textContent).toBe('P-03');
    expect(el.querySelector('.c-chip')!.textContent!.trim()).toBe('P-03');
    expect(el.querySelector('.c-chip')!.textContent).not.toContain('P-03P');
  });
});
