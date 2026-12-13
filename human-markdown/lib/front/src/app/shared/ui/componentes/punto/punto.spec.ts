import { TestBed } from '@angular/core/testing';

import { Punto } from './punto';

describe('Punto', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Punto] }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Punto);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const punto = (f: { nativeElement: unknown }) => (f.nativeElement as HTMLElement).querySelector('.c-punto')!;

  it('se crea', async () => {
    const fixture = await crear({ tono: 'exito' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('es decorativo (aria-hidden) sin titulo', async () => {
    const el = punto(await crear());
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.hasAttribute('role')).toBe(false);
    expect(el.hasAttribute('aria-label')).toBe(false);
    expect(el.hasAttribute('title')).toBe(false);
  });

  it('con titulo es una imagen con nombre y sin aria-hidden', async () => {
    const el = punto(await crear({ titulo: 'Pendiente' }));
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('Pendiente');
    expect(el.getAttribute('title')).toBe('Pendiente');
    expect(el.hasAttribute('aria-hidden')).toBe(false);
  });

  it('usa el tono neutro por defecto y sin modificadores', async () => {
    const el = punto(await crear());
    expect(el.classList.contains('c-punto--neutro')).toBe(true);
    expect(el.classList.contains('c-punto--pequeno')).toBe(false);
    expect(el.classList.contains('c-punto--halo')).toBe(false);
    expect(el.classList.contains('c-punto--cuadrado')).toBe(false);
  });

  it('pone la clase del tono', async () => {
    const el = punto(await crear({ tono: 'exito' }));
    expect(el.classList.contains('c-punto--exito')).toBe(true);
    expect(el.classList.contains('c-punto--neutro')).toBe(false);
  });

  it('pone las clases de tamaño, halo y forma', async () => {
    const el = punto(await crear({ tamano: 'pequeno', halo: true, forma: 'cuadrado' }));
    expect(el.classList.contains('c-punto--pequeno')).toBe(true);
    expect(el.classList.contains('c-punto--halo')).toBe(true);
    expect(el.classList.contains('c-punto--cuadrado')).toBe(true);
  });
});
