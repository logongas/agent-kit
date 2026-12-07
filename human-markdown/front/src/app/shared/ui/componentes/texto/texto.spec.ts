import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Texto } from './texto';

@Component({ imports: [Texto], template: '<mlt-texto>Hola mundo</mlt-texto>' })
class HostPrueba {}

describe('Texto', () => {
  it('se crea', async () => {
    await TestBed.configureTestingModule({ imports: [Texto] }).compileComponents();
    const fixture = TestBed.createComponent(Texto);
    fixture.componentRef.setInput('destacado', false);
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('proyecta el contenido en un párrafo c-texto', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const p = (fixture.nativeElement as HTMLElement).querySelector('p.c-texto');
    expect(p?.textContent).toBe('Hola mundo');
    expect(p?.classList).not.toContain('c-texto--destacado');
  });

  it('con destacado añade c-texto--destacado', async () => {
    await TestBed.configureTestingModule({ imports: [Texto] }).compileComponents();
    const fixture = TestBed.createComponent(Texto);
    fixture.componentRef.setInput('destacado', true);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('p')?.classList).toContain('c-texto--destacado');
  });
});
