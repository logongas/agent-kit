import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion, Requisito } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Requisitos } from './requisitos';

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
    { id: 'R-01', texto: 'Abrir **cuentas**', prioridad: 'imprescindible' },
    { id: 'R-02', texto: 'Pagar con móvil', prioridad: 'fuera de alcance' },
  ],
  datos: { entidades: [] },
  casosUso: [{ id: 'CU-01', nombre: 'Abrir cuenta', actor: 'Cliente', actores: ['Cliente'], requisitos: ['R-01'], pantallas: [], pasos: [] }],
  pantallas: { lista: [] },
};

describe('Requisitos', () => {
  const m = new Especificacion(json);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Requisitos],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(requisitos: readonly Requisito[] = m.requisitos) {
    const fixture = TestBed.createComponent(Requisitos);
    fixture.componentRef.setInput('artefactos', requisitos);
    await fixture.whenStable();
    return fixture;
  }

  type Raiz = { nativeElement: unknown };
  const raiz = (f: Raiz) => f.nativeElement as HTMLElement;
  const cabeceras = (f: Raiz) => Array.from(raiz(f).querySelectorAll('th')).map((th) => th.textContent!.trim());
  const filas = (f: Raiz) => Array.from(raiz(f).querySelectorAll<HTMLElement>('tr.c-tabla__fila'));
  const celdas = (f: Raiz, fila: number) => Array.from(filas(f)[fila].querySelectorAll('td'));

  it('se crea y es un plural de artefactos', async () => {
    expect((await crear()).componentInstance).toBeInstanceOf(Artefactos);
  });

  it('es una tabla con tarjeta y sin título, con sus columnas', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mat-card')).not.toBeNull();
    expect(raiz(fixture).querySelector('mlt-etiqueta-seccion')).toBeNull();
    expect(cabeceras(fixture)).toEqual(['', 'Id', 'Requisito', 'Lo cubren']);
  });

  it('con la lista vacía no pinta nada', async () => {
    const fixture = await crear([]);
    expect(raiz(fixture).querySelector('mlt-tabla')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });

  it('pinta una fila por requisito, con su id para el flash y su data-ask', async () => {
    const fixture = await crear();
    expect(filas(fixture).map((f) => f.getAttribute('id'))).toEqual(['R-01', 'R-02']);
    expect(filas(fixture).map((f) => f.getAttribute('data-ask'))).toEqual(['requisito R-01', 'requisito R-02']);
    // El id está una sola vez: solo en la fila
    expect(raiz(fixture).querySelectorAll('[id="R-01"]').length).toBe(1);
  });

  it('cada fila lleva el check, el código, el texto enlazado y lo que lo cubre', async () => {
    const fixture = await crear();
    const [check, codigo, texto, cobertura] = celdas(fixture, 0);
    expect(check.querySelector('mlt-revision-check')).not.toBeNull();
    expect(codigo.querySelector('mlt-requisito mlt-ref [data-ref="R-01"]')).not.toBeNull();
    expect(texto.querySelector('mlt-texto-enlazado strong')!.textContent).toBe('cuentas');
    expect(cobertura.querySelector('mlt-requisito-cobertura mlt-ref [data-ref="CU-01"]')).not.toBeNull();
    expect(celdas(fixture, 1)[3].textContent!.trim()).toBe('—');
  });

  it('solo la fila de uno fuera de alcance lleva su clase', async () => {
    const fixture = await crear();
    expect(filas(fixture).map((f) => f.classList.contains('c-requisito-fila--fuera'))).toEqual([false, true]);
  });
});
