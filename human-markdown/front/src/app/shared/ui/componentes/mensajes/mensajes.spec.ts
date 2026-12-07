import { TestBed } from '@angular/core/testing';

import { Mensajes } from './mensajes';

describe('Mensajes', () => {
  async function crear(mensajes?: string[]) {
    await TestBed.configureTestingModule({ imports: [Mensajes] }).compileComponents();
    const fixture = TestBed.createComponent(Mensajes);
    if (mensajes) {
      fixture.componentRef.setInput('mensajes', mensajes);
    }
    await fixture.whenStable();
    return { fixture, raiz: fixture.nativeElement as HTMLElement };
  }

  it('se crea', async () => {
    const { fixture } = await crear(['Error']);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('sin mensajes no pinta nada', async () => {
    const { raiz } = await crear();
    expect(raiz.querySelector('ul')).toBeNull();
    TestBed.resetTestingModule();
    const vacio = await crear([]);
    expect(vacio.raiz.querySelector('ul')).toBeNull();
  });

  it('con mensajes pinta un ul role=alert con un li por mensaje', async () => {
    const { raiz } = await crear(['Uno', 'Dos']);
    const ul = raiz.querySelector('ul.c-mensajes')!;
    expect(ul.getAttribute('role')).toBe('alert');
    const items = Array.from(ul.querySelectorAll('li.c-mensajes__item'));
    expect(items.map((i) => i.textContent)).toEqual(['Uno', 'Dos']);
  });

  it('admite mensajes repetidos', async () => {
    const { raiz } = await crear(['Igual', 'Igual']);
    expect(raiz.querySelectorAll('li').length).toBe(2);
  });

  it('se actualiza al cambiar los mensajes', async () => {
    const { fixture, raiz } = await crear(['Uno']);
    fixture.componentRef.setInput('mensajes', []);
    await fixture.whenStable();
    expect(raiz.querySelector('ul')).toBeNull();
  });
});
