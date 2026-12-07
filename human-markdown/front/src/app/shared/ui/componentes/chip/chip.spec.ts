import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Chip } from './chip';

@Component({
  imports: [Chip],
  template: `<mlt-chip [pulsable]="true" (click)="pulsados = pulsados + 1">Texto</mlt-chip>`,
})
class HostPulsable {
  pulsados = 0;
}

@Component({
  imports: [Chip],
  template: `
    <mlt-chip class="suelto" mono pulsable invertido tachado>Suelto</mlt-chip>
    <mlt-chip class="enlazado" [mono]="true" [pulsable]="true" [invertido]="true" [tachado]="true">Enlazado</mlt-chip>
    <mlt-chip class="falso" [mono]="false" [pulsable]="false" [invertido]="false" [tachado]="false">Falso</mlt-chip>
  `,
})
class HostBooleanos {}

describe('Chip', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Chip, HostPulsable, HostBooleanos], providers: [provideRouter([])] }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Chip);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  it('se crea', async () => {
    const fixture = await crear({ tono: 'acento' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta un span por defecto', async () => {
    const fixture = await crear();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('span.c-chip')).not.toBeNull();
    expect(el.querySelector('a')).toBeNull();
    expect(el.querySelector('button')).toBeNull();
  });

  it('pinta un button con pulsable', async () => {
    const fixture = await crear({ pulsable: true });
    const el: HTMLElement = fixture.nativeElement;
    const boton = el.querySelector('button.c-chip');
    expect(boton).not.toBeNull();
    expect(boton!.getAttribute('type')).toBe('button');
    expect(el.querySelector('a')).toBeNull();
  });

  it('pinta un a con enlace', async () => {
    const fixture = await crear({ enlace: '/requisitos' });
    const el: HTMLElement = fixture.nativeElement;
    const a = el.querySelector('a.c-chip');
    expect(a).not.toBeNull();
    expect(a!.getAttribute('href')).toBe('/requisitos');
    expect(el.querySelector('button')).toBeNull();
  });

  it('con parametros el href lleva el queryParam', async () => {
    const fixture = await crear({ enlace: ['/diagramas-entidades', 'Núcleo'], parametros: { entidad: 'Cuenta' } });
    const a = (fixture.nativeElement as HTMLElement).querySelector('a.c-chip')!;
    expect(a.getAttribute('href')).toBe('/diagramas-entidades/N%C3%BAcleo?entidad=Cuenta');
  });

  it('con varios parametros los une con &', async () => {
    const fixture = await crear({ enlace: '/x', parametros: { a: '1', b: '2' } });
    expect((fixture.nativeElement as HTMLElement).querySelector('a.c-chip')!.getAttribute('href')).toBe('/x?a=1&b=2');
  });

  it('sin parametros el href no lleva «?»', async () => {
    const fixture = await crear({ enlace: ['/entidades', 'Cuenta'] });
    expect((fixture.nativeElement as HTMLElement).querySelector('a.c-chip')!.getAttribute('href')).not.toContain('?');
  });

  it('con parametros vacíos el href tampoco lleva «?»', async () => {
    const fixture = await crear({ enlace: '/x', parametros: {} });
    expect((fixture.nativeElement as HTMLElement).querySelector('a.c-chip')!.getAttribute('href')).toBe('/x');
  });

  it('parametros sin enlace no pinta a (sigue siendo un span)', async () => {
    const fixture = await crear({ parametros: { entidad: 'Cuenta' } });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('a')).toBeNull();
    expect(el.querySelector('span.c-chip')).not.toBeNull();
  });

  it('parametros con pulsable y sin enlace sigue siendo un button', async () => {
    const fixture = await crear({ pulsable: true, parametros: { entidad: 'Cuenta' } });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('a')).toBeNull();
    expect(el.querySelector('button.c-chip')).not.toBeNull();
  });

  it('el enlace tiene prioridad sobre pulsable', async () => {
    const fixture = await crear({ enlace: ['/entidades', 'movimiento'], pulsable: true });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('a.c-chip')!.getAttribute('href')).toBe('/entidades/movimiento');
    expect(el.querySelector('button')).toBeNull();
  });

  it('pone la clase del tono', async () => {
    const fixture = await crear({ tono: 'peligro' });
    const chip = (fixture.nativeElement as HTMLElement).querySelector('.c-chip')!;
    expect(chip.classList.contains('c-chip--peligro')).toBe(true);
    expect(chip.classList.contains('c-chip--neutro')).toBe(false);
  });

  it('usa el tono neutro por defecto y sin modificadores', async () => {
    const fixture = await crear();
    const chip = (fixture.nativeElement as HTMLElement).querySelector('.c-chip')!;
    expect(chip.classList.contains('c-chip--neutro')).toBe(true);
    for (const m of ['mono', 'pildora', 'pequeno', 'invertido', 'tachado']) {
      expect(chip.classList.contains(`c-chip--${m}`)).toBe(false);
    }
  });

  it('pone las clases de los modificadores', async () => {
    const fixture = await crear({ mono: true, forma: 'pildora', tamano: 'pequeno', invertido: true, tachado: true });
    const chip = (fixture.nativeElement as HTMLElement).querySelector('.c-chip')!;
    for (const m of ['mono', 'pildora', 'pequeno', 'invertido', 'tachado']) {
      expect(chip.classList.contains(`c-chip--${m}`)).toBe(true);
    }
  });

  it('pinta el icono final solo si se pide', async () => {
    const sin = await crear();
    expect((sin.nativeElement as HTMLElement).querySelector('mat-icon')).toBeNull();

    const con = await crear({ iconoFinal: 'arrow_forward' });
    const icono = (con.nativeElement as HTMLElement).querySelector('mat-icon');
    expect(icono).not.toBeNull();
    expect(icono!.textContent).toContain('arrow_forward');
  });

  it('vuelca titulo y ask en los atributos', async () => {
    const fixture = await crear({ titulo: 'Validación', ask: 'pregunta' });
    const chip = (fixture.nativeElement as HTMLElement).querySelector('.c-chip')!;
    expect(chip.getAttribute('title')).toBe('Validación');
    expect(chip.getAttribute('data-ask')).toBe('pregunta');
  });

  it('no pone title ni data-ask si no se piden', async () => {
    const fixture = await crear();
    const chip = (fixture.nativeElement as HTMLElement).querySelector('.c-chip')!;
    expect(chip.hasAttribute('title')).toBe(false);
    expect(chip.hasAttribute('data-ask')).toBe(false);
  });

  it('proyecta el contenido', async () => {
    const fixture = TestBed.createComponent(HostPulsable);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('button')!.textContent).toContain('Texto');
  });

  it('el click del button sube al host', async () => {
    const fixture = TestBed.createComponent(HostPulsable);
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();
    expect(fixture.componentInstance.pulsados).toBe(1);
  });

  describe('booleanos como atributo suelto', () => {
    async function host() {
      const fixture = TestBed.createComponent(HostBooleanos);
      await fixture.whenStable();
      return fixture.nativeElement as HTMLElement;
    }

    it('<mlt-chip mono pulsable> equivale a [mono]="true" [pulsable]="true"', async () => {
      const el = await host();
      const suelto = el.querySelector('.suelto button.c-chip')!;
      expect(suelto).not.toBeNull();
      for (const m of ['mono', 'invertido', 'tachado']) {
        expect(suelto.classList.contains(`c-chip--${m}`)).toBe(true);
      }
      const enlazado = el.querySelector('.enlazado button.c-chip')!;
      expect(suelto.className).toBe(enlazado.className);
    });

    it('con [x]="false" no se aplica ningún modificador y no es un button', async () => {
      const el = await host();
      expect(el.querySelector('.falso button')).toBeNull();
      const falso = el.querySelector('.falso span.c-chip')!;
      for (const m of ['mono', 'invertido', 'tachado']) {
        expect(falso.classList.contains(`c-chip--${m}`)).toBe(false);
      }
    });
  });
});
