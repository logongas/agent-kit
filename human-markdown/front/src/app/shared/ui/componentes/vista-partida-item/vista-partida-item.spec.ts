import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { VistaPartida } from '../../layout/vista-partida/vista-partida';
import { VistaPartidaItem } from './vista-partida-item';

@Component({
  imports: [VistaPartida, VistaPartidaItem],
  template: `
    <mlt-vista-partida [seleccion]="seleccion()">
      <mlt-vista-partida-item clave="a" titulo="Alfa" [enlace]="['/x', 'a']" ask="Item A">
        <span progreso class="prog">3/4</span>
      </mlt-vista-partida-item>
      <mlt-vista-partida-item clave="b" titulo="Beta" [enlace]="['/x', 'b']" />
      <p class="panel">Panel</p>
    </mlt-vista-partida>
  `,
})
class HostPrueba {
  readonly seleccion = signal<string | null>('a');
}

describe('VistaPartidaItem', () => {
  async function crear() {
    await TestBed.configureTestingModule({ imports: [HostPrueba], providers: [provideRouter([])] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    const items = () => Array.from(raiz.querySelectorAll<HTMLElement>('a.c-vista-partida-item'));
    return { fixture, raiz, items };
  }

  it('se crea', async () => {
    const { fixture, items } = await crear();
    expect(fixture.componentInstance).toBeTruthy();
    expect(items().length).toBe(2);
  });

  it('el activo es el de clave igual a la selección', async () => {
    const { items } = await crear();
    const [a, b] = items();
    expect(a.classList).toContain('c-vista-partida-item--activo');
    expect(a.getAttribute('aria-current')).toBe('page');
    expect(b.classList).not.toContain('c-vista-partida-item--activo');
    expect(b.hasAttribute('aria-current')).toBe(false);
  });

  it('cambiar la selección cambia el activo', async () => {
    const { fixture, items } = await crear();
    fixture.componentInstance.seleccion.set('b');
    await fixture.whenStable();
    const [a, b] = items();
    expect(a.classList).not.toContain('c-vista-partida-item--activo');
    expect(b.classList).toContain('c-vista-partida-item--activo');
    fixture.componentInstance.seleccion.set(null);
    await fixture.whenStable();
    expect(items().some((i) => i.classList.contains('c-vista-partida-item--activo'))).toBe(false);
  });

  it('pinta título, clave, enlace y ask', async () => {
    const { items } = await crear();
    const [a, b] = items();
    expect(a.querySelector('.c-vista-partida-item__titulo')?.textContent).toBe('Alfa');
    expect(a.getAttribute('data-key')).toBe('a');
    expect(a.getAttribute('href')).toBe('/x/a');
    expect(a.getAttribute('data-ask')).toBe('Item A');
    expect(b.hasAttribute('data-ask')).toBe(false);
  });

  it('proyecta el progreso dentro del item, y el resto en el panel', async () => {
    const { raiz, items } = await crear();
    const [a] = items();
    expect(a.querySelector('.prog')?.textContent).toBe('3/4');
    const lista = raiz.querySelector('.l-vista-partida__area-lista');
    const panel = raiz.querySelector('.l-vista-partida__area-panel');
    expect(lista?.querySelectorAll('a.c-vista-partida-item').length).toBe(2);
    expect(panel?.querySelector('.panel')?.textContent).toBe('Panel');
    expect(lista?.querySelector('.panel')).toBeNull();
  });

  it('el título va antes que el progreso, los dos hijos directos del enlace', async () => {
    const { items } = await crear();
    const [a] = items();
    expect(Array.from(a.children).map((e) => e.className)).toEqual(['c-vista-partida-item__titulo', 'prog']);
  });
});
