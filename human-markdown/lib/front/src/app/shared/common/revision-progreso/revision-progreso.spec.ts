import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { RevisionService } from '../../../core/revision/revision.service';
import { RevisionProgreso } from './revision-progreso';

describe('RevisionProgreso', () => {
  const progreso = signal({ hechos: 3, total: 12 });
  const llamadas: (string | string[])[] = [];
  const revisionFalsa = {
    progreso: (claves: string | string[]) => {
      llamadas.push(claves);
      return progreso();
    },
  };

  beforeEach(async () => {
    progreso.set({ hechos: 3, total: 12 });
    llamadas.length = 0;
    await TestBed.configureTestingModule({
      imports: [RevisionProgreso],
      providers: [{ provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(claves: string | string[] = ['R-01']) {
    const fixture = TestBed.createComponent(RevisionProgreso);
    fixture.componentRef.setInput('claves', claves);
    await fixture.whenStable();
    return fixture;
  }

  const contador = (f: { nativeElement: unknown }) => (f.nativeElement as HTMLElement).querySelector('.c-contador')!;

  it('se crea', async () => {
    const fixture = await crear(['R-01']);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta hechos/total en un mlt-contador', async () => {
    const fixture = await crear();
    expect((fixture.nativeElement as HTMLElement).querySelector('mlt-contador')).not.toBeNull();
    expect(contador(fixture).textContent!.trim()).toBe('3/12');
  });

  it('pasa las claves al servicio', async () => {
    await crear(['R-01', 'R-02']);
    expect(llamadas).toContainEqual(['R-01', 'R-02']);
    await crear('VAL-01');
    expect(llamadas).toContain('VAL-01');
  });

  it('usa el tono neutro mientras falte algo y el título con el progreso', async () => {
    const fixture = await crear();
    const el = contador(fixture);
    expect(el.classList.contains('c-contador--neutro')).toBe(true);
    expect(el.classList.contains('c-contador--exito')).toBe(false);
    expect(el.getAttribute('title')).toBe('Revisado 3 de 12 (esto y lo que tiene dentro)');
  });

  it('usa el tono exito y «Todo revisado» cuando están todos hechos', async () => {
    progreso.set({ hechos: 4, total: 4 });
    const fixture = await crear();
    const el = contador(fixture);
    expect(el.textContent!.trim()).toBe('4/4');
    expect(el.classList.contains('c-contador--exito')).toBe(true);
    expect(el.classList.contains('c-contador--neutro')).toBe(false);
    expect(el.getAttribute('title')).toBe('Todo revisado');
  });

  it('con 0/N sigue neutro', async () => {
    progreso.set({ hechos: 0, total: 5 });
    const fixture = await crear();
    expect(contador(fixture).textContent!.trim()).toBe('0/5');
    expect(contador(fixture).classList.contains('c-contador--exito')).toBe(false);
  });

  it('el host no está oculto si hay total', async () => {
    const fixture = await crear();
    expect((fixture.nativeElement as HTMLElement).hidden).toBe(false);
  });

  it('el host se oculta (hidden) si el total es 0', async () => {
    progreso.set({ hechos: 0, total: 0 });
    const fixture = await crear();
    expect((fixture.nativeElement as HTMLElement).hidden).toBe(true);
    expect((fixture.nativeElement as HTMLElement).hasAttribute('hidden')).toBe(true);
  });

  it('con total 0 no se considera hecho', async () => {
    progreso.set({ hechos: 0, total: 0 });
    const fixture = await crear();
    expect(contador(fixture).classList.contains('c-contador--exito')).toBe(false);
  });

  it('reacciona a los cambios del servicio', async () => {
    const fixture = await crear();
    progreso.set({ hechos: 12, total: 12 });
    await fixture.whenStable();
    expect(contador(fixture).textContent!.trim()).toBe('12/12');
    expect(contador(fixture).classList.contains('c-contador--exito')).toBe(true);
  });
});
