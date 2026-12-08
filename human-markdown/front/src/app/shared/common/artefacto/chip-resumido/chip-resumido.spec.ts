import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ChipResumido } from './chip-resumido';

@Component({
  imports: [ChipResumido],
  template: `<mlt-chip-resumido texto="Hay saldo" recortar />`,
})
class Anfitrion {}

describe('ChipResumido', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChipResumido, Anfitrion],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(ChipResumido);
    for (const [clave, valor] of Object.entries({
      texto: 'Hay saldo',
      enlace: ['/reglas', 'VAL-01'],
      ...entradas,
    })) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const chip = (el: HTMLElement) => el.querySelector('.c-chip')!;
  const texto = (el: HTMLElement) => el.querySelector('.c-chip-resumido__texto')!.textContent;
  /** El contenido del chip sin el nombre del icono, que `mat-icon` pone como texto. */
  const contenido = (el: HTMLElement) => chip(el).textContent!.replace('arrow_forward', '').trim();

  it('es un enlace al destino con la flecha', async () => {
    const el = await crear();
    expect(chip(el).tagName).toBe('A');
    expect(chip(el).getAttribute('href')).toBe('/reglas/VAL-01');
    expect(chip(el).querySelector('mat-icon')!.textContent).toContain('arrow_forward');
    expect(contenido(el)).toBe('Hay saldo');
  });

  it('el enlace lleva sus parámetros', async () => {
    const el = await crear({
      enlace: ['/diagramas-entidades', 'Cuentas'],
      parametros: { entidad: 'Cuenta' },
    });
    expect(chip(el).getAttribute('href')).toBe('/diagramas-entidades/Cuentas?entidad=Cuenta');
  });

  it('con un enlace null no es un enlace', async () => {
    const el = await crear({ enlace: null });
    expect(el.querySelector('a')).toBeNull();
    expect(contenido(el)).toBe('Hay saldo');
  });

  it('con código, sale delante del texto separado por « · »', async () => {
    const el = await crear({ codigo: 'VAL-01' });
    expect(el.querySelector('.c-chip-resumido__codigo')!.textContent).toBe('VAL-01');
    expect(texto(el)).toBe('Hay saldo');
    expect(contenido(el)).toBe('VAL-01 · Hay saldo');
  });

  it('sin código no hay separador', async () => {
    const el = await crear();
    expect(el.querySelector('.c-chip-resumido__codigo')).toBeNull();
    expect(chip(el).textContent).not.toContain('·');
  });

  it('sin recortar no lleva el estado del recorte ni title', async () => {
    const el = await crear();
    expect(el.classList.contains('c-chip-resumido--recortado')).toBe(false);
    expect(chip(el).hasAttribute('title')).toBe(false);
  });

  it('con recortar lleva el estado del recorte y el title es el texto entero', async () => {
    const largo = 'El importe no puede superar el saldo disponible de la cuenta de origen';
    const el = await crear({ codigo: 'VAL-01', texto: largo, recortar: true });
    expect(el.classList.contains('c-chip-resumido--recortado')).toBe(true);
    expect(texto(el)).toBe(largo);
    expect(chip(el).getAttribute('title')).toBe(largo);
  });

  it('recortar vale como atributo sin valor', async () => {
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    const el = (fixture.nativeElement as HTMLElement).querySelector('mlt-chip-resumido')!;
    expect(el.classList.contains('c-chip-resumido--recortado')).toBe(true);
  });

  it('un titulo dado manda sobre el texto', async () => {
    const el = await crear({ recortar: true, titulo: 'Ir a la regla' });
    expect(chip(el).getAttribute('title')).toBe('Ir a la regla');
  });

  it('pone el data-ask', async () => {
    const el = await crear({ ask: 'validación VAL-01' });
    expect(chip(el).getAttribute('data-ask')).toBe('validación VAL-01');
  });

  it('el tono por defecto es neutro', async () => {
    const el = await crear();
    expect(chip(el).classList.contains('c-chip--neutro')).toBe(true);
  });

  it('pone el tono que se le da', async () => {
    const el = await crear({ tono: 'peligro' });
    expect(chip(el).classList.contains('c-chip--peligro')).toBe(true);
  });
});
