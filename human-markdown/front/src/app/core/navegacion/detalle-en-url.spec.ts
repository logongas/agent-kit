import { Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import type { Mock } from 'vitest';

import { DetalleAbierto, detalleEnUrl } from './detalle-en-url';

/** Un diálogo falso: `afterClosed` es un `Subject` diferido y `close` lo emite (como hace MatDialogRef). */
function dialogoFalso(cierraAlMomento = true) {
  const cerrado = new Subject<unknown>();
  const dialogo = {
    close: vi.fn(() => {
      if (!cierraAlMomento) return;
      cerrado.next(undefined);
      cerrado.complete();
    }),
    afterClosed: () => cerrado.asObservable(),
  } satisfies DetalleAbierto;
  return { dialogo, cerrado };
}

describe('detalleEnUrl', () => {
  const elemento = signal<string | null>(null);
  let abrir: Mock<(elemento: Signal<string | null>) => DetalleAbierto>;
  let cerrar: Mock<() => void>;
  let dialogos: ReturnType<typeof dialogoFalso>[];
  /** Si es `false`, `close()` no termina de cerrar hasta que el test emita `afterClosed`. */
  let cierraAlMomento: boolean;

  beforeEach(() => {
    elemento.set(null);
    dialogos = [];
    cierraAlMomento = true;
    abrir = vi.fn(() => {
      const d = dialogoFalso(cierraAlMomento);
      dialogos.push(d);
      return d.dialogo;
    });
    cerrar = vi.fn();
    TestBed.configureTestingModule({});
    TestBed.runInInjectionContext(() => detalleEnUrl<string>({ elemento, abrir, cerrar }));
  });

  async function asentar() {
    TestBed.tick();
    await Promise.resolve();
  }

  it('sin elemento no abre nada', async () => {
    await asentar();
    expect(abrir).not.toHaveBeenCalled();
  });

  it('cuando aparece el elemento abre el diálogo, pasándole la señal', async () => {
    elemento.set('Cuenta');
    await asentar();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(abrir).toHaveBeenCalledWith(elemento);
  });

  it('con el elemento ya puesto desde el principio también abre', async () => {
    TestBed.resetTestingModule();
    abrir.mockClear();
    elemento.set('Cuenta');
    TestBed.runInInjectionContext(() => detalleEnUrl<string>({ elemento, abrir, cerrar }));
    await asentar();
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it('si el elemento cambia de uno a otro no hace nada (ni reabre ni cierra)', async () => {
    elemento.set('Cuenta');
    await asentar();
    elemento.set('Movimiento');
    await asentar();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(dialogos[0].dialogo.close).not.toHaveBeenCalled();
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('si el elemento pasa a null cierra el diálogo y no llama a cerrar', async () => {
    elemento.set('Cuenta');
    await asentar();
    elemento.set(null);
    await asentar();
    expect(dialogos[0].dialogo.close).toHaveBeenCalledTimes(1);
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('si la persona lo cierra con el elemento aún en la URL llama a cerrar una vez', async () => {
    elemento.set('Cuenta');
    await asentar();
    dialogos[0].cerrado.next(undefined);
    dialogos[0].cerrado.next(undefined);
    expect(cerrar).toHaveBeenCalledTimes(1);
    expect(dialogos[0].dialogo.close).not.toHaveBeenCalled();
  });

  it('tras el cierre de la persona se puede volver a abrir con otro elemento', async () => {
    elemento.set('Cuenta');
    await asentar();
    dialogos[0].cerrado.next(undefined);
    elemento.set(null);
    await asentar();
    elemento.set('Movimiento');
    await asentar();
    expect(abrir).toHaveBeenCalledTimes(2);
  });

  it('mientras el diálogo sigue abierto un nuevo valor no abre un segundo diálogo', async () => {
    elemento.set('Cuenta');
    await asentar();
    elemento.set('Movimiento');
    await asentar();
    elemento.set('Banco');
    await asentar();
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it('si el elemento pasa a null y el diálogo tarda en cerrarse, al llegar afterClosed no llama a cerrar', async () => {
    cierraAlMomento = false;
    elemento.set('Cuenta');
    await asentar();
    elemento.set(null);
    await asentar();
    expect(dialogos[0].dialogo.close).toHaveBeenCalledTimes(1);
    dialogos[0].cerrado.next(undefined);
    expect(cerrar).not.toHaveBeenCalled();
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it('si la URL vuelve a traer elemento mientras el diálogo se cerraba, no abre otro hasta que termine y entonces lo reabre', async () => {
    cierraAlMomento = false;
    elemento.set('Cuenta');
    await asentar();
    elemento.set(null);
    await asentar();
    elemento.set('Movimiento');
    await asentar();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(cerrar).not.toHaveBeenCalled();
    dialogos[0].cerrado.next(undefined);
    expect(abrir).toHaveBeenCalledTimes(2);
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('al destruirse el contexto con el diálogo abierto lo cierra y no llama a cerrar', async () => {
    elemento.set('Cuenta');
    await asentar();
    TestBed.resetTestingModule();
    expect(dialogos[0].dialogo.close).toHaveBeenCalledTimes(1);
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('al destruirse el contexto sin diálogo abierto no falla', async () => {
    await asentar();
    expect(() => TestBed.resetTestingModule()).not.toThrow();
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('tras destruirse no abre aunque cambie el elemento', async () => {
    await asentar();
    TestBed.resetTestingModule();
    elemento.set('Cuenta');
    await asentar();
    expect(abrir).not.toHaveBeenCalled();
  });
});
