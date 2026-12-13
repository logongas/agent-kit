import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';

import { Pantalla } from '../../../../core/spec/modelo';
import { DialogoPantalla } from './dialogo-pantalla';
import { DialogoPantallaService } from './dialogo-pantalla-service';

describe('DialogoPantallaService', () => {
  const pantalla = signal<Pantalla | null>(null);
  const ref = { id: 'ref-falso' };
  let open: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    open = vi.fn(() => ref);
    TestBed.configureTestingModule({ providers: [{ provide: MatDialog, useValue: { open } }] });
  });

  it('se crea', () => {
    expect(TestBed.inject(DialogoPantallaService)).toBeTruthy();
  });

  it('abre DialogoPantalla y devuelve el MatDialogRef', () => {
    const devuelto = TestBed.inject(DialogoPantallaService).open({ titulo: 'Pantalla' }, pantalla);
    expect(devuelto).toBe(ref);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][0]).toBe(DialogoPantalla);
  });

  it('pasa la señal y el título en los datos', () => {
    TestBed.inject(DialogoPantallaService).open({ titulo: 'Pantalla' }, pantalla);
    const { data } = open.mock.calls[0][1];
    expect(data.titulo).toBe('Pantalla');
    expect(data.pantalla).toBe(pantalla);
  });

  it('usa 1280px de ancho, maxWidth en vw, ariaLabel, autoFocus dialog y closeOnNavigation false', () => {
    TestBed.inject(DialogoPantallaService).open({ titulo: 'Pantalla' }, pantalla);
    expect(open.mock.calls[0][1]).toMatchObject({
      width: '1280px',
      maxWidth: '96vw',
      maxHeight: '92vh',
      ariaLabel: 'Pantalla',
      autoFocus: 'dialog',
      closeOnNavigation: false,
    });
  });

  it('respeta el width y el maxWidth de la configuración', () => {
    TestBed.inject(DialogoPantallaService).open({ titulo: 'Pantalla', width: '600px', maxWidth: '80vw' }, pantalla);
    expect(open.mock.calls[0][1]).toMatchObject({ width: '600px', maxWidth: '80vw', closeOnNavigation: false });
  });
});
