import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { Regla } from '../../../../core/spec/modelo';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { Validacion } from './validacion';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `la pieza ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

function regla(parcial: Partial<Regla>): Regla {
  return { id: 'VAL-01', tipo: 'VAL', texto: 'El saldo es suficiente', ejemplos: [], requisitos: [], raw: { id: 'VAL-01', texto: '' }, ...parcial };
}

describe('Validacion', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Validacion],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(r: Regla, entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Validacion);
    fixture.componentRef.setInput('artefacto', r);
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const bloqueDe = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-validacion')!;

  it('se crea, es un artefacto y por defecto es completo', async () => {
    const fixture = await crear(regla({}));
    expect(fixture.componentInstance).toBeInstanceOf(Artefacto);
    expect(fixture.componentInstance.estilo()).toBe('completo');
    expect(bloqueDe(fixture).classList.contains('c-validacion--resumido')).toBe(false);
  });

  it('el bloque completo lleva el id de la regla y su data-ask', async () => {
    const bloque = bloqueDe(await crear(regla({})));
    expect(bloque.getAttribute('id')).toBe('VAL-01');
    expect(bloque.getAttribute('data-ask')).toBe('validación VAL-01 «El saldo es suficiente»');
  });

  it('con sinId el bloque completo no lleva id, pero sí su data-ask', async () => {
    const bloque = bloqueDe(await crear(regla({}), { sinId: true }));
    expect(bloque.hasAttribute('id')).toBe(false);
    expect(bloque.hasAttribute('data-ask')).toBe(true);
  });

  it('pinta el check de revisión con la clave de la regla', async () => {
    const fixture = await crear(regla({}));
    expect(fixture.componentInstance.claveRevision()).toBe('VAL-01');
    expect(raiz(fixture).querySelectorAll('mlt-revision-check').length).toBe(1);
  });

  it('pinta el id con el tono peligro', async () => {
    const ref = raiz(await crear(regla({}))).querySelector('.c-validacion__clave mlt-ref')!;
    expect(ref.textContent!.trim()).toBe('VAL-01');
    expect(ref.querySelector('.c-chip--peligro')).not.toBeNull();
  });

  it('pinta su texto', async () => {
    const texto = raiz(await crear(regla({}))).querySelector('.c-validacion__texto')!;
    expect(texto.textContent).toContain('El saldo es suficiente');
  });

  it('sin mensaje no pinta «Si no:»', async () => {
    expect(raiz(await crear(regla({}))).querySelector('mlt-llamada')).toBeNull();
  });

  it('con mensaje pinta «Si no:» y el mensaje en tono peligro', async () => {
    const llamada = raiz(await crear(regla({ mensaje: 'Saldo insuficiente' }))).querySelector('mlt-llamada')!;
    expect(llamada.textContent).toContain('Si no:');
    expect(llamada.textContent).toContain('Saldo insuficiente');
    expect(llamada.querySelector('.c-llamada--peligro')).not.toBeNull();
  });

  it('pinta una llamada «p. ej.» por cada ejemplo', async () => {
    const llamadas = Array.from(raiz(await crear(regla({ ejemplos: ['uno', 'dos'] }))).querySelectorAll('mlt-llamada'));
    expect(llamadas.map((l) => l.textContent)).toEqual([expect.stringContaining('uno'), expect.stringContaining('dos')]);
    expect(llamadas.every((l) => l.textContent!.includes('p. ej.'))).toBe(true);
  });

  it('por defecto no pinta dónde vive', async () => {
    expect(raiz(await crear(regla({ entidad: 'Cuenta', accion: 'Crear', requisitos: ['R-01', 'R-02'] }))).querySelector('mlt-regla-donde')).toBeNull();
  });

  it('con conDonde enlaza a su propietario y pinta sus requisitos', async () => {
    const donde = raiz(await crear(regla({ entidad: 'Cuenta', accion: 'Crear', requisitos: ['R-01', 'R-02'] }), { conDonde: true })).querySelector('mlt-regla-donde')!;
    const enlace = donde.querySelector('a')!;
    expect(enlace.textContent!.trim()).toBe('Cuenta › Crear');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
    expect(Array.from(donde.querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['R-01', 'R-02']);
  });

  describe('resumido', () => {
    const completa = () => regla({ ...{ entidad: 'Cuenta', accion: 'Crear', requisitos: ['R-01', 'R-02'] }, mensaje: 'No vale', ejemplos: ['uno'] });

    it('es una línea con el check, el id y el texto', async () => {
      const bloque = bloqueDe(await crear(completa(), { estilo: 'resumido' }));
      expect(bloque.classList.contains('c-validacion--resumido')).toBe(true);
      expect(bloque.querySelectorAll('mlt-revision-check').length).toBe(1);
      const ref = bloque.querySelector('mlt-ref')!;
      expect(ref.textContent!.trim()).toBe('VAL-01');
      expect(ref.querySelector('.c-chip--peligro')).not.toBeNull();
      expect(bloque.querySelector('.c-validacion__texto')!.textContent).toContain('El saldo es suficiente');
    });

    it('no pinta «Si no», ejemplos ni dónde vive, aunque se pida conDonde', async () => {
      const bloque = bloqueDe(await crear(completa(), { estilo: 'resumido', conDonde: true }));
      expect(bloque.querySelector('mlt-llamada')).toBeNull();
      expect(bloque.querySelector('mlt-regla-donde')).toBeNull();
      expect(bloque.querySelectorAll('mlt-ref').length).toBe(1);
    });

    it('lleva data-ask pero no id: no es el objetivo del flash', async () => {
      const bloque = bloqueDe(await crear(completa(), { estilo: 'resumido' }));
      expect(bloque.hasAttribute('id')).toBe(false);
      expect(bloque.getAttribute('data-ask')).toBe('validación VAL-01 «El saldo es suficiente»');
    });
  });
});
