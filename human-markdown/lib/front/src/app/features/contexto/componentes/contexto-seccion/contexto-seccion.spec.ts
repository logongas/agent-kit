import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { ContextoSeccion } from './contexto-seccion';

describe('ContextoSeccion', () => {
  const toggle = vi.fn();
  const revisionFalsa = {
    has: () => true,
    estado: () => 'no',
    que: (k: string) => `el artefacto ${k}`,
    fecha: () => '',
    progreso: () => ({ hechos: 0, total: 1 }),
    toggle: (k: string) => toggle(k),
  };

  beforeEach(async () => {
    toggle.mockReset();
    await TestBed.configureTestingModule({
      imports: [ContextoSeccion],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(ContextoSeccion);
    const base = {
      titulo: 'Qué es',
      clave: 'seccion:Resumen',
      parrafos: ['Primer párrafo.', 'Segundo con R-01.'],
      ask: 'sección «Qué es»',
      ...entradas,
    };
    for (const [clave, valor] of Object.entries(base)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta una tarjeta con el título', async () => {
    const el = raiz(await crear());
    const tarjeta = el.querySelector('mlt-tarjeta')!;
    expect(tarjeta).not.toBeNull();
    expect(tarjeta.classList.contains('c-contexto-seccion')).toBe(true);
    expect(tarjeta.querySelector('.c-tarjeta__titulo')!.textContent!.trim()).toBe('Qué es');
  });

  it('pinta un mlt-texto por párrafo', async () => {
    const el = raiz(await crear());
    const textos = el.querySelectorAll('mlt-texto');
    expect(textos.length).toBe(2);
    expect(textos[0].textContent).toContain('Primer párrafo.');
    expect(textos[1].textContent).toContain('Segundo con');
  });

  it('las referencias de un párrafo salen como mlt-ref', async () => {
    const el = raiz(await crear());
    expect(el.querySelector('mlt-texto mlt-ref [data-ref]')!.getAttribute('data-ref')).toBe('R-01');
  });

  it('sin párrafos pinta la nota «Sin texto.»', async () => {
    const el = raiz(await crear({ parrafos: [] }));
    expect(el.querySelector('mlt-texto')).toBeNull();
    expect(el.querySelector('mlt-nota')!.textContent).toContain('Sin texto.');
  });

  it('con párrafos no pinta la nota', async () => {
    expect(raiz(await crear()).querySelector('mlt-nota')).toBeNull();
  });

  it('pone el data-ask en el DOM', async () => {
    const el = raiz(await crear());
    expect(el.querySelector('[data-ask]')!.getAttribute('data-ask')).toBe('sección «Qué es»');
  });

  it('pinta el check de revisión en la cabecera con la clave y lo pulsa', async () => {
    const el = raiz(await crear({ clave: 'seccion:Problema' }));
    const boton = el.querySelector('mlt-revision-check button')!;
    expect(boton).not.toBeNull();
    expect(boton.getAttribute('title')).toContain('el artefacto seccion:Problema');
    boton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(toggle).toHaveBeenCalledWith('seccion:Problema');
  });

  it('por defecto no es dolor: sin borde y tono neutro', async () => {
    const card = raiz(await crear()).querySelector('mat-card')!;
    expect(card.classList.contains('c-tarjeta--neutro')).toBe(true);
    expect(card.classList.contains('c-tarjeta--borde-izquierdo')).toBe(false);
  });

  it('dolor pone el borde izquierdo y conserva el tono neutro (sin rojo, como el prototipo)', async () => {
    const card = raiz(await crear({ dolor: true })).querySelector('mat-card')!;
    expect(card.classList.contains('c-tarjeta--neutro')).toBe(true);
    expect(card.classList.contains('c-tarjeta--peligro')).toBe(false);
    expect(card.classList.contains('c-tarjeta--borde-izquierdo')).toBe(true);
  });

  it('destacado pone los textos destacados', async () => {
    const con = raiz(await crear({ destacado: true }));
    expect(con.querySelectorAll('p.c-texto--destacado').length).toBe(2);
  });

  it('sin destacado los textos son normales', async () => {
    const sin = raiz(await crear());
    expect(sin.querySelectorAll('p.c-texto').length).toBe(2);
    expect(sin.querySelector('p.c-texto--destacado')).toBeNull();
  });
});
