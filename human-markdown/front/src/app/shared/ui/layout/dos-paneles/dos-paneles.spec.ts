import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DosPaneles } from './dos-paneles';

@Component({
  imports: [DosPaneles],
  template: `
    <mlt-dos-paneles [separacion]="separacion()" ask="Ficha">
      <div izquierda class="i1">I1</div>
      <div izquierda class="i2">I2</div>
      <div derecha class="d1">D1</div>
      <div class="suelto">Suelto</div>
    </mlt-dos-paneles>
  `,
})
class HostPrueba {
  readonly separacion = signal<'normal' | 'estrecha'>('normal');
}

describe('DosPaneles', () => {
  async function crear() {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    return { fixture, raiz, paneles: raiz.querySelector('mlt-dos-paneles')! };
  }

  it('se crea', async () => {
    await TestBed.configureTestingModule({ imports: [DosPaneles] }).compileComponents();
    const fixture = TestBed.createComponent(DosPaneles);
    fixture.componentRef.setInput('separacion', 'normal');
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).classList).toContain('l-dos-paneles');
  });

  it('los hijos izquierda y derecha caen en su área', async () => {
    const { paneles } = await crear();
    const izq = paneles.querySelector('.l-dos-paneles__area-izquierda')!;
    const der = paneles.querySelector('.l-dos-paneles__area-derecha')!;
    expect(izq.querySelectorAll('.i1, .i2').length).toBe(2);
    expect(izq.querySelector('.d1')).toBeNull();
    expect(der.querySelector('.d1')?.textContent).toBe('D1');
    expect(der.querySelector('.i1')).toBeNull();
  });

  it('un hijo sin izquierda ni derecha no se proyecta', async () => {
    const { paneles } = await crear();
    expect(paneles.querySelector('.suelto')).toBeNull();
  });

  it('ask se vuelca en data-ask del host', async () => {
    const { paneles } = await crear();
    expect(paneles.getAttribute('data-ask')).toBe('Ficha');
  });

  it('separacion estrecha añade su clase modificadora', async () => {
    const { fixture, paneles } = await crear();
    expect(paneles.classList).not.toContain('l-dos-paneles--separacion-estrecha');
    fixture.componentInstance.separacion.set('estrecha');
    await fixture.whenStable();
    expect(paneles.classList).toContain('l-dos-paneles--separacion-estrecha');
  });
});
