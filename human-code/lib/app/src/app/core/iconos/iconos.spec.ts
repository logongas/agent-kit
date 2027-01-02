import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatIcon } from '@angular/material/icon';

import { ICONOS, provideIconos } from './iconos';

@Component({
  imports: [MatIcon],
  template: `
    @for (nombre of nombres; track nombre) {
      <mat-icon [svgIcon]="nombre" />
    }
  `,
})
class Prueba {
  readonly nombres = Object.keys(ICONOS);
}

describe('ICONOS', () => {
  it('cada uno sale dibujado, sin pedir nada por la red', async () => {
    TestBed.configureTestingModule({ providers: [provideIconos()] });
    const pagina = TestBed.createComponent(Prueba);
    await pagina.whenStable();

    const iconos = [...pagina.nativeElement.querySelectorAll('mat-icon')] as HTMLElement[];
    expect(iconos.length).toBeGreaterThan(0);
    const sinDibujo = iconos.filter((icono) => !icono.querySelector('svg path[d]'));
    expect(sinDibujo.map((icono) => icono.dataset['matIconName'])).toEqual([]);
  });
});
