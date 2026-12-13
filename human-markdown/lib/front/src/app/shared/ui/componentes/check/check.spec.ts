import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Check, EstadoCheck } from './check';

@Component({
  imports: [Check],
  template: `<mlt-check [estado]="estado" (alternado)="eventos.push($event)"><i class="proyectado">7/9</i></mlt-check>`,
})
class HostCheck {
  estado: EstadoCheck = 'no';
  eventos: MouseEvent[] = [];
}

describe('Check', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Check, HostCheck] }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Check);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const boton = (f: { nativeElement: unknown }) => (f.nativeElement as HTMLElement).querySelector('button')!;

  it('se crea', async () => {
    const fixture = await crear({ estado: 'ok' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('estado no: sin símbolo, aria-checked false y sin clases de estado', async () => {
    const el = boton(await crear({ estado: 'no' }));
    expect(el.textContent!.trim()).toBe('');
    expect(el.getAttribute('aria-checked')).toBe('false');
    expect(el.getAttribute('role')).toBe('checkbox');
    expect(el.classList.contains('c-check__boton')).toBe(true);
    expect(el.classList.contains('c-check__boton--ok')).toBe(false);
    expect(el.classList.contains('c-check__boton--cambio')).toBe(false);
  });

  it('estado por defecto es no', async () => {
    const el = boton(await crear());
    expect(el.getAttribute('aria-checked')).toBe('false');
    expect(el.textContent!.trim()).toBe('');
  });

  it('estado ok: ✓, aria-checked true y clase ok', async () => {
    const el = boton(await crear({ estado: 'ok' }));
    expect(el.textContent!.trim()).toBe('✓');
    expect(el.getAttribute('aria-checked')).toBe('true');
    expect(el.classList.contains('c-check__boton--ok')).toBe(true);
    expect(el.classList.contains('c-check__boton--cambio')).toBe(false);
  });

  it('estado cambio: !, aria-checked mixed y clase cambio', async () => {
    const el = boton(await crear({ estado: 'cambio' }));
    expect(el.textContent!.trim()).toBe('!');
    expect(el.getAttribute('aria-checked')).toBe('mixed');
    expect(el.classList.contains('c-check__boton--cambio')).toBe(true);
    expect(el.classList.contains('c-check__boton--ok')).toBe(false);
  });

  it('titulo se vuelca en aria-label y title; ask en data-ask', async () => {
    const el = boton(await crear({ titulo: 'Marcar', ask: 'p' }));
    expect(el.getAttribute('aria-label')).toBe('Marcar');
    expect(el.getAttribute('title')).toBe('Marcar');
    expect(el.getAttribute('data-ask')).toBe('p');
  });

  it('emite alternado con el evento al pulsar', async () => {
    const fixture = await crear();
    const emitidos: MouseEvent[] = [];
    fixture.componentInstance.alternado.subscribe((e) => emitidos.push(e));
    boton(fixture).click();
    expect(emitidos.length).toBe(1);
    expect(emitidos[0]).toBeInstanceOf(MouseEvent);
  });

  it('no emite alternado si está deshabilitado', async () => {
    const fixture = await crear({ deshabilitado: true });
    const emitir = vi.fn();
    fixture.componentInstance.alternado.subscribe(emitir);
    boton(fixture).click();
    expect(boton(fixture).disabled).toBe(true);
    expect(emitir).not.toHaveBeenCalled();
  });

  it('no emite alternado si es automático y pone su clase', async () => {
    const fixture = await crear({ automatico: true });
    const emitir = vi.fn();
    fixture.componentInstance.alternado.subscribe(emitir);
    boton(fixture).click();
    expect(boton(fixture).disabled).toBe(true);
    expect(emitir).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).querySelector('.c-check')!.classList.contains('c-check--automatico')).toBe(true);
  });

  it('no ejecuta pulsar directamente si está deshabilitado (aunque se salte el disabled del botón)', async () => {
    const fixture = await crear({ deshabilitado: true });
    const emitir = vi.fn();
    fixture.componentInstance.alternado.subscribe(emitir);
    boton(fixture).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(emitir).not.toHaveBeenCalled();
  });

  it('no hace preventDefault ni stopPropagation', async () => {
    const fixture = await crear();
    const evento = new MouseEvent('click', { bubbles: true, cancelable: true });
    const enHost = vi.fn();
    (fixture.nativeElement as HTMLElement).addEventListener('click', enHost);
    boton(fixture).dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(false);
    expect(enHost).toHaveBeenCalledTimes(1);
  });

  it('proyecta el contenido al lado del botón', async () => {
    const fixture = TestBed.createComponent(HostCheck);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const proyectado = el.querySelector('.c-check .proyectado');
    expect(proyectado).not.toBeNull();
    expect(proyectado!.textContent).toBe('7/9');
    expect(el.querySelector('button')!.contains(proyectado)).toBe(false);
  });

  it('el host recibe los eventos y reacciona al cambio de estado', async () => {
    const fixture = TestBed.createComponent(HostCheck);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    el.querySelector('button')!.click();
    expect(fixture.componentInstance.eventos.length).toBe(1);

    fixture.componentInstance.estado = 'ok';
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();
    expect(el.querySelector('button')!.getAttribute('aria-checked')).toBe('true');
  });
});
