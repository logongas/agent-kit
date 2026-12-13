import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Rejilla } from './rejilla';

@Component({
  imports: [Rejilla],
  template: '<mlt-rejilla [anchoMinimo]="ancho()" [separacion]="separacion()"><i class="a">A</i><i class="b">B</i></mlt-rejilla>',
})
class HostPrueba {
  readonly ancho = signal<'estrecho' | 'normal' | 'ancho'>('normal');
  readonly separacion = signal<'normal' | 'estrecha'>('normal');
}

describe('Rejilla', () => {
  async function crear() {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    return { fixture, rejilla: (fixture.nativeElement as HTMLElement).querySelector('mlt-rejilla')! };
  }

  it('se crea', async () => {
    await TestBed.configureTestingModule({ imports: [Rejilla] }).compileComponents();
    const fixture = TestBed.createComponent(Rejilla);
    fixture.componentRef.setInput('anchoMinimo', 'normal');
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).classList).toContain('l-rejilla');
  });

  it('proyecta todos sus hijos', async () => {
    const { rejilla } = await crear();
    expect(rejilla.querySelectorAll('i').length).toBe(2);
  });

  it('por defecto no lleva modificadores', async () => {
    const { rejilla } = await crear();
    expect(rejilla.classList).not.toContain('l-rejilla--ancho-estrecho');
    expect(rejilla.classList).not.toContain('l-rejilla--ancho-ancho');
    expect(rejilla.classList).not.toContain('l-rejilla--separacion-estrecha');
  });

  it('anchoMinimo cambia la clase modificadora', async () => {
    const { fixture, rejilla } = await crear();
    fixture.componentInstance.ancho.set('estrecho');
    await fixture.whenStable();
    expect(rejilla.classList).toContain('l-rejilla--ancho-estrecho');
    expect(rejilla.classList).not.toContain('l-rejilla--ancho-ancho');
    fixture.componentInstance.ancho.set('ancho');
    await fixture.whenStable();
    expect(rejilla.classList).toContain('l-rejilla--ancho-ancho');
    expect(rejilla.classList).not.toContain('l-rejilla--ancho-estrecho');
  });

  it('separacion estrecha añade su clase modificadora', async () => {
    const { fixture, rejilla } = await crear();
    fixture.componentInstance.separacion.set('estrecha');
    await fixture.whenStable();
    expect(rejilla.classList).toContain('l-rejilla--separacion-estrecha');
  });
});
