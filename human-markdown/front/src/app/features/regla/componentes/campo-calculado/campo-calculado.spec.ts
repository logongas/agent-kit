import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { Regla } from '../../../../core/spec/modelo';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { CampoCalculado } from './campo-calculado';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `la pieza ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

function regla(parcial: Partial<Regla>): Regla {
  return { id: 'CC-01', tipo: 'CC', texto: 'saldoFinal', campo: 'saldoFinal', cuando: 'Siempre que haya movimientos', ejemplos: [], requisitos: [], raw: { id: 'CC-01', texto: '' }, ...parcial };
}

describe('CampoCalculado', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CampoCalculado],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(r: Regla, entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(CampoCalculado);
    fixture.componentRef.setInput('artefacto', r);
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const bloqueDe = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-campo-calculado')!;

  it('se crea, es un artefacto y por defecto es completo', async () => {
    const fixture = await crear(regla({}));
    expect(fixture.componentInstance).toBeInstanceOf(Artefacto);
    expect(fixture.componentInstance.estilo()).toBe('completo');
    expect(bloqueDe(fixture).classList.contains('c-campo-calculado--resumido')).toBe(false);
  });

  it('el bloque completo lleva el id de la regla y su data-ask', async () => {
    const bloque = bloqueDe(await crear(regla({})));
    expect(bloque.getAttribute('id')).toBe('CC-01');
    expect(bloque.getAttribute('data-ask')).toBe('campo calculado CC-01 «saldoFinal»');
  });

  it('con sinId el bloque completo no lleva id, pero sí su data-ask', async () => {
    const bloque = bloqueDe(await crear(regla({}), { sinId: true }));
    expect(bloque.hasAttribute('id')).toBe(false);
    expect(bloque.hasAttribute('data-ask')).toBe(true);
  });

  it('pinta el check de revisión con la clave de la regla', async () => {
    const fixture = await crear(regla({}));
    expect(fixture.componentInstance.claveRevision()).toBe('CC-01');
    expect(raiz(fixture).querySelectorAll('mlt-revision-check').length).toBe(1);
  });

  it('pinta el id con el tono neutro', async () => {
    const ref = raiz(await crear(regla({}))).querySelector('.c-campo-calculado__clave mlt-ref')!;
    expect(ref.textContent!.trim()).toBe('CC-01');
    expect(ref.querySelector('.c-chip--neutro')).not.toBeNull();
  });

  it('pinta el campo en negrita y el cuándo, no el texto', async () => {
    const texto = raiz(await crear(regla({ texto: 'otro texto' }))).querySelector('.c-campo-calculado__texto')!;
    expect(texto.querySelector('b')!.textContent).toBe('saldoFinal');
    expect(texto.textContent).toContain('Siempre que haya movimientos');
    expect(texto.textContent).not.toContain('otro texto');
  });

  it('con cálculo lo pinta en una nota con «=»', async () => {
    const nota = raiz(await crear(regla({ calculo: 'suma de importes' }))).querySelector('mlt-nota')!;
    expect(nota.textContent).toContain('= ');
    expect(nota.textContent).toContain('suma de importes');
  });

  it('sin cálculo no pinta la nota', async () => {
    expect(raiz(await crear(regla({}))).querySelector('mlt-nota')).toBeNull();
  });

  it('no pinta «Si no» aunque la regla tenga mensaje', async () => {
    expect(raiz(await crear(regla({ mensaje: 'No vale' }))).querySelector('mlt-llamada')).toBeNull();
  });

  it('pinta una llamada «p. ej.» por cada ejemplo', async () => {
    const llamadas = Array.from(raiz(await crear(regla({ ejemplos: ['uno', 'dos'] }))).querySelectorAll('mlt-llamada'));
    expect(llamadas.map((l) => l.textContent)).toEqual([expect.stringContaining('uno'), expect.stringContaining('dos')]);
    expect(llamadas.every((l) => l.textContent!.includes('p. ej.'))).toBe(true);
  });

  it('por defecto no pinta dónde vive', async () => {
    expect(raiz(await crear(regla({ entidad: 'Cuenta', requisitos: ['R-01', 'R-02'] }))).querySelector('mlt-regla-donde')).toBeNull();
  });

  it('con conDonde enlaza a su propietario y pinta sus requisitos', async () => {
    const donde = raiz(await crear(regla({ entidad: 'Cuenta', requisitos: ['R-01', 'R-02'] }), { conDonde: true })).querySelector('mlt-regla-donde')!;
    const enlace = donde.querySelector('a')!;
    expect(enlace.textContent!.trim()).toBe('Cuenta');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
    expect(Array.from(donde.querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['R-01', 'R-02']);
  });

  describe('resumido', () => {
    const completa = () => regla({ ...{ entidad: 'Cuenta', requisitos: ['R-01', 'R-02'] }, calculo: 'suma', ejemplos: ['uno'] });

    it('es una línea con el check, el id y el texto', async () => {
      const bloque = bloqueDe(await crear(completa(), { estilo: 'resumido' }));
      expect(bloque.classList.contains('c-campo-calculado--resumido')).toBe(true);
      expect(bloque.querySelectorAll('mlt-revision-check').length).toBe(1);
      const ref = bloque.querySelector('mlt-ref')!;
      expect(ref.textContent!.trim()).toBe('CC-01');
      expect(ref.querySelector('.c-chip--neutro')).not.toBeNull();
      expect(bloque.querySelector('.c-campo-calculado__texto b')!.textContent).toBe('saldoFinal');
      expect(bloque.querySelector('.c-campo-calculado__texto')!.textContent).toContain('Siempre que haya movimientos');
      expect(bloque.querySelector('mlt-nota')).toBeNull();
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
      expect(bloque.getAttribute('data-ask')).toBe('campo calculado CC-01 «saldoFinal»');
    });
  });
});
