import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { Regla } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { Restriccion } from './restriccion';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `el artefacto ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

/** Lo que usa el «Dónde» del modelo: el propietario de la regla. */
const specFalsa = { m: { entidad: (nombre: string) => ({ nombre }) } };

function regla(parcial: Partial<Regla>): Regla {
  return { id: 'RES-01', tipo: 'RES', texto: 'El saldo es suficiente', ejemplos: [], requisitos: [], raw: { id: 'RES-01', texto: '' }, ...parcial };
}

describe('Restriccion', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Restriccion],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }, { provide: SpecService, useValue: specFalsa }],
    }).compileComponents();
  });

  async function crear(r: Regla, entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Restriccion);
    fixture.componentRef.setInput('artefacto', r);
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const bloqueDe = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-restriccion')!;

  it('se crea, es un artefacto y por defecto es completo', async () => {
    const fixture = await crear(regla({}));
    expect(fixture.componentInstance).toBeInstanceOf(Artefacto);
    expect(fixture.componentInstance.estilo()).toBe('completo');
    expect(bloqueDe(fixture).classList.contains('c-restriccion--resumido')).toBe(false);
  });

  it('el bloque completo lleva el id de la regla y su data-ask', async () => {
    const bloque = bloqueDe(await crear(regla({})));
    expect(bloque.getAttribute('id')).toBe('RES-01');
    expect(bloque.getAttribute('data-ask')).toBe('restricción RES-01 «El saldo es suficiente»');
  });

  it('con sinId el bloque completo no lleva id, pero sí su data-ask', async () => {
    const bloque = bloqueDe(await crear(regla({}), { sinId: true }));
    expect(bloque.hasAttribute('id')).toBe(false);
    expect(bloque.hasAttribute('data-ask')).toBe(true);
  });

  it('pinta el check de revisión con la clave de la regla', async () => {
    const fixture = await crear(regla({}));
    expect(fixture.componentInstance.claveRevision()).toBe('RES-01');
    expect(raiz(fixture).querySelectorAll('mlt-revision-check').length).toBe(1);
  });

  it('una RES de campo (con campo) no pinta la casilla de revisado', async () => {
    const fixture = await crear(regla({ campo: 'iban' }));
    expect(raiz(fixture).querySelectorAll('mlt-revision-check').length).toBe(0);
    expect(raiz(fixture).querySelector('.c-restriccion__texto')!.textContent).toContain('El saldo es suficiente');
  });

  it('pinta el id con el tono neutro', async () => {
    const ref = raiz(await crear(regla({}))).querySelector('.c-restriccion__clave mlt-ref')!;
    expect(ref.textContent!.trim()).toBe('RES-01');
    expect(ref.querySelector('.c-chip--neutro')).not.toBeNull();
  });

  it('pinta su texto', async () => {
    const texto = raiz(await crear(regla({}))).querySelector('.c-restriccion__texto')!;
    expect(texto.textContent).toContain('El saldo es suficiente');
  });

  it('sin mensaje no pinta «Mensaje si falla:»', async () => {
    expect(raiz(await crear(regla({}))).querySelector('mlt-llamada')).toBeNull();
  });

  it('con mensaje pinta «Mensaje si falla:» y el mensaje en tono neutro', async () => {
    const llamada = raiz(await crear(regla({ mensaje: 'Saldo insuficiente' }))).querySelector('mlt-llamada')!;
    expect(llamada.textContent).toContain('Mensaje si falla:');
    expect(llamada.textContent).toContain('Saldo insuficiente');
    expect(llamada.querySelector('.c-llamada--neutro')).not.toBeNull();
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
    expect(enlace.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Cuenta');
    expect(enlace.getAttribute('href')).toBe('/entidades/Cuenta');
    expect(Array.from(donde.querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['R-01', 'R-02']);
  });

  describe('resumido', () => {
    const completa = () => regla({ ...{ entidad: 'Cuenta', requisitos: ['R-01', 'R-02'] }, mensaje: 'No vale', ejemplos: ['uno'] });
    const chip = (f: { nativeElement: unknown }) => raiz(f).querySelector('mlt-chip-resumido a')!;

    it('es un chip que enlaza a /reglas/RES-01, con el código y el tono neutro', async () => {
      const fixture = await crear(completa(), { estilo: 'resumido' });
      expect(chip(fixture).getAttribute('href')).toBe('/reglas/RES-01');
      expect(chip(fixture).querySelector('.c-chip-resumido__codigo')!.textContent).toBe('RES-01');
      expect(chip(fixture).classList.contains('c-chip--neutro')).toBe(true);
    });

    it('una RES de campo enlaza a su entidad con el campo destacado', async () => {
      const fixture = await crear(regla({ entidad: 'Cuenta', campo: 'iban' }), { estilo: 'resumido' });
      expect(chip(fixture).getAttribute('href')).toBe('/entidades/Cuenta?campo=iban');
    });

    it('recorta el texto, sin marcas de formato, y lo pone entero en el title', async () => {
      const fixture = await crear(regla({ texto: 'El **saldo** es *suficiente* para la operación' }), { estilo: 'resumido' });
      expect(raiz(fixture).querySelector('mlt-chip-resumido')!.classList.contains('c-chip-resumido--recortado')).toBe(true);
      expect(chip(fixture).querySelector('.c-chip-resumido__texto')!.textContent).toBe('El saldo es suficiente para la operación');
      expect(chip(fixture).getAttribute('title')).toBe('El saldo es suficiente para la operación');
    });

    it('lleva data-ask pero ni check ni id: no es el objetivo del flash', async () => {
      const fixture = await crear(completa(), { estilo: 'resumido' });
      expect(chip(fixture).getAttribute('data-ask')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-revision-check')).toBeNull();
      expect(raiz(fixture).querySelector('[id]')).toBeNull();
    });

    it('no pinta «Mensaje si falla», ejemplos ni dónde vive, aunque se pida conDonde', async () => {
      const fixture = await crear(completa(), { estilo: 'resumido', conDonde: true });
      expect(Array.from(raiz(fixture).children).map((h) => h.tagName.toLowerCase())).toEqual(['mlt-chip-resumido']);
      expect(raiz(fixture).querySelector('mlt-llamada, mlt-nota, mlt-regla-donde, mlt-ref')).toBeNull();
    });
  });

  describe('solo-codigo', () => {
    it('es solo un mlt-ref con el id, sin check ni id, aunque se pida conDonde', async () => {
      const fixture = await crear(regla({ ejemplos: ['uno'], requisitos: ['R-01'] }), { estilo: 'solo-codigo', conDonde: true });
      const hijos = Array.from(raiz(fixture).children);
      expect(hijos.map((h) => h.tagName.toLowerCase())).toEqual(['mlt-ref']);
      expect(hijos[0].textContent!.trim()).toBe('RES-01');
      expect(hijos[0].querySelector('[data-ref="RES-01"]')).not.toBeNull();
      expect(raiz(fixture).querySelector('mlt-revision-check')).toBeNull();
      expect(raiz(fixture).querySelector('[id]')).toBeNull();
    });
  });
});
