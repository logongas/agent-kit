import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { FlashService } from '../../../../core/navegacion/flash.service';
import { PeticionService } from '../../../../core/peticion/peticion.service';
import { DecisionPendiente, PendienteService } from '../../../../core/revision/pendiente.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { PendientePagina } from './pendiente-pagina';

const base: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [] },
  supuestos: [
    { id: 'S-01', texto: 'El saldo nunca es negativo' },
    { id: 'S-02', texto: 'Solo hay una moneda' },
  ],
  preguntas: [{ id: 'Q-01', texto: '¿Hay límite diario?' }],
  casosUso: [],
  pantallas: { lista: [] },
};

describe('PendientePagina', () => {
  const flash = { destacar: vi.fn() };
  const pendientesFalso = {
    decision: (): DecisionPendiente | null => null,
    enviado: () => false,
    aviso: (d: DecisionPendiente) => `AVISO ${d.decision}`,
    marcar: vi.fn(),
  };
  const peticionFalsa = { enviar: vi.fn().mockResolvedValue({}) };

  async function configurar(json: SpecJson) {
    const m = new Especificacion(json);
    await TestBed.configureTestingModule({
      imports: [PendientePagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: PendienteService, useValue: pendientesFalso },
        { provide: PeticionService, useValue: peticionFalsa },
        { provide: FlashService, useValue: flash },
      ],
    }).compileComponents();
  }

  beforeEach(() => flash.destacar.mockClear());

  async function crear(id?: string) {
    const fixture = TestBed.createComponent(PendientePagina);
    if (id !== undefined) fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const filas = (f: ComponentFixture<unknown>) => [...raiz(f).querySelectorAll('mlt-pendientes tr.c-tabla__fila')].map((e) => e.getAttribute('id'));
  const notas = (f: ComponentFixture<unknown>) => [...raiz(f).querySelectorAll('mlt-nota')].map((n) => n.textContent!.trim());

  describe('con supuestos y preguntas', () => {
    beforeEach(() => configurar(base));

    it('se crea', async () => {
      const fixture = await crear('S-01');
      expect(fixture.componentInstance).toBeTruthy();
    });

    it('pinta una fila por supuesto y por pregunta, en ese orden', async () => {
      expect(filas(await crear())).toEqual(['S-01', 'S-02', 'Q-01']);
    });

    it('pinta las dos secciones con su título y no enseña los mensajes de lista vacía', async () => {
      const fixture = await crear();
      const titulos = [...raiz(fixture).querySelectorAll('mlt-titulo')].map((t) => t.textContent!);
      expect(titulos[0]).toContain('Lo que Claude ha');
      expect(titulos[1]).toContain('Supuestos');
      expect(titulos[2]).toContain('Preguntas abiertas');
      expect(notas(fixture)).toEqual([]);
    });

    it('los supuestos y las preguntas van en tablas distintas, con tarjeta', async () => {
      const fixture = await crear();
      const tarjetas = [...raiz(fixture).querySelectorAll('mlt-pendientes mat-card')];
      expect(tarjetas).toHaveLength(2);
      expect([...tarjetas[0].querySelectorAll('tr.c-tabla__fila')].map((e) => e.getAttribute('id'))).toEqual(['S-01', 'S-02']);
      expect([...tarjetas[1].querySelectorAll('tr.c-tabla__fila')].map((e) => e.getAttribute('id'))).toEqual(['Q-01']);
    });

    it('con un id llama a flash con ese id', async () => {
      await crear('S-02');
      expect(flash.destacar).toHaveBeenLastCalledWith('S-02');
    });

    it('sin id llama a flash con undefined', async () => {
      await crear();
      expect(flash.destacar).toHaveBeenLastCalledWith(undefined);
    });

    it('al cambiar el id vuelve a llamar a flash sin recrear las filas', async () => {
      const fixture = await crear('S-01');
      const antes = raiz(fixture).querySelector('#S-01');
      fixture.componentRef.setInput('id', 'Q-01');
      await fixture.whenStable();
      expect(flash.destacar).toHaveBeenLastCalledWith('Q-01');
      expect(raiz(fixture).querySelector('#S-01')).toBe(antes);
    });
  });

  describe('sin supuestos ni preguntas', () => {
    beforeEach(() => configurar({ ...base, supuestos: [], preguntas: [] }));

    it('enseña los dos mensajes de lista vacía y ninguna fila', async () => {
      const fixture = await crear();
      expect(filas(fixture)).toEqual([]);
      expect(notas(fixture)).toEqual(['No queda ningún supuesto por confirmar.', 'No queda ninguna pregunta por responder.']);
    });
  });

  describe('solo con preguntas', () => {
    beforeEach(() => configurar({ ...base, supuestos: [] }));

    it('enseña el mensaje de supuestos y la pregunta', async () => {
      const fixture = await crear();
      expect(filas(fixture)).toEqual(['Q-01']);
      expect(notas(fixture)).toEqual(['No queda ningún supuesto por confirmar.']);
    });
  });
});
