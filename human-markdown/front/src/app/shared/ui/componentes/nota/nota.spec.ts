import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Nota } from './nota';

@Component({ imports: [Nota], template: '<mlt-nota>No hay nada que mostrar.</mlt-nota>' })
class HostPrueba {}

describe('Nota', () => {
  it('se crea', async () => {
    await TestBed.configureTestingModule({ imports: [Nota] }).compileComponents();
    const fixture = TestBed.createComponent(Nota);
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('proyecta el contenido en un párrafo c-nota sin role', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const p = (fixture.nativeElement as HTMLElement).querySelector('p.c-nota')!;
    expect(p.textContent).toBe('No hay nada que mostrar.');
    expect(p.hasAttribute('role')).toBe(false);
  });
});
