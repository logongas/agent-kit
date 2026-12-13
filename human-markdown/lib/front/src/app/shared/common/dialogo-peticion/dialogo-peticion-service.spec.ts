import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Subject } from 'rxjs';

import { PeticionService } from '../../../core/peticion/peticion.service';
import { DialogoPeticion } from './dialogo-peticion';
import { DialogoPeticionService } from './dialogo-peticion-service';

describe('DialogoPeticionService', () => {
  const contexto = ['vista «Pendiente»'];
  let cerrado: Subject<unknown>;
  let open: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    cerrado = new Subject();
    open = vi.fn(() => ({ afterClosed: () => cerrado.asObservable() }));
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: { open } },
        { provide: PeticionService, useValue: {} },
      ],
    });
  });

  it('se crea', () => {
    expect(TestBed.inject(DialogoPeticionService)).toBeTruthy();
  });

  it('abre DialogoPeticion con el contexto, el ancho por defecto y el ariaLabel', () => {
    void TestBed.inject(DialogoPeticionService).open({ titulo: 'Pedir' }, contexto);
    expect(open).toHaveBeenCalledTimes(1);
    const [componente, config] = open.mock.calls[0];
    expect(componente).toBe(DialogoPeticion);
    expect(config).toEqual({ data: { contexto }, width: '560px', maxWidth: '94vw', ariaLabel: 'Pedir', autoFocus: '.c-campo-edicion__area' });
  });

  it('usa el width y el maxWidth de la configuración si se dan', () => {
    void TestBed.inject(DialogoPeticionService).open({ titulo: 'Pedir', width: '300px', maxWidth: '50vw' }, contexto);
    expect(open.mock.calls[0][1]).toMatchObject({ width: '300px', maxWidth: '50vw' });
  });

  it('la promesa se resuelve con la respuesta si se envió', async () => {
    const promesa = TestBed.inject(DialogoPeticionService).open({ titulo: 'Pedir' }, contexto);
    cerrado.next({ aviso: 'ok' });
    cerrado.complete();
    await expect(promesa).resolves.toEqual({ aviso: 'ok' });
  });

  it('la promesa se resuelve con undefined si se cancela o cierra', async () => {
    const promesa = TestBed.inject(DialogoPeticionService).open({ titulo: 'Pedir' }, contexto);
    cerrado.next(undefined);
    cerrado.complete();
    await expect(promesa).resolves.toBeUndefined();
  });
});
