import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { FlashService } from '../../../../core/navegacion/flash.service';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { ReglaPagina } from './regla-pagina';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'saldo', tipo: 'decimal' }],
        restricciones: [
          { id: 'RES-01', texto: 'El saldo no es negativo' },
          { id: 'RES-02', texto: 'El saldo tiene dos decimales', campo: 'saldo' },
        ],
        calculados: [{ id: 'CC-01', texto: 'saldo', cuando: 'siempre', calculo: 'suma' }],
        operaciones: [
          {
            nombre: 'Retirar',
            valida: [
              { id: 'VAL-01', texto: 'Hay saldo' },
              { id: 'VAL-02', texto: 'El importe es positivo' },
            ],
          },
        ],
      },
    ],
  },
  casosUso: [],
  pantallas: { lista: [{ id: 'P-01', nombre: 'Mis cuentas', ui: [{ id: 'RUI-01', texto: 'Si no hay cuentas se avisa' }] }] },
};

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => k,
  fecha: () => '',
  progreso: () => ({ hechos: 1, total: 2 }),
  toggle: () => undefined,
};

describe('ReglaPagina', () => {
  const m = new Especificacion(json);
  const flash = { destacar: vi.fn() };

  beforeEach(async () => {
    flash.destacar.mockClear();
    await TestBed.configureTestingModule({
      imports: [ReglaPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: FlashService, useValue: flash },
      ],
    }).compileComponents();
  });

  async function crear(id?: string) {
    const fixture = TestBed.createComponent(ReglaPagina);
    if (id !== undefined) fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const items = (f: ComponentFixture<unknown>) => [...raiz(f).querySelectorAll<HTMLAnchorElement>('a.c-vista-partida-item')];
  const activo = (f: ComponentFixture<unknown>) => items(f).filter((a) => a.classList.contains('c-vista-partida-item--activo')).map((a) => a.dataset['key']);
  const filas = (f: ComponentFixture<unknown>) => [...raiz(f).querySelectorAll('mlt-tarjeta tr[id]')].map((e) => e.getAttribute('id'));
  const PLURALES = ['mlt-validaciones', 'mlt-reglas-negocio', 'mlt-restricciones', 'mlt-campos-calculados', 'mlt-reglas-pantalla'];
  const plurales = (f: ComponentFixture<unknown>) => [...raiz(f).querySelectorAll(PLURALES.join(', '))].map((e) => e.tagName.toLowerCase());

  it('se crea', async () => {
    const fixture = await crear('VAL-01');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta un elemento de la lista por cada tipo, con enlace, resumen y chip de tipo', async () => {
    const fixture = await crear();
    expect(items(fixture).map((a) => a.dataset['key'])).toEqual(['VAL', 'RN', 'RES', 'CC', 'RUI']);
    expect(items(fixture).map((a) => a.getAttribute('href'))).toEqual(['/reglas/VAL', '/reglas/RN', '/reglas/RES', '/reglas/CC', '/reglas/RUI']);
    expect(items(fixture)[0].querySelector('mlt-revision-progreso')).not.toBeNull();
  });

  it('pone los data-ask de la lista, los elementos y el panel', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('.l-vista-partida__area-lista')!.getAttribute('data-ask')).toBe('lista de tipos de regla');
    expect(items(fixture)[0].getAttribute('data-ask')).toBe('validaciones (VAL)');
    expect(raiz(fixture).querySelector('mlt-cabecera-panel')!.getAttribute('data-ask')).toBe('validaciones (VAL)');
  });

  it('sin id elige Validaciones, pinta su tabla con el «Dónde» de cada regla y no destaca nada', async () => {
    const fixture = await crear();
    expect(activo(fixture)).toEqual(['VAL']);
    expect(raiz(fixture).querySelector('mlt-cabecera-panel')!.textContent).toContain('Validaciones');
    expect(filas(fixture)).toEqual(['VAL-01', 'VAL-02']);
    expect(plurales(fixture)).toEqual(['mlt-validaciones']);
    expect(raiz(fixture).querySelectorAll('mlt-tarjeta mlt-validaciones tr[id] mlt-regla-donde')).toHaveLength(2);
    expect(raiz(fixture).querySelector('tr[id="VAL-01"] mlt-regla-donde')!.textContent).toContain('Cuenta › Retirar');
    expect(raiz(fixture).querySelectorAll('tr[id] mlt-revision-check')).toHaveLength(2);
    expect(flash.destacar).toHaveBeenLastCalledWith(null);
  });

  it('con un tipo elige ese grupo', async () => {
    const fixture = await crear('RES');
    expect(activo(fixture)).toEqual(['RES']);
    expect(filas(fixture)).toEqual(['RES-01']);
    expect(flash.destacar).toHaveBeenLastCalledWith(null);
  });

  it('cada tipo pinta el plural de su tipo', async () => {
    const fixture = await crear('VAL');
    for (const [tipo, plural, ids] of [
      ['VAL', 'mlt-validaciones', ['VAL-01', 'VAL-02']],
      ['RES', 'mlt-restricciones', ['RES-01']],
      ['CC', 'mlt-campos-calculados', ['CC-01']],
      ['RUI', 'mlt-reglas-pantalla', ['RUI-01']],
    ] as const) {
      fixture.componentRef.setInput('id', tipo);
      await fixture.whenStable();
      expect(plurales(fixture)).toEqual([plural]);
      expect(filas(fixture)).toEqual(ids);
      expect(raiz(fixture).querySelector('tr[id] mlt-regla-donde')).not.toBeNull();
    }
  });

  it('con el id de una regla elige su grupo y llama a flash con ese id', async () => {
    const fixture = await crear('RES-01');
    expect(activo(fixture)).toEqual(['RES']);
    expect(flash.destacar).toHaveBeenLastCalledWith('RES-01');
  });

  it('el id que se destaca es el de la fila de la tabla: es lo que encuentra el flash en el documento', async () => {
    const fixture = await crear('RES-01');
    const destacado = document.getElementById(flash.destacar.mock.lastCall![0]);
    expect(destacado!.tagName).toBe('TR');
    expect(raiz(fixture).contains(destacado)).toBe(true);
    expect(document.querySelectorAll('[id="RES-01"]')).toHaveLength(1);
  });

  it('/reglas/RES solo lista y cuenta las RES de entidad y enseña la nota de las de campo', async () => {
    const fixture = await crear('RES');
    expect(filas(fixture)).toEqual(['RES-01']);
    const res = items(fixture).find((a) => a.dataset['key'] === 'RES')!;
    expect(res.querySelector('mlt-revision-progreso')).not.toBeNull();
    expect(raiz(fixture).querySelector('mlt-cabecera-panel + mlt-nota')!.textContent).toContain('Las restricciones de campo se ven en Entidades, junto a su campo');
    expect(raiz(fixture).querySelectorAll('mlt-nota')).toHaveLength(1);
  });

  it('la nota de las restricciones de campo solo sale en el tipo RES', async () => {
    const fixture = await crear('VAL');
    expect(raiz(fixture).textContent).not.toContain('Las restricciones de campo');
  });

  it('el avance de RES solo cuenta los ids de las RES de entidad', async () => {
    const fixture = await crear();
    const pagina = fixture.componentInstance as unknown as { grupos(): { tipo: string }[]; idsDe(g: { tipo: string }): string[] };
    expect(pagina.idsDe(pagina.grupos().find((g) => g.tipo === 'RES')!)).toEqual(['RES-01']);
  });

  it('el id de una RES de campo redirige a la fila de su campo en la entidad', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = await crear('RES-02');
    expect(navigate).toHaveBeenCalledWith(['/entidades', 'Cuenta'], { queryParams: { campo: 'saldo' }, replaceUrl: true });
    expect(filas(fixture)).toEqual(['RES-01']);
    expect(flash.destacar).toHaveBeenLastCalledWith(null);
  });

  it('el id de una regla de entidad o de un tipo no redirige', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await crear('RES-01');
    await crear('RES');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('con un id desconocido elige el primer grupo', async () => {
    const fixture = await crear('XX-99');
    expect(activo(fixture)).toEqual(['VAL']);
  });

  it('un tipo sin reglas enseña «No hay reglas de este tipo.»', async () => {
    const fixture = await crear('RN');
    expect(activo(fixture)).toEqual(['RN']);
    expect(filas(fixture)).toEqual([]);
    expect(plurales(fixture)).toEqual([]);
    expect(raiz(fixture).querySelector('mlt-tarjeta')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-nota')!.textContent).toContain('No hay reglas de este tipo.');
  });

  it('al cambiar el id se reutiliza la página y cambia de grupo', async () => {
    const fixture = await crear('VAL');
    fixture.componentRef.setInput('id', 'RES');
    await fixture.whenStable();
    expect(activo(fixture)).toEqual(['RES']);
    fixture.componentRef.setInput('id', undefined);
    await fixture.whenStable();
    expect(activo(fixture)).toEqual(['VAL']);
  });
});
