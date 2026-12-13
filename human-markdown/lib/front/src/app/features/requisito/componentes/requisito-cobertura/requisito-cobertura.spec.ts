import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RequisitoCobertura } from './requisito-cobertura';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => k,
  fecha: () => '',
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
    { id: 'R-01', texto: 'Abrir cuentas', prioridad: 'imprescindible' },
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
  casosUso: [{ id: 'CU-01', nombre: 'Abrir cuenta', actor: 'Cliente', actores: ['Cliente'], requisitos: ['R-01'], pantallas: [], pasos: [{ n: '1', texto: 'Abre' }] }],
  pantallas: { lista: [] },
};

describe('RequisitoCobertura', () => {
  let m: Especificacion;

  beforeEach(async () => {
    m = new Especificacion(json);
    await TestBed.configureTestingModule({
      imports: [RequisitoCobertura],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(id: string) {
    const fixture = TestBed.createComponent(RequisitoCobertura);
    fixture.componentRef.setInput('requisito', m.requisito(id)!);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const refs = (el: HTMLElement) => Array.from(el.querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim());

  it('el host separa los chips entre sí', async () => {
    const el = await crear('R-01');
    expect(Array.from(el.classList)).toEqual(expect.arrayContaining(['l-flex', 'l-flex--wrap', 'l-flex--gap-2']));
  });

  it('pinta los casos de uso, después las operaciones y después las reglas', async () => {
    const el = await crear('R-01');
    // En el chip de una operación solo se lee su texto: el icono de la flecha también pone texto
    const hijos = Array.from(el.children).map(
      (h) => `${h.tagName.toLowerCase()}:${(h.querySelector('.c-chip-resumido__texto') ?? h).textContent!.trim()}`,
    );
    expect(hijos).toEqual(['mlt-ref:CU-01', 'mlt-operacion:Cuenta › Crear', 'mlt-operacion:Cuenta › Cerrar', 'mlt-ref:VAL-01']);
  });

  it('las operaciones enlazan a su operación en la entidad', async () => {
    const el = await crear('R-01');
    const enlaces = Array.from(el.querySelectorAll('mlt-operacion a'));
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['/entidades/Cuenta?operacion=Crear', '/entidades/Cuenta?operacion=Cerrar']);
  });

  it('con cobertura no pinta «sin cubrir» ni «—»', async () => {
    const el = await crear('R-01');
    expect(el.textContent).not.toContain('sin cubrir');
    expect(el.textContent).not.toContain('—');
  });

  it('un requisito cubierto solo por una regla pinta solo esa referencia', async () => {
    const el = await crear('R-04');
    expect(refs(el)).toEqual(['RES-01']);
    expect(el.querySelector('mlt-operacion')).toBeNull();
    expect(el.textContent).not.toContain('sin cubrir');
  });

  it('un requisito sin cubrir y no fuera de alcance pinta el chip «sin cubrir» de peligro', async () => {
    const el = await crear('R-02');
    const chip = el.querySelector('mlt-chip')!;
    expect(chip.textContent!.trim()).toBe('sin cubrir');
    expect(chip.querySelector('.c-chip--peligro')).not.toBeNull();
    expect(el.querySelector('mlt-ref')).toBeNull();
  });

  it('un requisito sin cubrir y fuera de alcance pinta «—» y no el chip', async () => {
    const el = await crear('R-03');
    expect(el.textContent!.trim()).toBe('—');
    expect(el.querySelector('mlt-chip')).toBeNull();
  });

  it('un requisito fuera de alcance que sí está cubierto pinta su cobertura, no «—»', async () => {
    const el = await crear('R-05');
    expect(el.textContent).not.toContain('—');
    expect(refs(el)).toEqual(['RES-02']);
  });
});
