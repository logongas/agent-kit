import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, provideRouter } from '@angular/router';

import { PeticionService } from '../../../core/peticion/peticion.service';
import { DialogoPeticionService } from '../dialogo-peticion/dialogo-peticion-service';
import { Robot } from './robot';

@Component({ template: '' })
class PaginaVacia {}

describe('Robot', () => {
  const panel = signal('');
  const open = vi.fn();
  const abrirSnack = vi.fn();
  const artefactos: HTMLElement[] = [];

  beforeEach(async () => {
    panel.set('');
    open.mockReset().mockResolvedValue(undefined);
    abrirSnack.mockReset();
    await TestBed.configureTestingModule({
      imports: [Robot],
      providers: [
        provideRouter([{ path: 'pendiente', component: PaginaVacia }]),
        { provide: DialogoPeticionService, useValue: { open } },
        { provide: PeticionService, useValue: { panel } },
        { provide: MatSnackBar, useValue: { open: abrirSnack } },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    artefactos.splice(0).forEach((a) => a.remove());
  });

  async function crear() {
    const fixture = TestBed.createComponent(Robot);
    await fixture.whenStable();
    return fixture;
  }

  type Fx = { nativeElement: unknown; whenStable(): Promise<unknown> };
  const raiz = (f: Fx) => f.nativeElement as HTMLElement;
  const sobre = (f: Fx) => raiz(f).querySelector<HTMLElement>('.c-robot__sobre');
  const botonArtefacto = (f: Fx) =>
    raiz(f).querySelector<HTMLButtonElement>('.c-robot__sobre button')!;
  const botonFijo = (f: Fx) =>
    raiz(f).querySelector<HTMLButtonElement>('mlt-boton-flotante > button.c-boton-flotante--fija')!;

  /** Un artefacto en el documento con un rectángulo falso (jsdom devuelve rectángulos vacíos). */
  function artefacto(html: string, rect = { right: 500, top: 300, width: 100, height: 40 }) {
    const el = document.createElement('div');
    el.innerHTML = html;
    document.body.appendChild(el);
    artefactos.push(el);
    const objetivo = el.firstElementChild as HTMLElement;
    objetivo.getBoundingClientRect = () => rect as DOMRect;
    return objetivo;
  }

  const pasarRaton = (el: Element) =>
    el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('se crea', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el host es data-sin-robot y solo hay el botón fijo al principio', async () => {
    const fixture = await crear();
    expect(raiz(fixture).hasAttribute('data-sin-robot')).toBe(true);
    expect(sobre(fixture)).toBeNull();
    expect(botonFijo(fixture)).not.toBeNull();
    expect(botonFijo(fixture).getAttribute('aria-label')).toBe(
      'Pedir un cambio a Claude sobre esta vista',
    );
  });

  it('los dos botones son botones de verdad (type=button) con etiqueta y el del artefacto es el pequeño', async () => {
    const fixture = await crear();
    const el = artefacto('<section data-ask="entidad Cuenta"></section>');
    pasarRaton(el);
    await fixture.whenStable();
    expect(botonFijo(fixture).type).toBe('button');
    expect(botonArtefacto(fixture).type).toBe('button');
    expect(botonArtefacto(fixture).getAttribute('aria-label')).toBe(
      'Pedir un cambio a Claude sobre esto',
    );
    expect(botonArtefacto(fixture).classList).toContain('c-boton-flotante--pequeno');
    expect(botonFijo(fixture).classList).not.toContain('c-boton-flotante--pequeno');
  });

  it('un mouseover sobre un artefacto con data-ask enseña el botón en su esquina superior derecha', async () => {
    const fixture = await crear();
    const el = artefacto('<div data-ask="entidad Cuenta"><span>x</span></div>');
    pasarRaton(el);
    await fixture.whenStable();
    expect(sobre(fixture)).not.toBeNull();
    expect(botonArtefacto(fixture).getAttribute('aria-label')).toBe(
      'Pedir un cambio a Claude sobre esto',
    );
    expect(sobre(fixture)!.style.left).toBe('486px');
    expect(sobre(fixture)!.style.top).toBe('290px');
  });

  it('un mouseover sobre un hijo del artefacto también lo elige', async () => {
    const fixture = await crear();
    const el = artefacto('<div data-ask="entidad Cuenta"><span>x</span></div>');
    pasarRaton(el.querySelector('span')!);
    await fixture.whenStable();
    expect(sobre(fixture)).not.toBeNull();
  });

  it('el botón no se sale de la ventana', async () => {
    const fixture = await crear();
    const el = artefacto('<div data-ask="a"></div>', {
      right: 99999,
      top: -50,
      width: 10,
      height: 10,
    });
    pasarRaton(el);
    await fixture.whenStable();
    expect(sobre(fixture)!.style.left).toBe(`${window.innerWidth - 30}px`);
    expect(sobre(fixture)!.style.top).toBe('4px');
  });

  it('pasar de un artefacto a otro mueve el botón', async () => {
    const fixture = await crear();
    const a = artefacto('<div data-ask="a"></div>', {
      right: 200,
      top: 100,
      width: 10,
      height: 10,
    });
    const b = artefacto('<div data-ask="b"></div>', {
      right: 400,
      top: 200,
      width: 10,
      height: 10,
    });
    pasarRaton(a);
    await fixture.whenStable();
    expect(sobre(fixture)!.style.left).toBe('186px');
    pasarRaton(b);
    await fixture.whenStable();
    expect(sobre(fixture)!.style.left).toBe('386px');
  });

  it('un artefacto sin tamaño se salta y sale el siguiente hacia arriba', async () => {
    const fixture = await crear();
    const fuera = artefacto('<div data-ask="fuera"><div data-ask="dentro"><i>x</i></div></div>', {
      right: 300,
      top: 50,
      width: 10,
      height: 10,
    });
    fuera.querySelector<HTMLElement>('[data-ask="dentro"]')!.getBoundingClientRect = () =>
      ({ right: 0, top: 0, width: 0, height: 0 }) as DOMRect;
    pasarRaton(fuera.querySelector('i')!);
    await fixture.whenStable();
    expect(sobre(fixture)!.style.left).toBe('286px');
  });

  it('sobre el boceto grande no sale el botón, sobre una miniatura sí', async () => {
    const fixture = await crear();
    const grande = artefacto(
      '<div data-ask="pantalla P-01"><div class="c-wireframe"><span>x</span></div></div>',
    );
    pasarRaton(grande.querySelector('span')!);
    await fixture.whenStable();
    expect(sobre(fixture)).toBeNull();

    const mini = artefacto(
      '<div data-ask="pantalla P-02"><div class="c-wireframe c-wireframe--mini"><span>x</span></div></div>',
    );
    pasarRaton(mini.querySelector('span')!);
    await fixture.whenStable();
    expect(sobre(fixture)).not.toBeNull();
  });

  it('sobre algo dentro de data-sin-robot no sale', async () => {
    const fixture = await crear();
    const el = artefacto('<div data-sin-robot data-ask="a"><span>x</span></div>');
    pasarRaton(el.querySelector('span')!);
    await fixture.whenStable();
    expect(sobre(fixture)).toBeNull();
  });

  it('al salir de los artefactos el botón desaparece a los 250 ms, no antes', async () => {
    const fixture = await crear();
    const el = artefacto('<div data-ask="a"></div>');
    const fuera = artefacto('<p>nada</p>');
    pasarRaton(el);
    await fixture.whenStable();
    pasarRaton(fuera);
    await esperar(100);
    await fixture.whenStable();
    expect(sobre(fixture)).not.toBeNull();
    await esperar(250);
    await fixture.whenStable();
    expect(sobre(fixture)).toBeNull();
  });

  it('volver a un artefacto antes de los 250 ms cancela el ocultado', async () => {
    const fixture = await crear();
    const el = artefacto('<div data-ask="a"></div>');
    const fuera = artefacto('<p>nada</p>');
    pasarRaton(el);
    await fixture.whenStable();
    pasarRaton(fuera);
    await esperar(50);
    pasarRaton(el);
    await esperar(350);
    await fixture.whenStable();
    expect(sobre(fixture)).not.toBeNull();
  });

  it('pasar el ratón sobre el propio robot mantiene el botón y cancela el ocultado', async () => {
    const fixture = await crear();
    const el = artefacto('<div data-ask="a"></div>');
    const fuera = artefacto('<p>nada</p>');
    pasarRaton(el);
    await fixture.whenStable();
    pasarRaton(fuera);
    await esperar(50);
    pasarRaton(botonArtefacto(fixture));
    await esperar(350);
    await fixture.whenStable();
    expect(sobre(fixture)).not.toBeNull();
  });

  it('un scroll (en la ventana o en cualquier elemento) oculta el botón', async () => {
    const fixture = await crear();
    const el = artefacto('<div data-ask="a"></div>');
    pasarRaton(el);
    await fixture.whenStable();
    expect(sobre(fixture)).not.toBeNull();
    el.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
    expect(sobre(fixture)).toBeNull();
  });

  it('pulsar el botón del artefacto abre el diálogo con el contexto del artefacto y oculta el botón', async () => {
    const fixture = await crear();
    const el = artefacto(
      '<section data-ask="entidad Cuenta"><div data-ask="campo saldo" id="c"></div></section>',
    );
    el.getBoundingClientRect = () => ({ right: 100, top: 100, width: 10, height: 10 }) as DOMRect;
    const campo = el.querySelector<HTMLElement>('#c')!;
    campo.getBoundingClientRect = () =>
      ({ right: 100, top: 100, width: 10, height: 10 }) as DOMRect;
    pasarRaton(campo);
    await fixture.whenStable();
    botonArtefacto(fixture).click();
    await fixture.whenStable();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith({ titulo: 'Pedir un cambio a Claude' }, [
      'vista «Explorador»',
      'entidad Cuenta',
      'campo saldo',
    ]);
    expect(sobre(fixture)).toBeNull();
  });

  it('el nombre de la vista sale de la URL actual', async () => {
    const fixture = await crear();
    await TestBed.inject(Router).navigateByUrl('/pendiente?x=1');
    botonFijo(fixture).click();
    await fixture.whenStable();
    expect(open).toHaveBeenCalledWith({ titulo: 'Pedir un cambio a Claude' }, [
      'vista «Pendiente»',
    ]);
  });

  it('pulsar el botón fijo abre el diálogo solo con la vista', async () => {
    const fixture = await crear();
    botonFijo(fixture).click();
    await fixture.whenStable();
    expect(open).toHaveBeenCalledWith({ titulo: 'Pedir un cambio a Claude' }, [
      'vista «Explorador»',
    ]);
  });

  it('si se envió, enseña el aviso con el panel', async () => {
    panel.set('w11:p2');
    open.mockResolvedValue({});
    const fixture = await crear();
    botonFijo(fixture).click();
    await fixture.whenStable();
    await esperar(0);
    expect(abrirSnack).toHaveBeenCalledWith('🤖 Enviado a w11:p2', undefined, { duration: 3200 });
  });

  it('si la respuesta trae aviso lo añade', async () => {
    panel.set('w11:p2');
    open.mockResolvedValue({ aviso: 'en cola' });
    const fixture = await crear();
    botonFijo(fixture).click();
    await fixture.whenStable();
    await esperar(0);
    expect(abrirSnack).toHaveBeenCalledWith('🤖 Enviado a w11:p2 · en cola', undefined, {
      duration: 3200,
    });
  });

  it('sin panel leído del back dice «(sin panel)»', async () => {
    open.mockResolvedValue({});
    const fixture = await crear();
    botonFijo(fixture).click();
    await fixture.whenStable();
    await esperar(0);
    expect(abrirSnack).toHaveBeenCalledWith('🤖 Enviado a (sin panel)', undefined, {
      duration: 3200,
    });
  });

  it('si se cancela no enseña ningún aviso', async () => {
    open.mockResolvedValue(undefined);
    const fixture = await crear();
    botonFijo(fixture).click();
    await fixture.whenStable();
    await esperar(0);
    expect(open).toHaveBeenCalledTimes(1);
    expect(abrirSnack).not.toHaveBeenCalled();
  });

  it('tras destruirlo ya no reacciona al ratón', async () => {
    const fixture = await crear();
    fixture.destroy();
    const el = artefacto('<div data-ask="a"></div>');
    expect(() => pasarRaton(el)).not.toThrow();
  });
});
