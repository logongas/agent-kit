import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { EstadoRevision, RevisionService } from '../../../core/revision/revision.service';
import { RevisionCheck } from './revision-check';

describe('RevisionCheck', () => {
  const existe = signal(true);
  const estado = signal<EstadoRevision | null>('no');
  const progreso = signal({ hechos: 7, total: 9 });
  const toggle = vi.fn();
  const revisionFalsa = {
    has: () => existe(),
    estado: () => estado(),
    que: (k: string) => `el artefacto ${k}`,
    fecha: () => '2026-12-01',
    progreso: () => progreso(),
    toggle: (k: string) => toggle(k),
  };

  beforeEach(async () => {
    existe.set(true);
    estado.set('no');
    progreso.set({ hechos: 7, total: 9 });
    toggle.mockReset();
    await TestBed.configureTestingModule({
      imports: [RevisionCheck],
      providers: [{ provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(RevisionCheck);
    fixture.componentRef.setInput('clave', 'R-01');
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const boton = (f: { nativeElement: unknown }) => raiz(f).querySelector('button')!;

  it('se crea', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el host lleva la clase c-revision-check y pinta un mlt-check', async () => {
    const fixture = await crear();
    expect(raiz(fixture).classList.contains('c-revision-check')).toBe(true);
    expect(raiz(fixture).querySelector('mlt-check')).not.toBeNull();
  });

  it('no tiene un button propio fuera de mlt-check', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelectorAll('button').length).toBe(1);
    expect(raiz(fixture).querySelector('mlt-check button')).not.toBeNull();
  });

  it('refleja el estado no', async () => {
    const el = boton(await crear());
    expect(el.getAttribute('aria-checked')).toBe('false');
    expect(el.getAttribute('title')).toBe('Marcar como revisado: el artefacto R-01');
  });

  it('refleja el estado ok con su título', async () => {
    estado.set('ok');
    const el = boton(await crear());
    expect(el.getAttribute('aria-checked')).toBe('true');
    expect(el.textContent!.trim()).toBe('✓');
    expect(el.getAttribute('title')).toBe('✅ Revisado el 2026-12-01: el artefacto R-01');
  });

  it('refleja el estado cambio con su título', async () => {
    estado.set('cambio');
    const el = boton(await crear());
    expect(el.getAttribute('aria-checked')).toBe('mixed');
    expect(el.textContent!.trim()).toBe('!');
    expect(el.getAttribute('title')).toBe(
      '⚠️ Ha cambiado desde que lo revisaste (2026-12-01). Revisa de nuevo: el artefacto R-01',
    );
  });

  it('un estado null del servicio se trata como no', async () => {
    estado.set(null);
    expect(boton(await crear()).getAttribute('aria-checked')).toBe('false');
  });

  it('al pulsar llama a toggle con la clave', async () => {
    const fixture = await crear();
    boton(fixture).click();
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveBeenCalledWith('R-01');
  });

  it('al pulsar hace preventDefault y stopPropagation', async () => {
    const fixture = await crear();
    document.body.appendChild(raiz(fixture));
    const enBody = vi.fn();
    document.body.addEventListener('click', enBody);
    const evento = new MouseEvent('click', { bubbles: true, cancelable: true });
    boton(fixture).dispatchEvent(evento);
    document.body.removeEventListener('click', enBody);
    raiz(fixture).remove();
    expect(evento.defaultPrevented).toBe(true);
    expect(enBody).not.toHaveBeenCalled();
  });

  it('el host se oculta si la clave no existe en la spec', async () => {
    existe.set(false);
    const fixture = await crear();
    expect(raiz(fixture).hidden).toBe(true);
  });

  it('el host no está oculto si la clave existe', async () => {
    const fixture = await crear();
    expect(raiz(fixture).hidden).toBe(false);
  });

  it('con artefactos dentro (total > 1) pinta el progreso al lado', async () => {
    const fixture = await crear();
    const progresoEl = raiz(fixture).querySelector('mlt-check mlt-revision-progreso');
    expect(progresoEl).not.toBeNull();
    expect(progresoEl!.textContent!.trim()).toBe('7/9');
  });

  it('sin artefactos dentro (total 1) no pinta el progreso', async () => {
    progreso.set({ hechos: 0, total: 1 });
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mlt-revision-progreso')).toBeNull();
  });

  it('sinTotal oculta el progreso aunque haya artefactos dentro', async () => {
    const fixture = await crear({ sinTotal: true });
    expect(raiz(fixture).querySelector('mlt-revision-progreso')).toBeNull();
  });
});
