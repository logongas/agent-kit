import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SpecJson } from '../../api/spec/spec.model';
import { Especificacion, Pendiente } from '../spec/modelo';
import { SpecService } from '../spec/spec.service';
import { PendienteService } from './pendiente.service';
import { ProgresoService } from './progreso.service';
import { Cuenta, RevisionService } from './revision.service';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: 'Resumen',
  problema: '',
  actores: [],
  requisitos: [
    { id: 'R-01', texto: 'Uno', prioridad: 'imprescindible' },
    { id: 'R-02', texto: 'Dos', prioridad: 'deseable' },
  ],
  datos: { entidades: [] },
  casosUso: [],
  pantallas: { lista: [] },
  supuestos: [{ id: 'S-01', texto: 'Supuesto' }],
  preguntas: [{ id: 'Q-01', texto: 'Pregunta' }, { id: 'Q-02', texto: 'Otra' }],
};

describe('ProgresoService', () => {
  const modelo = signal<Especificacion | null>(null);
  const enviados = signal<string[]>([]);
  const cuentaFalsa = vi.fn((claves: string[]): Cuenta => {
    const ok = claves.filter((k) => k === 'R-01').length;
    const cambio = claves.filter((k) => k === 'R-02').length;
    const no = claves.length - ok - cambio;
    return { ok, cambio, no, total: claves.length, falta: cambio + no };
  });

  const revisionFalsa = { cuenta: cuentaFalsa };
  const pendienteFalso = {
    items: () => [...(modelo()?.supuestos ?? []), ...(modelo()?.preguntas ?? [])],
    enviado: (x: Pendiente) => enviados().includes(x.id),
  };

  beforeEach(() => {
    modelo.set(new Especificacion(json));
    enviados.set([]);
    cuentaFalsa.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: SpecService, useValue: { modelo } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: PendienteService, useValue: pendienteFalso },
      ],
    });
  });

  it('sin modelo no hay grupos y el total es cero', () => {
    modelo.set(null);
    const s = TestBed.inject(ProgresoService);
    expect(s.grupos()).toEqual([]);
    expect(s.total()).toEqual({ ok: 0, cambio: 0, no: 0, total: 0, falta: 0 });
  });

  it('un grupo por cada grupo de la vista, con la cuenta de cada tipo', () => {
    const s = TestBed.inject(ProgresoService);
    const grupos = s.grupos();
    expect(grupos.map((g) => g.nombre)).toEqual(['Contexto', 'Entidades', 'Pantallas', 'Pendiente']);
    const contexto = grupos[0];
    expect(contexto.tipos.map((t) => t.nombre)).toEqual(['Contexto', 'Requisitos']);
    expect(contexto.tipos[0].cuenta).toEqual({ ok: 0, cambio: 0, no: 1, total: 1, falta: 1 });
    expect(contexto.tipos[1].cuenta).toEqual({ ok: 1, cambio: 1, no: 0, total: 2, falta: 1 });
  });

  it('la cuenta de un grupo suma las de sus tipos', () => {
    const contexto = TestBed.inject(ProgresoService).grupos()[0];
    expect(contexto.cuenta).toEqual({ ok: 1, cambio: 1, no: 1, total: 3, falta: 2 });
  });

  it('los tipos normales se cuentan con RevisionService.cuenta y los pendientes no', () => {
    TestBed.inject(ProgresoService).grupos();
    const llamadas = cuentaFalsa.mock.calls.map((c) => c[0]);
    expect(llamadas).toContainEqual(['R-01', 'R-02']);
    expect(llamadas.flat()).not.toContain('S-01');
  });

  it('en supuestos y preguntas «enviado» cuenta como ok y lo demás como no', () => {
    enviados.set(['S-01', 'Q-02']);
    const pendiente = TestBed.inject(ProgresoService).grupos().find((g) => g.nombre === 'Pendiente')!;
    expect(pendiente.tipos[0].cuenta).toEqual({ ok: 2, cambio: 0, no: 1, total: 3, falta: 1 });
    expect(pendiente.cuenta).toEqual(pendiente.tipos[0].cuenta);
  });

  it('un pendiente nunca cuenta como «cambio»', () => {
    enviados.set([]);
    const pendiente = TestBed.inject(ProgresoService).grupos().find((g) => g.nombre === 'Pendiente')!;
    expect(pendiente.tipos[0].cuenta).toMatchObject({ ok: 0, cambio: 0, no: 3, falta: 3 });
  });

  it('el total suma todos los tipos de todos los grupos', () => {
    enviados.set(['S-01']);
    const s = TestBed.inject(ProgresoService);
    const t = s.total();
    const suma = s.grupos().flatMap((g) => g.tipos).reduce((a, x) => a + x.cuenta.total, 0);
    expect(t.total).toBe(suma);
    expect(t.ok + t.cambio + t.no).toBe(t.total);
    expect(t.falta).toBe(t.cambio + t.no);
    // contexto 1 + requisitos 2 + diagramas de entidades 1 + diagramas de pantallas 1 + pendientes 3
    expect(t.total).toBe(8);
    expect(t.ok).toBe(2); // R-01 y S-01
    expect(t.cambio).toBe(1); // R-02
  });

  it('reacciona cuando cambia lo enviado', () => {
    const s = TestBed.inject(ProgresoService);
    expect(s.total().ok).toBe(1);
    enviados.set(['Q-01']);
    expect(s.total().ok).toBe(2);
  });
});
