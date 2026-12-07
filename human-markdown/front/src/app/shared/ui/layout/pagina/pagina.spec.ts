import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Pagina } from './pagina';

@Component({
  imports: [Pagina],
  template: '<mlt-pagina [ancho]="ancho()" [separacion]="separacion()"><section class="uno">1</section><section class="dos">2</section></mlt-pagina>',
})
class HostPrueba {
  readonly ancho = signal<'completo' | 'limitado'>('completo');
  readonly separacion = signal<'normal' | 'estrecha'>('normal');
}

describe('Pagina', () => {
  it('se crea', async () => {
    await TestBed.configureTestingModule({ imports: [Pagina] }).compileComponents();
    const fixture = TestBed.createComponent(Pagina);
    fixture.componentRef.setInput('ancho', 'completo');
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).classList).toContain('l-pagina');
  });

  it('proyecta todos sus hijos', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const pagina = (fixture.nativeElement as HTMLElement).querySelector('mlt-pagina')!;
    expect(pagina.querySelector('.uno')).toBeTruthy();
    expect(pagina.querySelector('.dos')).toBeTruthy();
  });

  it('por defecto no limita el ancho ni estrecha la separación', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const pagina = (fixture.nativeElement as HTMLElement).querySelector('mlt-pagina')!;
    expect(pagina.classList).toContain('l-pagina');
    expect(pagina.classList).not.toContain('l-pagina--ancho-limitado');
    expect(pagina.classList).not.toContain('l-pagina--separacion-estrecha');
  });

  it('ancho limitado y separacion estrecha cambian las clases modificadoras', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const pagina = (fixture.nativeElement as HTMLElement).querySelector('mlt-pagina')!;
    fixture.componentInstance.ancho.set('limitado');
    fixture.componentInstance.separacion.set('estrecha');
    await fixture.whenStable();
    expect(pagina.classList).toContain('l-pagina--ancho-limitado');
    expect(pagina.classList).toContain('l-pagina--separacion-estrecha');
    fixture.componentInstance.ancho.set('completo');
    await fixture.whenStable();
    expect(pagina.classList).not.toContain('l-pagina--ancho-limitado');
  });
});
