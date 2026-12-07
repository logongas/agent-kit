import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Cargando } from './cargando';

@Component({
  imports: [Cargando],
  template: `<mlt-cargando [cargando]="cargando" [errores]="errores"><p class="contenido">Hecho</p></mlt-cargando>`,
})
class HostPrueba {
  cargando = false;
  errores: string[] = [];
}

describe('Cargando', () => {
  async function crear() {
    await TestBed.configureTestingModule({ imports: [Cargando, HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(Cargando);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const textos = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll('mlt-mensajes li')).map((l) => l.textContent!.trim());

  it('se crea', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('con cargando=true pinta la barra de progreso y nada más', async () => {
    const fixture = await crear();
    fixture.componentRef.setInput('cargando', true);
    fixture.componentRef.setInput('errores', ['Un error']);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('mat-progress-bar')).not.toBeNull();
    expect(raiz(fixture).querySelector('mlt-mensajes')).toBeNull();
  });

  it('con errores los pinta con mlt-mensajes, uno por línea, y sin barra', async () => {
    const fixture = await crear();
    fixture.componentRef.setInput('errores', ['Primer error', 'Segundo error']);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('mat-progress-bar')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-mensajes')).not.toBeNull();
    expect(raiz(fixture).querySelector('mlt-mensajes ul[role="alert"]')).not.toBeNull();
    expect(textos(fixture)).toEqual(['Primer error', 'Segundo error']);
  });

  it('con errores los pinta dentro de mlt-pagina, para que no queden pegados al borde', async () => {
    const fixture = await crear();
    fixture.componentRef.setInput('errores', ['Fallo']);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('mlt-pagina mlt-mensajes')).not.toBeNull();
  });

  it('sin errores ni carga no pinta ni barra ni mensajes', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mat-progress-bar')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-mensajes')).toBeNull();
  });

  it('al terminar proyecta el contenido', async () => {
    await TestBed.configureTestingModule({ imports: [Cargando, HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.contenido')!.textContent).toBe('Hecho');
  });

  it('con errores no proyecta el contenido', async () => {
    await TestBed.configureTestingModule({ imports: [Cargando, HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    fixture.componentInstance.errores = ['Fallo'];
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.contenido')).toBeNull();
    expect(el.querySelector('mlt-mensajes li')!.textContent!.trim()).toBe('Fallo');
  });
});
