import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Columna } from '../columna/columna';
import { Tabla } from './tabla';

interface Fila {
  nombre: string;
  tipo: string;
  edad: number;
}

@Component({
  imports: [Tabla, Columna],
  template: `
    <mlt-tabla
      [datos]="datos"
      [conTarjeta]="conTarjeta()"
      [pulsable]="pulsable()"
      [claseFila]="claseFila"
      [askFila]="askFila()"
      [idFila]="idFila()"
      (filaPulsada)="pulsadas.push($event)"
    >
      <mlt-columna campo="nombre" titulo="Nombre" destacada />
      <mlt-columna campo="tipo" titulo="Tipo">
        <ng-template let-fila><em class="tipo-propio">{{ fila.tipo.toUpperCase() }}</em></ng-template>
      </mlt-columna>
      @if (conEdad()) {
        <mlt-columna campo="edad" titulo="Edad" numerica />
      }
    </mlt-tabla>
  `,
})
class HostPrueba {
  readonly datos: Fila[] = [
    { nombre: 'ana', tipo: 'texto', edad: 30 },
    { nombre: 'luis', tipo: 'num', edad: 41 },
  ];
  readonly conTarjeta = signal(true);
  readonly pulsable = signal(false);
  readonly conEdad = signal(true);
  readonly pulsadas: unknown[] = [];
  readonly claseFila = (fila: Fila) => (fila.nombre === 'luis' ? 'fila-especial' : null);
  readonly askFila = signal<((fila: Fila) => string | null | undefined) | undefined>(undefined);
  readonly idFila = signal<((fila: Fila) => string | null | undefined) | undefined>(undefined);
}

describe('Tabla', () => {
  async function crear() {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    const filas = () => Array.from(raiz.querySelectorAll<HTMLElement>('tr.mat-mdc-row, tr[mat-row]'));
    const cabeceras = () => Array.from(raiz.querySelectorAll<HTMLElement>('th'));
    return { fixture, raiz, filas, cabeceras };
  }

  it('se crea', async () => {
    await TestBed.configureTestingModule({ imports: [Tabla] }).compileComponents();
    const fixture = TestBed.createComponent(Tabla);
    fixture.componentRef.setInput('datos', []);
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta una fila por dato y una columna por mlt-columna, en orden', async () => {
    const { filas, cabeceras } = await crear();
    expect(cabeceras().map((c) => c.textContent?.trim())).toEqual(['Nombre', 'Tipo', 'Edad']);
    expect(filas().length).toBe(2);
    expect(filas()[0].querySelectorAll('td').length).toBe(3);
  });

  it('sin plantilla pinta fila[campo]; con plantilla usa la plantilla', async () => {
    const { filas } = await crear();
    const celdas = Array.from(filas()[0].querySelectorAll('td'));
    expect(celdas[0].textContent?.trim()).toBe('ana');
    expect(celdas[1].querySelector('.tipo-propio')?.textContent).toBe('TEXTO');
    expect(celdas[2].textContent?.trim()).toBe('30');
  });

  it('aplica las clases de celda destacada y numérica', async () => {
    const { filas, cabeceras } = await crear();
    const celdas = Array.from(filas()[0].querySelectorAll('td'));
    expect(celdas[0].classList).toContain('c-tabla__celda');
    expect(celdas[0].classList).toContain('c-tabla__celda--destacada');
    expect(celdas[1].classList).not.toContain('c-tabla__celda--destacada');
    expect(celdas[2].classList).toContain('c-tabla__celda--numerica');
    expect(cabeceras()[2].classList).toContain('c-tabla__celda--numerica');
  });

  it('con tarjeta (por defecto) está dentro de mat-card; con conTarjeta=false no', async () => {
    const { fixture, raiz } = await crear();
    expect(raiz.querySelector('mat-card table')).toBeTruthy();
    fixture.componentInstance.conTarjeta.set(false);
    await fixture.whenStable();
    expect(raiz.querySelector('mat-card')).toBeNull();
    expect(raiz.querySelector('table')).toBeTruthy();
  });

  it('con pulsable, un clic en una fila emite filaPulsada con el dato', async () => {
    const { fixture, filas } = await crear();
    fixture.componentInstance.pulsable.set(true);
    await fixture.whenStable();
    expect(filas()[1].classList).toContain('c-tabla__fila--pulsable');
    expect(filas()[1].getAttribute('tabindex')).toBe('0');
    filas()[1].click();
    expect(fixture.componentInstance.pulsadas).toEqual([fixture.componentInstance.datos[1]]);
  });

  it('con pulsable, Enter y Espacio en una fila también emiten', async () => {
    const { fixture, filas } = await crear();
    fixture.componentInstance.pulsable.set(true);
    await fixture.whenStable();
    filas()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    filas()[0].dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(fixture.componentInstance.pulsadas.length).toBe(2);
  });

  it('el Espacio de un control de una celda es suyo: ni se cancela ni pulsa la fila', async () => {
    const { fixture, filas } = await crear();
    const espacio = () => {
      const tecla = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
      filas()[0].querySelector('em')!.dispatchEvent(tecla);
      return tecla.defaultPrevented;
    };
    expect(espacio()).toBe(false);
    fixture.componentInstance.pulsable.set(true);
    await fixture.whenStable();
    expect(espacio()).toBe(false);
    expect(fixture.componentInstance.pulsadas).toEqual([]);
  });

  it('sin pulsable, un clic no emite y la fila no es pulsable', async () => {
    const { fixture, filas } = await crear();
    filas()[0].click();
    expect(fixture.componentInstance.pulsadas).toEqual([]);
    expect(filas()[0].classList).not.toContain('c-tabla__fila--pulsable');
    expect(filas()[0].hasAttribute('tabindex')).toBe(false);
  });

  it('claseFila añade la clase devuelta solo a la fila que corresponde', async () => {
    const { filas } = await crear();
    expect(filas()[0].classList).not.toContain('fila-especial');
    expect(filas()[1].classList).toContain('fila-especial');
    expect(filas()[1].classList).toContain('c-tabla__fila');
  });

  it('añadir o quitar una mlt-columna con @if actualiza la tabla', async () => {
    const { fixture, cabeceras, filas } = await crear();
    fixture.componentInstance.conEdad.set(false);
    await fixture.whenStable();
    expect(cabeceras().map((c) => c.textContent?.trim())).toEqual(['Nombre', 'Tipo']);
    expect(filas()[0].querySelectorAll('td').length).toBe(2);
    fixture.componentInstance.conEdad.set(true);
    await fixture.whenStable();
    expect(cabeceras().length).toBe(3);
  });

  describe('askFila', () => {
    it('sin askFila ninguna fila lleva data-ask', async () => {
      const { filas } = await crear();
      expect(filas().every((f) => !f.hasAttribute('data-ask'))).toBe(true);
    });

    it('con askFila cada fila lleva el data-ask que devuelve', async () => {
      const { fixture, filas } = await crear();
      fixture.componentInstance.askFila.set((fila) => `campo ${fila.nombre}`);
      await fixture.whenStable();
      expect(filas().map((f) => f.getAttribute('data-ask'))).toEqual(['campo ana', 'campo luis']);
    });

    it('si askFila devuelve null o undefined esa fila no lleva el atributo', async () => {
      const { fixture, filas } = await crear();
      fixture.componentInstance.askFila.set((fila) => (fila.nombre === 'ana' ? null : undefined));
      await fixture.whenStable();
      expect(filas().every((f) => !f.hasAttribute('data-ask'))).toBe(true);
    });

    it('si askFila devuelve null solo en alguna fila, las demás sí lo llevan', async () => {
      const { fixture, filas } = await crear();
      fixture.componentInstance.askFila.set((fila) => (fila.nombre === 'ana' ? null : 'campo luis'));
      await fixture.whenStable();
      expect(filas()[0].hasAttribute('data-ask')).toBe(false);
      expect(filas()[1].getAttribute('data-ask')).toBe('campo luis');
    });

    it('askFila no quita la clase de claseFila ni la pulsable', async () => {
      const { fixture, filas } = await crear();
      fixture.componentInstance.pulsable.set(true);
      fixture.componentInstance.askFila.set((fila) => `campo ${fila.nombre}`);
      await fixture.whenStable();
      expect(filas()[1].classList).toContain('fila-especial');
      expect(filas()[1].classList).toContain('c-tabla__fila--pulsable');
      expect(filas()[1].getAttribute('data-ask')).toBe('campo luis');
    });

    it('quitar askFila quita el atributo', async () => {
      const { fixture, filas } = await crear();
      fixture.componentInstance.askFila.set((fila) => `campo ${fila.nombre}`);
      await fixture.whenStable();
      fixture.componentInstance.askFila.set(undefined);
      await fixture.whenStable();
      expect(filas().every((f) => !f.hasAttribute('data-ask'))).toBe(true);
    });
  });

  describe('idFila', () => {
    it('sin idFila ninguna fila lleva id', async () => {
      const { filas } = await crear();
      expect(filas().every((f) => !f.hasAttribute('id'))).toBe(true);
    });

    it('con idFila cada fila lleva el id que devuelve', async () => {
      const { fixture, filas } = await crear();
      fixture.componentInstance.idFila.set((fila) => `fila-${fila.nombre}`);
      await fixture.whenStable();
      expect(filas().map((f) => f.id)).toEqual(['fila-ana', 'fila-luis']);
      expect(document.getElementById('fila-luis')).toBe(filas()[1]);
    });

    it('si idFila devuelve null o undefined esa fila no lleva el atributo', async () => {
      const { fixture, filas } = await crear();
      fixture.componentInstance.idFila.set((fila) => (fila.nombre === 'ana' ? null : undefined));
      await fixture.whenStable();
      expect(filas().every((f) => !f.hasAttribute('id'))).toBe(true);
    });

    it('si idFila devuelve null solo en alguna fila, las demás sí lo llevan', async () => {
      const { fixture, filas } = await crear();
      fixture.componentInstance.idFila.set((fila) => (fila.nombre === 'ana' ? null : 'fila-luis'));
      await fixture.whenStable();
      expect(filas()[0].hasAttribute('id')).toBe(false);
      expect(filas()[1].id).toBe('fila-luis');
    });

    it('idFila no quita el data-ask, la clase de claseFila ni la pulsable', async () => {
      const { fixture, filas } = await crear();
      fixture.componentInstance.pulsable.set(true);
      fixture.componentInstance.askFila.set((fila) => `campo ${fila.nombre}`);
      fixture.componentInstance.idFila.set((fila) => `fila-${fila.nombre}`);
      await fixture.whenStable();
      expect(filas()[1].id).toBe('fila-luis');
      expect(filas()[1].getAttribute('data-ask')).toBe('campo luis');
      expect(filas()[1].classList).toContain('fila-especial');
      expect(filas()[1].classList).toContain('c-tabla__fila--pulsable');
    });

    it('quitar idFila quita el atributo', async () => {
      const { fixture, filas } = await crear();
      fixture.componentInstance.idFila.set((fila) => `fila-${fila.nombre}`);
      await fixture.whenStable();
      fixture.componentInstance.idFila.set(undefined);
      await fixture.whenStable();
      expect(filas().every((f) => !f.hasAttribute('id'))).toBe(true);
    });
  });

  describe('claveFila', () => {
    @Component({
      imports: [Tabla, Columna],
      template: `
        <mlt-tabla [datos]="datos()" [claveFila]="claveFila()">
          <mlt-columna campo="edad" titulo="Edad" />
        </mlt-tabla>
      `,
    })
    class HostClave {
      readonly datos = signal<Fila[]>([{ nombre: 'ana', tipo: 'texto', edad: 30 }]);
      readonly claveFila = signal<((fila: Fila) => unknown) | undefined>(undefined);
    }

    async function crearHost(claveFila?: (fila: Fila) => unknown) {
      const fixture = TestBed.createComponent(HostClave);
      fixture.componentInstance.claveFila.set(claveFila);
      await fixture.whenStable();
      const fila = () => (fixture.nativeElement as HTMLElement).querySelector('tr.c-tabla__fila')!;
      return { fixture, fila };
    }

    it('con la misma clave conserva la fila y pinta el dato nuevo', async () => {
      const { fixture, fila } = await crearHost((f) => f.nombre);
      const antes = fila();
      fixture.componentInstance.datos.set([{ nombre: 'ana', tipo: 'texto', edad: 31 }]);
      await fixture.whenStable();
      expect(fila()).toBe(antes);
      expect(fila().textContent!.trim()).toBe('31');
    });

    it('sin claveFila, otro objeto es otra fila', async () => {
      const { fixture, fila } = await crearHost();
      const antes = fila();
      fixture.componentInstance.datos.set([{ nombre: 'ana', tipo: 'texto', edad: 30 }]);
      await fixture.whenStable();
      expect(fila()).not.toBe(antes);
    });
  });
});
