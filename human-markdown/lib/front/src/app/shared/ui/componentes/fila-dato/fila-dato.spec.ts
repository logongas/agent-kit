import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FilaDato } from './fila-dato';

@Component({
  imports: [FilaDato],
  template: `
    <mlt-fila-dato etiqueta="Quién" anchoEtiqueta="ancho" [mono]="true">
      <b class="valor">Cliente</b>
      <span extra class="extra">chip</span>
    </mlt-fila-dato>
  `,
})
class HostFila {}

describe('FilaDato', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [FilaDato, HostFila] }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown>) {
    const fixture = TestBed.createComponent(FilaDato);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea', async () => {
    const fixture = await crear({ etiqueta: 'Quién' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta la etiqueta', async () => {
    const el = raiz(await crear({ etiqueta: 'Cuándo' }));
    expect(el.querySelector('.c-fila-dato__etiqueta')!.textContent!.trim()).toBe('Cuándo');
  });

  it('usa el ancho normal por defecto y sin mono', async () => {
    const fila = raiz(await crear({ etiqueta: 'x' })).querySelector('.c-fila-dato')!;
    expect(fila.classList.contains('c-fila-dato--normal')).toBe(true);
    expect(fila.classList.contains('c-fila-dato--mono')).toBe(false);
  });

  it('pone las clases de ancho y mono', async () => {
    for (const ancho of ['estrecho', 'normal', 'ancho']) {
      const fila = raiz(await crear({ etiqueta: 'x', anchoEtiqueta: ancho, mono: true })).querySelector('.c-fila-dato')!;
      expect(fila.classList.contains(`c-fila-dato--${ancho}`)).toBe(true);
      expect(fila.classList.contains('c-fila-dato--mono')).toBe(true);
    }
  });

  it('proyecta el valor dentro de __valor y [extra] al final, fuera de __valor', async () => {
    const fixture = TestBed.createComponent(HostFila);
    await fixture.whenStable();
    const el = raiz(fixture);
    const valor = el.querySelector('.c-fila-dato__valor')!;
    expect(valor.querySelector('.valor')!.textContent).toBe('Cliente');
    expect(valor.querySelector('.extra')).toBeNull();

    const extra = el.querySelector('.c-fila-dato .extra')!;
    expect(extra).not.toBeNull();
    const fila = el.querySelector('.c-fila-dato')!;
    expect(fila.lastElementChild).toBe(extra);
  });

  it('aplica las clases desde el host de proyección', async () => {
    const fixture = TestBed.createComponent(HostFila);
    await fixture.whenStable();
    const fila = raiz(fixture).querySelector('.c-fila-dato')!;
    expect(fila.classList.contains('c-fila-dato--ancho')).toBe(true);
    expect(fila.classList.contains('c-fila-dato--mono')).toBe(true);
    expect(fila.querySelector('.c-fila-dato__etiqueta')!.textContent).toBe('Quién');
  });
});
