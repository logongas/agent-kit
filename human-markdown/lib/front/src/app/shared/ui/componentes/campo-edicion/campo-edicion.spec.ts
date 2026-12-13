import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { CampoEdicion } from './campo-edicion';

@Component({
  imports: [CampoEdicion],
  template: '<mlt-campo-edicion etiqueta="Nota" tipo="area" [(valor)]="valor" (enviar)="envios = envios + 1" />',
})
class HostPrueba {
  readonly valor = signal('inicial');
  envios = 0;
}

describe('CampoEdicion', () => {
  async function crear(entradas: Record<string, unknown> = { etiqueta: 'Nombre' }) {
    await TestBed.configureTestingModule({ imports: [CampoEdicion] }).compileComponents();
    const fixture = TestBed.createComponent(CampoEdicion);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      raiz,
      area: () => raiz.querySelector<HTMLTextAreaElement>('textarea'),
      texto: () => raiz.querySelector<HTMLInputElement>('input'),
    };
  }

  function escribir(el: HTMLInputElement | HTMLTextAreaElement, valor: string) {
    el.value = valor;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function teclear(el: HTMLElement, init: KeyboardEventInit) {
    const evento = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(evento);
    return evento;
  }

  it('se crea', async () => {
    const { fixture } = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta la etiqueta', async () => {
    const { raiz } = await crear({ etiqueta: 'Mi etiqueta' });
    expect(raiz.querySelector('mat-label')?.textContent).toContain('Mi etiqueta');
  });

  it('tipo texto pinta un input y no un textarea', async () => {
    const { area, texto } = await crear();
    expect(texto()).toBeTruthy();
    expect(area()).toBeNull();
  });

  it('tipo area pinta un textarea con filas', async () => {
    const { area, texto } = await crear({ etiqueta: 'x', tipo: 'area', filas: 5 });
    expect(area()).toBeTruthy();
    expect(area()!.rows).toBe(5);
    expect(texto()).toBeNull();
  });

  it('filas vale 3 por defecto', async () => {
    const { area } = await crear({ etiqueta: 'x', tipo: 'area' });
    expect(area()!.rows).toBe(3);
  });

  it('marcador es el placeholder', async () => {
    const { texto } = await crear({ etiqueta: 'x', marcador: 'Escribe…' });
    expect(texto()!.placeholder).toBe('Escribe…');
  });

  it('valor llega al control (de modelo a campo)', async () => {
    const { fixture, texto } = await crear({ etiqueta: 'x', valor: 'hola' });
    expect(texto()!.value).toBe('hola');
    fixture.componentRef.setInput('valor', 'adiós');
    await fixture.whenStable();
    expect(texto()!.value).toBe('adiós');
  });

  it('escribir actualiza el model valor (de campo a modelo), en texto y en área', async () => {
    const t = await crear();
    escribir(t.texto()!, 'abc');
    expect(t.fixture.componentInstance.valor()).toBe('abc');
    TestBed.resetTestingModule();
    const a = await crear({ etiqueta: 'x', tipo: 'area' });
    escribir(a.area()!, 'xyz');
    expect(a.fixture.componentInstance.valor()).toBe('xyz');
  });

  it('deshabilitado desactiva el control', async () => {
    const { texto } = await crear({ etiqueta: 'x', deshabilitado: true });
    expect(texto()!.disabled).toBe(true);
  });

  it('ask se vuelca en data-ask del mat-form-field', async () => {
    const { raiz } = await crear({ etiqueta: 'x', ask: 'Campo de nota' });
    expect(raiz.querySelector('mat-form-field')?.getAttribute('data-ask')).toBe('Campo de nota');
  });

  it('Ctrl+Enter en el área emite enviar y evita el salto de línea', async () => {
    const { fixture, area } = await crear({ etiqueta: 'x', tipo: 'area' });
    const enviar = vi.fn();
    fixture.componentInstance.enviar.subscribe(enviar);
    const evento = teclear(area()!, { key: 'Enter', ctrlKey: true });
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(evento.defaultPrevented).toBe(true);
  });

  it('Cmd+Enter en el área también emite enviar', async () => {
    const { fixture, area } = await crear({ etiqueta: 'x', tipo: 'area' });
    const enviar = vi.fn();
    fixture.componentInstance.enviar.subscribe(enviar);
    teclear(area()!, { key: 'Enter', metaKey: true });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it('Enter sin modificador, u otra tecla con Ctrl, no emiten', async () => {
    const { fixture, area } = await crear({ etiqueta: 'x', tipo: 'area' });
    const enviar = vi.fn();
    fixture.componentInstance.enviar.subscribe(enviar);
    teclear(area()!, { key: 'Enter' });
    teclear(area()!, { key: 'a', ctrlKey: true });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('con tipo texto, Ctrl+Enter no emite', async () => {
    const { fixture, texto } = await crear();
    const enviar = vi.fn();
    fixture.componentInstance.enviar.subscribe(enviar);
    teclear(texto()!, { key: 'Enter', ctrlKey: true });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('dentro de un host, el enlace bidireccional de valor y enviar funcionan', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const area = (fixture.nativeElement as HTMLElement).querySelector('textarea')!;
    expect(area.value).toBe('inicial');
    escribir(area, 'nuevo');
    expect(fixture.componentInstance.valor()).toBe('nuevo');
    teclear(area, { key: 'Enter', ctrlKey: true });
    expect(fixture.componentInstance.envios).toBe(1);
  });
});
