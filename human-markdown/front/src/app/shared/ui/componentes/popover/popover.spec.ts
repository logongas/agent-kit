import { OverlayContainer } from '@angular/cdk/overlay';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Popover } from './popover';

@Component({
  imports: [Popover],
  template: `
    <button #boton type="button" class="ancla">ancla</button>
    <span class="fuera">fuera</span>
    <mlt-popover [ancla]="boton" [(abierto)]="abierto" titulo="Detalle" [posicion]="posicion()">
      <p class="dentro">Contenido</p>
    </mlt-popover>
  `,
})
class HostPrueba {
  readonly abierto = signal(false);
  readonly posicion = signal<'abajo' | 'arriba'>('abajo');
}

describe('Popover', () => {
  async function crear() {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const contenedor = TestBed.inject(OverlayContainer).getContainerElement();
    return { fixture, contenedor, host: fixture.componentInstance };
  }

  async function abrir(fixture: Awaited<ReturnType<typeof crear>>['fixture']) {
    fixture.componentInstance.abierto.set(true);
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  }

  it('se crea', async () => {
    await TestBed.configureTestingModule({ imports: [Popover] }).compileComponents();
    const fixture = TestBed.createComponent(Popover);
    fixture.componentRef.setInput('ancla', document.createElement('button'));
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('se crea con ancla null y no pinta nada', async () => {
    await TestBed.configureTestingModule({ imports: [Popover] }).compileComponents();
    const fixture = TestBed.createComponent(Popover);
    fixture.componentRef.setInput('ancla', null);
    fixture.componentRef.setInput('abierto', true);
    await fixture.whenStable();
    expect(TestBed.inject(OverlayContainer).getContainerElement().querySelector('.c-popover')).toBeNull();
  });

  it('cerrado no pinta el contenido', async () => {
    const { contenedor } = await crear();
    expect(contenedor.querySelector('.c-popover')).toBeNull();
    expect(contenedor.querySelector('.dentro')).toBeNull();
  });

  it('abierto pinta el contenido en el overlay, con role=dialog y aria-label', async () => {
    const { fixture, contenedor } = await crear();
    await abrir(fixture);
    const panel = contenedor.querySelector('.c-popover')!;
    expect(panel).toBeTruthy();
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-label')).toBe('Detalle');
    expect(panel.querySelector('.dentro')?.textContent).toBe('Contenido');
  });

  it('al poner abierto a false desaparece del overlay', async () => {
    const { fixture, contenedor, host } = await crear();
    await abrir(fixture);
    host.abierto.set(false);
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    expect(contenedor.querySelector('.c-popover')).toBeNull();
  });

  it('funciona también con posicion arriba', async () => {
    const { fixture, contenedor, host } = await crear();
    host.posicion.set('arriba');
    await abrir(fixture);
    expect(contenedor.querySelector('.c-popover')).toBeTruthy();
  });

  it('Escape lo cierra', async () => {
    const { fixture, contenedor, host } = await crear();
    await abrir(fixture);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    expect(host.abierto()).toBe(false);
    expect(contenedor.querySelector('.c-popover')).toBeNull();
  });

  it('un clic fuera del panel y del ancla lo cierra', async () => {
    const { fixture, host } = await crear();
    await abrir(fixture);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.fuera')!.click();
    await fixture.whenStable();
    expect(host.abierto()).toBe(false);
  });

  it('un clic en el ancla no lo cierra', async () => {
    const { fixture, host } = await crear();
    await abrir(fixture);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.ancla')!.click();
    await fixture.whenStable();
    expect(host.abierto()).toBe(true);
  });

  it('un clic dentro del panel no lo cierra', async () => {
    const { fixture, contenedor, host } = await crear();
    await abrir(fixture);
    contenedor.querySelector<HTMLElement>('.dentro')!.click();
    await fixture.whenStable();
    expect(host.abierto()).toBe(true);
  });
});
