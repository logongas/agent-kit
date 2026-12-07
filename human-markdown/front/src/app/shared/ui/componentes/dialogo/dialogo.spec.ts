import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';

import { Dialogo } from './dialogo';

@Component({
  imports: [Dialogo],
  template: '<mlt-dialogo titulo="Mi diálogo"><p class="contenido-prueba">contenido</p></mlt-dialogo>',
})
class ContenidoDialogoPrueba {}

describe('Dialogo', () => {
  it('se crea', async () => {
    await TestBed.configureTestingModule({ imports: [Dialogo] }).compileComponents();
    const fixture = TestBed.createComponent(Dialogo);
    fixture.componentRef.setInput('titulo', 'Título');
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta el título en el h2', async () => {
    await TestBed.configureTestingModule({ imports: [Dialogo] }).compileComponents();
    const fixture = TestBed.createComponent(Dialogo);
    fixture.componentRef.setInput('titulo', 'Título');
    await fixture.whenStable();
    const h2 = (fixture.nativeElement as HTMLElement).querySelector('h2');
    expect(h2?.textContent).toContain('Título');
  });

  it('dentro de un MatDialog proyecta el contenido y tiene el botón de cerrar', async () => {
    await TestBed.configureTestingModule({ imports: [ContenidoDialogoPrueba] }).compileComponents();
    const dialog = TestBed.inject(MatDialog);
    const ref = dialog.open(ContenidoDialogoPrueba);
    await new Promise((r) => setTimeout(r));
    const raiz = document.body;
    expect(raiz.querySelector('.contenido-prueba')?.textContent).toBe('contenido');
    expect(raiz.querySelector('.c-dialogo h2')?.textContent).toContain('Mi diálogo');
    expect(raiz.querySelector('button[aria-label="Cerrar"]')).toBeTruthy();
    ref.close();
  });

  it('el botón de cerrar cierra el MatDialog', async () => {
    await TestBed.configureTestingModule({ imports: [ContenidoDialogoPrueba] }).compileComponents();
    const ref = TestBed.inject(MatDialog).open(ContenidoDialogoPrueba);
    const cerrado = vi.fn();
    ref.afterClosed().subscribe(cerrado);
    await new Promise((r) => setTimeout(r));
    (document.body.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 300));
    expect(cerrado).toHaveBeenCalled();
  });
});
