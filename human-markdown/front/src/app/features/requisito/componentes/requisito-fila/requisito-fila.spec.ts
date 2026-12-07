import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RequisitoFila } from './requisito-fila';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `la pieza ${k}`,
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
    { id: 'R-02', texto: 'Notificar al titular', prioridad: 'imprescindible' },
    { id: 'R-03', texto: 'Pagar con móvil', prioridad: 'fuera de alcance' },
    { id: 'R-04', texto: 'Solo una regla lo cubre', prioridad: 'deseable' },
    { id: 'R-05', texto: 'Cubierto por fuera de alcance', prioridad: 'fuera de alcance' },
  ],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'titular', tipo: 'texto' }],
        operaciones: [
          { nombre: 'Crear', requisitos: ['R-01'], valida: [{ id: 'VAL-01', texto: 'Hay titular', requisitos: ['R-01'] }] },
          { nombre: 'Cerrar', requisitos: ['R-01'] },
        ],
        restricciones: [
          { id: 'RES-01', texto: 'Una restricción', requisitos: ['R-04'] },
          { id: 'RES-02', texto: 'Otra', requisitos: ['R-05'] },
        ],
      },
    ],
  },
  casosUso: [{ id: 'CU-01', nombre: 'Abrir cuenta', actor: 'Cliente', requisitos: ['R-01'], pantallas: [], pasos: [{ n: '1', texto: 'Abre' }] }],
  pantallas: { lista: [] },
};

describe('RequisitoFila', () => {
  let m: Especificacion;

  beforeEach(async () => {
    m = new Especificacion(json);
    await TestBed.configureTestingModule({
      imports: [RequisitoFila],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(id: string) {
    const fixture = TestBed.createComponent(RequisitoFila);
    fixture.componentRef.setInput('requisito', m.requisito(id)!);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const fila = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-requisito-fila')!;
  const cobertura = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-requisito-fila__cobertura')!;

  it('se crea', async () => {
    const fixture = await crear('R-01');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pone id y data-ask', async () => {
    const f = fila(await crear('R-01'));
    expect(f.getAttribute('id')).toBe('R-01');
    expect(f.getAttribute('data-ask')).toBe('requisito R-01');
  });

  it('pinta el check, la referencia y el texto enlazado', async () => {
    const fixture = await crear('R-01');
    expect(raiz(fixture).querySelector('.c-requisito-fila__clave mlt-revision-check')).not.toBeNull();
    expect(raiz(fixture).querySelector('.c-requisito-fila__clave mlt-ref')!.textContent!.trim()).toBe('R-01');
    const texto = raiz(fixture).querySelector('.c-requisito-fila__texto')!;
    expect(texto.textContent).toContain('Abrir cuentas');
    expect(texto.querySelector('strong')!.textContent).toBe('cuentas');
  });

  it('un requisito normal no lleva la clase de fuera de alcance', async () => {
    expect(fila(await crear('R-01')).classList.contains('c-requisito-fila--fuera')).toBe(false);
  });

  it('un requisito fuera de alcance lleva la clase c-requisito-fila--fuera', async () => {
    expect(fila(await crear('R-03')).classList.contains('c-requisito-fila--fuera')).toBe(true);
  });

  describe('cobertura', () => {
    it('pinta los casos de uso, después las operaciones y después las reglas', async () => {
      const fixture = await crear('R-01');
      const hijos = Array.from(cobertura(fixture).children).map((h) => `${h.tagName.toLowerCase()}:${h.textContent!.trim()}`);
      expect(hijos).toEqual(['mlt-ref:CU-01', 'mlt-operacion-enlace:Cuenta › Crear', 'mlt-operacion-enlace:Cuenta › Cerrar', 'mlt-ref:VAL-01']);
    });

    it('las operaciones enlazan a la entidad', async () => {
      const fixture = await crear('R-01');
      const enlaces = Array.from(cobertura(fixture).querySelectorAll('mlt-operacion-enlace a'));
      expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['/entidades/Cuenta', '/entidades/Cuenta']);
    });

    it('con cobertura no pinta «sin cubrir» ni «—»', async () => {
      const fixture = await crear('R-01');
      expect(cobertura(fixture).textContent).not.toContain('sin cubrir');
      expect(cobertura(fixture).textContent).not.toContain('—');
    });

    it('un requisito cubierto solo por una regla pinta solo esa referencia', async () => {
      const fixture = await crear('R-04');
      expect(Array.from(cobertura(fixture).querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['RES-01']);
      expect(cobertura(fixture).querySelector('mlt-operacion-enlace')).toBeNull();
      expect(cobertura(fixture).textContent).not.toContain('sin cubrir');
    });

    it('un requisito sin cubrir y no fuera de alcance pinta el chip «sin cubrir» de peligro', async () => {
      const fixture = await crear('R-02');
      const chip = cobertura(fixture).querySelector('mlt-chip')!;
      expect(chip.textContent!.trim()).toBe('sin cubrir');
      expect(chip.querySelector('.c-chip--peligro')).not.toBeNull();
      expect(cobertura(fixture).querySelector('mlt-ref')).toBeNull();
    });

    it('un requisito sin cubrir y fuera de alcance pinta «—» y no el chip', async () => {
      const fixture = await crear('R-03');
      expect(cobertura(fixture).textContent!.trim()).toBe('—');
      expect(cobertura(fixture).querySelector('mlt-chip')).toBeNull();
    });

    it('un requisito fuera de alcance que sí está cubierto pinta su cobertura, no «—»', async () => {
      const fixture = await crear('R-05');
      expect(cobertura(fixture).textContent).not.toContain('—');
      expect(Array.from(cobertura(fixture).querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['RES-02']);
      expect(fila(fixture).classList.contains('c-requisito-fila--fuera')).toBe(true);
    });
  });
});
