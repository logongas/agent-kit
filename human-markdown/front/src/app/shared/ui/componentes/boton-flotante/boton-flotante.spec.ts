import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { BotonFlotante } from './boton-flotante';

@Component({
  imports: [BotonFlotante],
  template: '<mlt-boton-flotante etiqueta="Robot" (click)="clics = clics + 1">🤖</mlt-boton-flotante>',
})
class HostPrueba {
  clics = 0;
}

describe('BotonFlotante', () => {
  async function crear(entradas: Record<string, unknown> = { etiqueta: 'Preguntar' }) {
    await TestBed.configureTestingModule({ imports: [BotonFlotante] }).compileComponents();
    const fixture = TestBed.createComponent(BotonFlotante);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    return { fixture, raiz, boton: raiz.querySelector('button')! };
  }

  it('se crea', async () => {
    const { fixture } = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('aria-label y title son la etiqueta; es type=button', async () => {
    const { boton } = await crear({ etiqueta: 'Preguntar' });
    expect(boton.getAttribute('aria-label')).toBe('Preguntar');
    expect(boton.title).toBe('Preguntar');
    expect(boton.type).toBe('button');
    expect(boton.classList).toContain('c-boton-flotante');
  });

  it('con icono pinta mat-icon', async () => {
    const { boton } = await crear({ etiqueta: 'x', icono: 'smart_toy' });
    expect(boton.querySelector('mat-icon')?.textContent).toBe('smart_toy');
  });

  it('sin icono proyecta el contenido y no hay mat-icon', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const boton = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    expect(boton.textContent).toContain('🤖');
    expect(boton.querySelector('mat-icon')).toBeNull();
  });

  it('el click del host llega a quien lo escucha', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();
    expect(fixture.componentInstance.clics).toBe(1);
  });

  it('por defecto no es fija, ni pequeña, ni activa, ni está deshabilitada', async () => {
    const { boton } = await crear();
    expect(boton.classList).not.toContain('c-boton-flotante--fija');
    expect(boton.classList).not.toContain('c-boton-flotante--pequeno');
    expect(boton.classList).not.toContain('c-boton-flotante--activo');
    expect(boton.disabled).toBe(false);
    expect(boton.hasAttribute('data-ask')).toBe(false);
  });

  it('posicion fija, tamano pequeno y activo ponen sus clases', async () => {
    const { boton } = await crear({ etiqueta: 'x', posicion: 'fija', tamano: 'pequeno', activo: true });
    expect(boton.classList).toContain('c-boton-flotante--fija');
    expect(boton.classList).toContain('c-boton-flotante--pequeno');
    expect(boton.classList).toContain('c-boton-flotante--activo');
    expect(boton.getAttribute('aria-pressed')).toBe('true');
  });

  it('con posicion fija lleva la clase de botón fijo y con en-linea no', async () => {
    const fija = await crear({ etiqueta: 'x', posicion: 'fija' });
    expect(fija.boton.classList).toContain('c-boton-flotante--fija');
    expect(fija.boton.classList).not.toContain('c-boton-flotante--pequeno');
    TestBed.resetTestingModule();
    const enLinea = await crear({ etiqueta: 'x', posicion: 'en-linea' });
    expect(enLinea.boton.classList).not.toContain('c-boton-flotante--fija');
  });

  it('deshabilitado desactiva el botón', async () => {
    const { boton } = await crear({ etiqueta: 'x', deshabilitado: true });
    expect(boton.disabled).toBe(true);
  });

  it('ask se vuelca en data-ask', async () => {
    const { boton } = await crear({ etiqueta: 'x', ask: 'Robot del agente' });
    expect(boton.getAttribute('data-ask')).toBe('Robot del agente');
  });
});
