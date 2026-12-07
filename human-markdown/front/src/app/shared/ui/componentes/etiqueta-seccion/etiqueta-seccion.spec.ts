import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { EtiquetaSeccion } from './etiqueta-seccion';

@Component({
  imports: [EtiquetaSeccion],
  template: `<mlt-etiqueta-seccion nota="(2)" tono="acento">Reglas <b class="dentro">VAL</b></mlt-etiqueta-seccion>`,
})
class HostEtiqueta {}

describe('EtiquetaSeccion', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [EtiquetaSeccion, HostEtiqueta] }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(EtiquetaSeccion);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea', async () => {
    const fixture = await crear({ como: 'h4' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta un h3 por defecto', async () => {
    const el = raiz(await crear());
    expect(el.querySelector('h3.c-etiqueta-seccion')).not.toBeNull();
    expect(el.querySelector('h4')).toBeNull();
    expect(el.querySelector('p')).toBeNull();
  });

  it('pinta un h4 con como h4', async () => {
    const el = raiz(await crear({ como: 'h4' }));
    expect(el.querySelector('h4.c-etiqueta-seccion')).not.toBeNull();
    expect(el.querySelector('h3')).toBeNull();
  });

  it('pinta un p con como p', async () => {
    const el = raiz(await crear({ como: 'p' }));
    expect(el.querySelector('p.c-etiqueta-seccion')).not.toBeNull();
    expect(el.querySelector('h3')).toBeNull();
  });

  it('pone la clase del tono en las tres etiquetas', async () => {
    for (const como of ['h3', 'h4', 'p']) {
      const el = raiz(await crear({ como, tono: 'peligro' }));
      const e = el.querySelector('.c-etiqueta-seccion')!;
      expect(e.tagName.toLowerCase()).toBe(como);
      expect(e.classList.contains('c-etiqueta-seccion--peligro')).toBe(true);
    }
  });

  it('usa el tono neutro por defecto', async () => {
    const el = raiz(await crear());
    expect(el.querySelector('.c-etiqueta-seccion--neutro')).not.toBeNull();
  });

  it('pinta la nota solo si existe', async () => {
    const sin = raiz(await crear());
    expect(sin.querySelector('.c-etiqueta-seccion__nota')).toBeNull();

    const con = raiz(await crear({ nota: 'ver más' }));
    const nota = con.querySelector('small.c-etiqueta-seccion__nota');
    expect(nota).not.toBeNull();
    expect(nota!.textContent!.trim()).toBe('ver más');
  });

  it('pinta el icono solo si existe', async () => {
    const sin = raiz(await crear());
    expect(sin.querySelector('mat-icon')).toBeNull();

    const con = raiz(await crear({ icono: 'rule' }));
    expect(con.querySelector('mat-icon')!.textContent).toContain('rule');
  });

  it('proyecta el contenido con cada etiqueta', async () => {
    const fixture = TestBed.createComponent(HostEtiqueta);
    await fixture.whenStable();
    const el = raiz(fixture);
    const h3 = el.querySelector('h3.c-etiqueta-seccion')!;
    expect(h3.textContent).toContain('Reglas');
    expect(h3.querySelector('.dentro')!.textContent).toBe('VAL');
    expect(h3.classList.contains('c-etiqueta-seccion--acento')).toBe(true);
    expect(h3.querySelector('.c-etiqueta-seccion__nota')!.textContent!.trim()).toBe('(2)');
  });
});
