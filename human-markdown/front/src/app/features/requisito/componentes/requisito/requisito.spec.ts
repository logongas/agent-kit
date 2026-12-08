import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto, EstiloArtefacto } from '../../../../shared/common/artefacto/artefacto';
import { RequisitoArtefacto } from './requisito';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `el artefacto ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [
    { id: 'R-01', texto: 'Abrir **cuentas**', prioridad: 'imprescindible' },
    { id: 'R-02', texto: 'Notificar al titular', prioridad: 'deseable' },
    { id: 'R-03', texto: 'Pagar con móvil', prioridad: 'fuera de alcance' },
  ],
  datos: { entidades: [] },
  casosUso: [{ id: 'CU-01', nombre: 'Abrir cuenta', actor: 'Cliente', actores: ['Cliente'], requisitos: ['R-01'], pantallas: [], pasos: [{ n: '1', texto: 'Abre' }] }],
  pantallas: { lista: [] },
};

describe('RequisitoArtefacto', () => {
  let m: Especificacion;

  beforeEach(async () => {
    m = new Especificacion(json);
    await TestBed.configureTestingModule({
      imports: [RequisitoArtefacto],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(id: string, estilo?: EstiloArtefacto, sinId = false) {
    const fixture = TestBed.createComponent(RequisitoArtefacto);
    fixture.componentRef.setInput('artefacto', m.requisito(id)!);
    if (estilo) fixture.componentRef.setInput('estilo', estilo);
    fixture.componentRef.setInput('sinId', sinId);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const fila = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-requisito')!;

  it('se crea y es un artefacto, completo por defecto', async () => {
    const fixture = await crear('R-01');
    expect(fixture.componentInstance).toBeInstanceOf(Artefacto);
    expect(fila(fixture)).not.toBeNull();
  });

  it('pone id y data-ask', async () => {
    const f = fila(await crear('R-01'));
    expect(f.getAttribute('id')).toBe('R-01');
    expect(f.getAttribute('data-ask')).toBe('requisito R-01');
  });

  it('con sinId no pone el id pero sí el data-ask', async () => {
    const f = fila(await crear('R-01', 'completo', true));
    expect(f.getAttribute('id')).toBeNull();
    expect(f.getAttribute('data-ask')).toBe('requisito R-01');
  });

  it('pinta el check, la referencia y el texto enlazado', async () => {
    const fixture = await crear('R-01');
    expect(raiz(fixture).querySelector('.c-requisito__clave mlt-revision-check')).not.toBeNull();
    expect(raiz(fixture).querySelector('.c-requisito__clave mlt-ref')!.textContent!.trim()).toBe('R-01');
    const texto = raiz(fixture).querySelector('.c-requisito__texto')!;
    expect(texto.textContent).toContain('Abrir cuentas');
    expect(texto.querySelector('strong')!.textContent).toBe('cuentas');
  });

  it.each([
    ['R-01', 'imprescindible', 'c-chip--peligro'],
    ['R-02', 'deseable', 'c-chip--aviso'],
    ['R-03', 'fuera de alcance', 'c-chip--neutro'],
  ])('%s pone debajo del texto su prioridad «%s» con su tono', async (id, prioridad, tono) => {
    const fixture = await crear(id);
    const chip = raiz(fixture).querySelector('.c-requisito__texto .c-requisito__prioridad mlt-chip')!;
    expect(chip.textContent!.trim()).toBe(prioridad);
    expect(chip.querySelector(`.${tono}`)).not.toBeNull();
  });

  it('pinta lo que lo cubre', async () => {
    const fixture = await crear('R-01');
    const cobertura = raiz(fixture).querySelector('mlt-requisito-cobertura.c-requisito__cobertura')!;
    expect(cobertura.querySelector('mlt-ref')!.textContent!.trim()).toBe('CU-01');
  });

  it('solo uno fuera de alcance lleva la clase c-requisito--fuera', async () => {
    expect(fila(await crear('R-01')).classList.contains('c-requisito--fuera')).toBe(false);
    expect(fila(await crear('R-03')).classList.contains('c-requisito--fuera')).toBe(true);
  });

  describe('resumido', () => {
    it('es un chip «código · texto» recortado, sin marcas, que lleva al requisito y sin check', async () => {
      const fixture = await crear('R-01', 'resumido');
      const el = raiz(fixture);
      expect(fila(fixture)).toBeNull();
      expect(el.querySelector('mlt-revision-check')).toBeNull();
      expect(el.querySelector('mlt-chip-resumido')!.classList).toContain('c-chip-resumido--recortado');
      expect(el.querySelector('.c-chip-resumido__codigo')!.textContent).toBe('R-01');
      expect(el.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Abrir cuentas');
      const a = el.querySelector('a.c-chip')!;
      expect(a.getAttribute('href')).toBe('/requisitos/R-01');
      expect(a.getAttribute('title')).toBe('Abrir cuentas');
      expect(a.getAttribute('data-ask')).toBe('requisito R-01');
      expect(el.querySelector('[id="R-01"]')).toBeNull();
    });
  });

  describe('solo-codigo', () => {
    it('es solo la referencia', async () => {
      const el = raiz(await crear('R-01', 'solo-codigo'));
      expect(el.querySelector('mlt-ref [data-ref="R-01"]')).not.toBeNull();
      expect(el.textContent!.trim()).toBe('R-01');
      expect(el.querySelector('[id="R-01"]')).toBeNull();
    });
  });
});
