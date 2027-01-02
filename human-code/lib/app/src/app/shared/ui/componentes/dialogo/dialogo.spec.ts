import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';

import { provideIconos } from '../../../../core/iconos/iconos';
import { Dialogo } from './dialogo';

@Component({
  imports: [Dialogo],
  template: `<hc-dialogo titulo="El título"
    ><b junto-al-titulo>Al lado</b>
    <p>Dentro</p></hc-dialogo
  >`,
})
class Prueba {}

describe('Dialogo', () => {
  it('coloca el título, lo de al lado y el contenido, y la ✕ lo cierra', async () => {
    TestBed.configureTestingModule({ providers: [provideIconos()] });
    const cerrado = vi.fn();
    TestBed.inject(MatDialog).open(Prueba).afterClosed().subscribe(cerrado);
    await new Promise((listo) => setTimeout(listo));
    expect(document.querySelector('hc-dialogo h2')?.textContent).toBe('El título');
    expect(document.querySelector('hc-dialogo header b')?.textContent).toBe('Al lado');
    expect(document.querySelector('.c-dialogo__contenido')?.textContent).toBe('Dentro');
    document.querySelector<HTMLElement>('hc-dialogo button[aria-label="Cerrar"]')?.click();
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalled());
  });
});
