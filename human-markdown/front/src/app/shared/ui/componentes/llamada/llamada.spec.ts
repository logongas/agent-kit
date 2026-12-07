import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Llamada } from './llamada';

@Component({
  imports: [Llamada],
  template: `<mlt-llamada [cita]="cita" [prefijo]="prefijo" tono="peligro"><b class="dentro">Importe inválido</b></mlt-llamada>`,
})
class HostLlamada {
  cita = false;
  prefijo: string | undefined = undefined;
}

describe('Llamada', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Llamada, HostLlamada] }).compileComponents();
  });

  async function crearHost(cita: boolean, prefijo?: string) {
    const fixture = TestBed.createComponent(HostLlamada);
    fixture.componentInstance.cita = cita;
    fixture.componentInstance.prefijo = prefijo;
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Llamada);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  it('se crea', async () => {
    const fixture = await crear({ tono: 'aviso' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('es una nota (role=note) con tono neutro por defecto y sin modificadores', async () => {
    const llamada = ((await crear()).nativeElement as HTMLElement).querySelector('.c-llamada')!;
    expect(llamada.getAttribute('role')).toBe('note');
    expect(llamada.classList.contains('c-llamada--neutro')).toBe(true);
    for (const m of ['cita', 'mono', 'discontinua']) {
      expect(llamada.classList.contains(`c-llamada--${m}`)).toBe(false);
    }
  });

  it('pone la clase del tono', async () => {
    const llamada = ((await crear({ tono: 'peligro' })).nativeElement as HTMLElement).querySelector('.c-llamada')!;
    expect(llamada.classList.contains('c-llamada--peligro')).toBe(true);
    expect(llamada.classList.contains('c-llamada--neutro')).toBe(false);
  });

  it('pone las clases cita, mono y discontinua', async () => {
    const llamada = ((await crear({ cita: true, mono: true, discontinua: true })).nativeElement as HTMLElement).querySelector('.c-llamada')!;
    for (const m of ['cita', 'mono', 'discontinua']) {
      expect(llamada.classList.contains(`c-llamada--${m}`)).toBe(true);
    }
  });

  it('sin cita ni prefijo solo pinta el contenido proyectado', async () => {
    const el = await crearHost(false);
    expect(el.querySelector('.c-llamada__comilla')).toBeNull();
    expect(el.querySelector('.c-llamada__prefijo')).toBeNull();
    expect(el.querySelector('.c-llamada .dentro')!.textContent).toBe('Importe inválido');
  });

  it('con cita rodea el contenido de comillas «»', async () => {
    const el = await crearHost(true);
    const comillas = el.querySelectorAll('.c-llamada__comilla');
    expect(comillas.length).toBe(2);
    expect(comillas[0].textContent).toBe('«');
    expect(comillas[1].textContent).toBe('»');
    const llamada = el.querySelector('.c-llamada')!;
    expect(llamada.textContent!.replace(/\s+/g, '')).toBe('«Importeinválido»');
    expect(comillas[0].compareDocumentPosition(el.querySelector('.dentro')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(comillas[1].compareDocumentPosition(el.querySelector('.dentro')!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it('con prefijo lo antepone al contenido', async () => {
    const el = await crearHost(false, 'Si no:');
    const prefijo = el.querySelector('.c-llamada__prefijo')!;
    expect(prefijo.textContent!.trim()).toBe('Si no:');
    expect(prefijo.compareDocumentPosition(el.querySelector('.dentro')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('con prefijo y cita: prefijo, comillas y contenido', async () => {
    const el = await crearHost(true, 'Si no:');
    expect(el.querySelector('.c-llamada')!.textContent!.replace(/\s+/g, '')).toBe('Sino:«Importeinválido»');
  });
});
