import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Columna } from './columna';

@Component({
  imports: [Columna],
  template: `
    <mlt-columna campo="a" titulo="A" destacada numerica />
    <mlt-columna campo="b" titulo="B"><ng-template let-fila>{{ fila }}</ng-template></mlt-columna>
  `,
})
class HostPrueba {}

describe('Columna', () => {
  it('se crea', async () => {
    await TestBed.configureTestingModule({ imports: [Columna] }).compileComponents();
    const fixture = TestBed.createComponent(Columna);
    fixture.componentRef.setInput('campo', 'nombre');
    fixture.componentRef.setInput('titulo', 'Nombre');
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
    expect(fixture.componentInstance.destacada()).toBe(false);
    expect(fixture.componentInstance.numerica()).toBe(false);
    expect(fixture.componentInstance.celda()).toBeUndefined();
  });

  it('no pinta nada por sí misma', async () => {
    await TestBed.configureTestingModule({ imports: [Columna] }).compileComponents();
    const fixture = TestBed.createComponent(Columna);
    fixture.componentRef.setInput('campo', 'nombre');
    fixture.componentRef.setInput('titulo', 'Nombre');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).innerHTML).toBe('');
  });

  it('los atributos booleanos sin valor se interpretan como true y la plantilla de celda se recoge', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const [a, b] = fixture.debugElement.children.map((d) => d.componentInstance as Columna);
    expect(a.destacada()).toBe(true);
    expect(a.numerica()).toBe(true);
    expect(a.celda()).toBeUndefined();
    expect(b.celda()).toBeDefined();
  });
});
