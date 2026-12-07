import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';

import { Entidad } from '../../../../core/spec/modelo';
import { DialogoEntidad } from './dialogo-entidad';
import { DialogoEntidadService } from './dialogo-entidad-service';

describe('DialogoEntidadService', () => {
  const entidad = signal<Entidad | null>(null);
  const diagrama = signal<string | null>('Núcleo');
  const ref = { id: 'ref-falso' };
  let open: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    open = vi.fn(() => ref);
    TestBed.configureTestingModule({ providers: [{ provide: MatDialog, useValue: { open } }] });
  });

  it('se crea', () => {
    expect(TestBed.inject(DialogoEntidadService)).toBeTruthy();
  });

  it('abre DialogoEntidad y devuelve el MatDialogRef', () => {
    const devuelto = TestBed.inject(DialogoEntidadService).open({ titulo: 'Entidad' }, entidad, diagrama);
    expect(devuelto).toBe(ref);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][0]).toBe(DialogoEntidad);
  });

  it('pasa las señales y el título en los datos', () => {
    TestBed.inject(DialogoEntidadService).open({ titulo: 'Entidad' }, entidad, diagrama);
    const { data } = open.mock.calls[0][1];
    expect(data.titulo).toBe('Entidad');
    expect(data.entidad).toBe(entidad);
    expect(data.diagrama).toBe(diagrama);
  });

  it('usa 1280px de ancho, maxWidth en vw, ariaLabel, autoFocus dialog y closeOnNavigation false', () => {
    TestBed.inject(DialogoEntidadService).open({ titulo: 'Entidad' }, entidad, diagrama);
    expect(open.mock.calls[0][1]).toMatchObject({
      width: '1280px',
      maxWidth: '96vw',
      maxHeight: '92vh',
      ariaLabel: 'Entidad',
      autoFocus: 'dialog',
      closeOnNavigation: false,
    });
  });

  it('respeta el width y el maxWidth de la configuración', () => {
    TestBed.inject(DialogoEntidadService).open({ titulo: 'Entidad', width: '600px', maxWidth: '80vw' }, entidad, diagrama);
    expect(open.mock.calls[0][1]).toMatchObject({ width: '600px', maxWidth: '80vw', closeOnNavigation: false });
  });
});
