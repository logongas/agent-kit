import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Pestanas } from './pestanas';

@Component({
  imports: [Pestanas],
  template: `
    <mlt-pestanas [pestanas]="pestanas" [(activa)]="activa">
      <p class="cuerpo">Cuerpo de {{ activa() }}</p>
    </mlt-pestanas>
  `,
})
class HostPrueba {
  readonly pestanas = [
    { id: 'uno', titulo: 'Uno', contador: 3 },
    { id: 'dos', titulo: 'Dos' },
    { id: 'tres', titulo: 'Tres', contador: 0 },
  ];
  readonly activa = signal('uno');
}

describe('Pestanas', () => {
  async function crearHost() {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    const enlaces = () => Array.from(raiz.querySelectorAll<HTMLElement>('a[mat-tab-link]'));
    return { fixture, raiz, enlaces };
  }

  it('se crea', async () => {
    await TestBed.configureTestingModule({ imports: [Pestanas] }).compileComponents();
    const fixture = TestBed.createComponent(Pestanas);
    fixture.componentRef.setInput('pestanas', [{ id: 'a', titulo: 'A' }]);
    fixture.componentRef.setInput('activa', 'a');
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta una pestaña por elemento con su título', async () => {
    const { enlaces } = await crearHost();
    expect(enlaces().map((e) => e.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Uno 3', 'Dos', 'Tres 0']);
  });

  it('el contador aparece solo si está definido (incluido 0)', async () => {
    const { raiz } = await crearHost();
    const contadores = Array.from(raiz.querySelectorAll('.c-pestanas__contador')).map((c) => c.textContent);
    expect(contadores).toEqual(['3', '0']);
  });

  it('marca como activa la pestaña de activa()', async () => {
    const { enlaces } = await crearHost();
    const activos = enlaces().map((e) => e.classList.contains('mdc-tab--active'));
    expect(activos).toEqual([true, false, false]);
  });

  it('un clic cambia activa y la pestaña marcada', async () => {
    const { fixture, enlaces } = await crearHost();
    enlaces()[1].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activa()).toBe('dos');
    const activos = enlaces().map((e) => e.classList.contains('mdc-tab--active'));
    expect(activos).toEqual([false, true, false]);
  });

  it('proyecta el contenido dentro del panel', async () => {
    const { fixture, raiz } = await crearHost();
    expect(raiz.querySelector('mat-tab-nav-panel .cuerpo')?.textContent).toBe('Cuerpo de uno');
    fixture.componentInstance.activa.set('tres');
    await fixture.whenStable();
    expect(raiz.querySelector('.cuerpo')?.textContent).toBe('Cuerpo de tres');
  });
});
