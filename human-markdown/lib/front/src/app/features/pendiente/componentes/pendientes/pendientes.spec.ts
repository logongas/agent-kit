import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PeticionService } from '../../../../core/peticion/peticion.service';
import { PendienteService } from '../../../../core/revision/pendiente.service';
import { Pendiente } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Pendientes } from './pendientes';

const lista = (): Pendiente[] => [
  { id: 'S-01', tipo: 'S', texto: 'Solo **euros**' },
  { id: 'S-02', tipo: 'S', texto: 'Sin descubierto' },
  { id: 'Q-01', tipo: 'Q', texto: '¿Hay límite diario?' },
];

describe('Pendientes', () => {
  const enviados = signal<string[]>([]);
  const enviar = vi.fn();
  const pendientesFalso = {
    enviado: (p: Pendiente) => enviados().includes(p.id),
    decision: (p: Pendiente) => (enviados().includes(p.id) ? { huella: 'h', decision: 'confirmado' } : null),
    aviso: () => 'AVISO',
    marcar: vi.fn(),
  };

  beforeEach(async () => {
    enviados.set([]);
    enviar.mockReset().mockResolvedValue({});
    await TestBed.configureTestingModule({
      imports: [Pendientes],
      providers: [
        provideRouter([]),
        { provide: PendienteService, useValue: pendientesFalso },
        { provide: PeticionService, useValue: { enviar } },
        { provide: SpecService, useValue: { m: { byId: {} } } },
      ],
    }).compileComponents();
  });

  async function crear(pendientes: readonly Pendiente[] = lista(), inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Pendientes);
    fixture.componentRef.setInput('artefactos', pendientes);
    for (const [nombre, valor] of Object.entries(inputs)) fixture.componentRef.setInput(nombre, valor);
    await fixture.whenStable();
    return fixture;
  }

  type Raiz = { nativeElement: unknown };
  const raiz = (f: Raiz) => f.nativeElement as HTMLElement;
  const cabeceras = (f: Raiz) => Array.from(raiz(f).querySelectorAll('th')).map((th) => th.textContent!.trim());
  const filas = (f: Raiz) => Array.from(raiz(f).querySelectorAll<HTMLElement>('tr.c-tabla__fila'));
  const celdas = (f: Raiz, fila: number) => Array.from(filas(f)[fila].querySelectorAll('td'));
  const areas = (f: Raiz) => filas(f).map((fila) => fila.querySelector('textarea'));
  const boton = (fila: Element, texto: string) =>
    Array.from(fila.querySelectorAll('button')).find((b) => b.textContent!.trim() === texto)!;

  async function escribir(f: ComponentFixture<unknown>, area: HTMLTextAreaElement, texto: string) {
    area.value = texto;
    area.dispatchEvent(new Event('input', { bubbles: true }));
    await f.whenStable();
  }

  it('se crea y es un plural de artefactos', async () => {
    expect((await crear()).componentInstance).toBeInstanceOf(Artefactos);
  });

  it('es una tabla con tarjeta y sin título, con sus columnas', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mat-card')).not.toBeNull();
    expect(raiz(fixture).querySelector('mlt-etiqueta-seccion')).toBeNull();
    expect(raiz(fixture).querySelector('.c-pendientes--compacta')).toBeNull();
    expect(cabeceras(fixture)).toEqual(['', 'Id', 'Pendiente', 'Respuesta']);
  });

  it('sin tarjeta (dentro de una ficha) compacta las celdas', async () => {
    const fixture = await crear(lista(), { conTarjeta: false });
    expect(raiz(fixture).querySelector('mat-card')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-tabla')!.classList).toContain('c-pendientes--compacta');
  });

  it('con la lista vacía no pinta nada', async () => {
    const fixture = await crear([]);
    expect(raiz(fixture).querySelector('mlt-tabla')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });

  it('pinta una fila por pendiente, con su id para el flash y su data-ask', async () => {
    const fixture = await crear();
    expect(filas(fixture).map((f) => f.getAttribute('id'))).toEqual(['S-01', 'S-02', 'Q-01']);
    expect(filas(fixture).map((f) => f.getAttribute('data-ask'))).toEqual(['supuesto S-01', 'supuesto S-02', 'pregunta abierta Q-01']);
    expect(raiz(fixture).querySelectorAll('[id="S-01"]').length).toBe(1);
  });

  it('con sinId no hay ningún id, pero las filas conservan su data-ask', async () => {
    const fixture = await crear(lista(), { sinId: true });
    expect(filas(fixture).map((f) => f.getAttribute('id'))).toEqual([null, null, null]);
    expect(filas(fixture)[0].getAttribute('data-ask')).toBe('supuesto S-01');
  });

  it('cada fila lleva el check automático, el código, el texto enlazado y la respuesta', async () => {
    const fixture = await crear();
    const [check, codigo, texto, respuesta] = celdas(fixture, 0);
    const casilla = check.querySelector<HTMLButtonElement>('mlt-check button')!;
    expect(casilla.disabled).toBe(true);
    expect(casilla.getAttribute('title')).toBe('Se marca solo al confirmar o corregir');
    expect(codigo.querySelector('mlt-pendiente mlt-ref [data-ref="S-01"]')).not.toBeNull();
    expect(texto.querySelector('mlt-texto-enlazado strong')!.textContent).toBe('euros');
    expect(respuesta.querySelectorAll('mlt-pendiente-respuesta button').length).toBe(2);
    expect(areas(fixture).map((a) => !!a)).toEqual([false, false, true]);
  });

  it('una fila ya decidida marca su check, apaga su texto y dice lo enviado', async () => {
    const fixture = await crear();
    enviados.set(['S-02']);
    await fixture.whenStable();
    expect(filas(fixture).map((f) => f.querySelector('mlt-check button')!.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(filas(fixture).map((f) => !!f.querySelector('.c-pendientes__texto--enviado'))).toEqual([false, true, false]);
    expect(celdas(fixture, 1)[3].textContent!.trim()).toBe('AVISO');
  });

  describe('lo que se está contestando', () => {
    /** Corrige S-02 y escribe en ella y en Q-01. */
    async function escribiendo() {
      const fixture = await crear();
      boton(filas(fixture)[1], 'Corregir').click();
      await fixture.whenStable();
      await escribir(fixture, areas(fixture)[1]!, 'corrección de S-02');
      await escribir(fixture, areas(fixture)[2]!, 'respuesta a Q-01');
      return fixture;
    }

    it('es de su fila', async () => {
      const fixture = await escribiendo();
      expect(areas(fixture).map((a) => a?.value)).toEqual([undefined, 'corrección de S-02', 'respuesta a Q-01']);
    });

    it('se conserva al llegar la spec otra vez, con otros objetos', async () => {
      const fixture = await escribiendo();
      const antes = filas(fixture);
      fixture.componentRef.setInput('artefactos', lista());
      await fixture.whenStable();
      expect(filas(fixture)[1]).toBe(antes[1]);
      expect(areas(fixture).map((a) => a?.value)).toEqual([undefined, 'corrección de S-02', 'respuesta a Q-01']);
    });

    it('sigue a su pendiente si desaparece o se añade otra fila', async () => {
      const fixture = await escribiendo();
      const nuevos: Pendiente[] = [{ id: 'S-03', tipo: 'S', texto: 'Otro' }, ...lista().slice(1)];
      fixture.componentRef.setInput('artefactos', nuevos);
      await fixture.whenStable();
      expect(filas(fixture).map((f) => f.getAttribute('id'))).toEqual(['S-03', 'S-02', 'Q-01']);
      expect(areas(fixture).map((a) => a?.value)).toEqual([undefined, 'corrección de S-02', 'respuesta a Q-01']);
    });

    it('también sin ids en las filas', async () => {
      const fixture = await crear(lista(), { sinId: true });
      await escribir(fixture, areas(fixture)[2]!, 'respuesta a Q-01');
      fixture.componentRef.setInput('artefactos', lista().slice(1));
      await fixture.whenStable();
      expect(areas(fixture).map((a) => a?.value)).toEqual([undefined, 'respuesta a Q-01']);
    });

    it('el error de un envío sale solo en su fila', async () => {
      enviar.mockRejectedValue(new Error('Sin panel'));
      const fixture = await crear();
      boton(filas(fixture)[1], 'Confirmar').click();
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
      expect(filas(fixture).map((f) => f.querySelector('mlt-mensajes li')?.textContent)).toEqual([undefined, 'Sin panel', undefined]);
    });

    it('un espacio en la caja de texto se puede escribir (la fila no se lo queda)', async () => {
      const fixture = await crear();
      const tecla = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
      areas(fixture)[2]!.dispatchEvent(tecla);
      expect(tecla.defaultPrevented).toBe(false);
    });
  });
});
