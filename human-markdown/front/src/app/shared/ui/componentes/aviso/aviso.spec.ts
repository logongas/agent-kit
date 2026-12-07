import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Tono } from '../../tono';
import { Aviso } from './aviso';

@Component({ imports: [Aviso], template: '<mlt-aviso>Cuidado</mlt-aviso>' })
class HostPrueba {}

describe('Aviso', () => {
  async function crear(tono?: Tono) {
    await TestBed.configureTestingModule({ imports: [Aviso] }).compileComponents();
    const fixture = TestBed.createComponent(Aviso);
    if (tono) {
      fixture.componentRef.setInput('tono', tono);
    }
    await fixture.whenStable();
    return { fixture, p: (fixture.nativeElement as HTMLElement).querySelector('p')! };
  }

  it('se crea', async () => {
    const { fixture } = await crear('aviso');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('por defecto tiene tono aviso y no es una alerta', async () => {
    const { p } = await crear();
    expect(p.classList).toContain('c-aviso');
    expect(p.classList).toContain('c-aviso--aviso');
    expect(p.hasAttribute('role')).toBe(false);
  });

  it('lleva la clase del tono', async () => {
    const { p } = await crear('exito');
    expect(p.classList).toContain('c-aviso--exito');
    expect(p.classList).not.toContain('c-aviso--aviso');
  });

  it('role="alert" solo con tono peligro', async () => {
    const peligro = await crear('peligro');
    expect(peligro.p.getAttribute('role')).toBe('alert');
    for (const tono of ['neutro', 'acento', 'exito', 'aviso', 'oscuro'] as Tono[]) {
      TestBed.resetTestingModule();
      const otro = await crear(tono);
      expect(otro.p.hasAttribute('role')).toBe(false);
    }
  });

  it('proyecta el contenido', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('p')?.textContent).toBe('Cuidado');
  });
});
