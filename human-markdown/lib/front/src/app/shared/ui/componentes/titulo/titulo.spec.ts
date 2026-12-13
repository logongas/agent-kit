import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Titulo } from './titulo';

@Component({
  imports: [Titulo],
  template: '<mlt-titulo titulo="T" descripcion="Desc "><b class="extra">extra</b></mlt-titulo>',
})
class HostPrueba {}

describe('Titulo', () => {
  async function crear(entradas: Record<string, unknown>) {
    await TestBed.configureTestingModule({ imports: [Titulo] }).compileComponents();
    const fixture = TestBed.createComponent(Titulo);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return { fixture, raiz: fixture.nativeElement as HTMLElement };
  }

  it('se crea', async () => {
    const { fixture } = await crear({ titulo: 'Hola' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('por defecto pinta h2 con el título', async () => {
    const { raiz } = await crear({ titulo: 'Hola' });
    expect(raiz.querySelector('h2')?.textContent).toContain('Hola');
    expect(raiz.querySelector('h1')).toBeNull();
    expect(raiz.querySelector('.c-titulo')?.classList).toContain('c-titulo--nivel-2');
  });

  it('con nivel 1 pinta h1', async () => {
    const { raiz } = await crear({ titulo: 'Hola', nivel: 1 });
    expect(raiz.querySelector('h1')?.textContent).toContain('Hola');
    expect(raiz.querySelector('h2')).toBeNull();
    expect(raiz.querySelector('.c-titulo')?.classList).toContain('c-titulo--nivel-1');
  });

  it('pinta el icono si hay (en h1 y en h2)', async () => {
    const a = await crear({ titulo: 'Hola', icono: 'home' });
    expect(a.raiz.querySelector('h2 mat-icon')?.textContent).toBe('home');
    TestBed.resetTestingModule();
    const b = await crear({ titulo: 'Hola', nivel: 1, icono: 'home' });
    expect(b.raiz.querySelector('h1 mat-icon')?.textContent).toBe('home');
  });

  it('sin icono no hay mat-icon', async () => {
    const { raiz } = await crear({ titulo: 'Hola' });
    expect(raiz.querySelector('mat-icon')).toBeNull();
  });

  it('con descripción la pinta en el subtítulo; sin ella el subtítulo está vacío', async () => {
    const a = await crear({ titulo: 'Hola', descripcion: 'Un texto' });
    expect(a.raiz.querySelector('.c-titulo__subtitulo')?.textContent).toBe('Un texto');
    TestBed.resetTestingModule();
    const b = await crear({ titulo: 'Hola' });
    expect(b.raiz.querySelector('.c-titulo__subtitulo')?.textContent?.trim()).toBe('');
  });

  it('sin descripción ni contenido proyectado el subtítulo no tiene texto ni elementos (el CSS lo oculta con :empty)', async () => {
    const sin = await crear({ titulo: 'Hola' });
    const vacio = sin.raiz.querySelector('.c-titulo__subtitulo')!;
    expect(vacio.textContent).toBe('');
    expect(vacio.children.length).toBe(0);
    TestBed.resetTestingModule();
    const con = await crear({ titulo: 'Hola', descripcion: 'Un texto' });
    expect(con.raiz.querySelector('.c-titulo__subtitulo')?.textContent).not.toBe('');
  });

  it('proyecta contenido en el subtítulo, detrás de la descripción', async () => {
    await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
    const fixture = TestBed.createComponent(HostPrueba);
    await fixture.whenStable();
    const subtitulo = (fixture.nativeElement as HTMLElement).querySelector('.c-titulo__subtitulo')!;
    expect(subtitulo.querySelector('.extra')?.textContent).toBe('extra');
    expect(subtitulo.textContent).toContain('Desc');
  });

  describe('data-ask', () => {
    it('por defecto es título «<titulo>»', async () => {
      const { raiz } = await crear({ titulo: 'Cuentas' });
      expect(raiz.getAttribute('data-ask')).toBe('título «Cuentas»');
    });

    it('con un título de 60 caracteres no se recorta', async () => {
      const sesenta = 'a'.repeat(60);
      const { raiz } = await crear({ titulo: sesenta });
      expect(raiz.getAttribute('data-ask')).toBe(`título «${sesenta}»`);
    });

    it('un título largo se recorta a 60 caracteres con «…»', async () => {
      const { raiz } = await crear({ titulo: 'b'.repeat(80) });
      expect(raiz.getAttribute('data-ask')).toBe(`título «${'b'.repeat(59)}…»`);
    });

    it('un ask explícito sustituye al automático', async () => {
      const { raiz } = await crear({ titulo: 'Cuentas', ask: 'cabecera de la página' });
      expect(raiz.getAttribute('data-ask')).toBe('cabecera de la página');
    });

    it('un ask vacío quita el atributo', async () => {
      const { raiz } = await crear({ titulo: 'Cuentas', ask: '' });
      expect(raiz.hasAttribute('data-ask')).toBe(false);
    });

    it('sigue al título si cambia', async () => {
      const { fixture, raiz } = await crear({ titulo: 'Uno' });
      fixture.componentRef.setInput('titulo', 'Dos');
      await fixture.whenStable();
      expect(raiz.getAttribute('data-ask')).toBe('título «Dos»');
    });

    it('en el host proyectado también lleva data-ask', async () => {
      await TestBed.configureTestingModule({ imports: [HostPrueba] }).compileComponents();
      const fixture = TestBed.createComponent(HostPrueba);
      await fixture.whenStable();
      expect((fixture.nativeElement as HTMLElement).querySelector('mlt-titulo')!.getAttribute('data-ask')).toBe('título «T»');
    });
  });
});
