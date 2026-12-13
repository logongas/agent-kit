import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { DiagramaVista, Especificacion } from '../../../../core/spec/modelo';
import { RevisionService } from '../../../../core/revision/revision.service';
import { SpecService } from '../../../../core/spec/spec.service';
import { PosicionesService } from '../../../../core/vista/posiciones.service';
import { Diagrama } from '../../../../shared/ui/componentes/diagrama/diagrama';
import { DiagramaEntidades } from './diagrama-entidades';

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
        campos: [
          { nombre: 'id', tipo: 'entero' },
          { nombre: 'iban', tipo: 'texto', tamano: 24 },
          { nombre: 'saldo', tipo: 'decimal', calculado: true },
        ],
        relaciones: [{ verbo: 'pertenece a', cardinalidad: 'N..1', destino: 'Cliente' }],
        restricciones: [{ id: 'VAL-01', texto: 'El IBAN es válido', campo: 'iban' }],
      },
      { nombre: 'Cliente', campos: [{ nombre: 'id', tipo: 'entero' }, { nombre: 'nombre', tipo: 'texto' }] },
    ],
    diagramas: [{ nombre: 'Núcleo', entidades: ['Cuenta', 'Fantasma'] }],
  },
  casosUso: [],
  pantallas: { lista: [] },
};

describe('DiagramaEntidades', () => {
  const m = new Especificacion(json);
  const posiciones = { posiciones: vi.fn<(clave: string) => null>(() => null), guardar: vi.fn() };
  const revisionFalsa = {
    has: () => true,
    estado: () => 'no',
    que: (k: string) => k,
    fecha: () => '',
    progreso: () => ({ hechos: 0, total: 1 }),
    toggle: () => undefined,
  };
  const [declarado] = m.diagramasDe('entidades');
  /** El que lo tiene todo: el que sale cuando no hay ninguno declarado. */
  const [completo] = new Especificacion({ ...json, datos: { ...json.datos, diagramas: [] } }).diagramasDe('entidades');

  beforeEach(async () => {
    posiciones.posiciones.mockClear();
    posiciones.guardar.mockClear();
    await TestBed.configureTestingModule({
      imports: [DiagramaEntidades],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: PosicionesService, useValue: posiciones },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(diagrama: DiagramaVista) {
    const fixture = TestBed.createComponent(DiagramaEntidades);
    fixture.componentRef.setInput('diagrama', diagrama);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const cajas = (f: { nativeElement: unknown }) => [...raiz(f).querySelectorAll<HTMLElement>('.c-diagrama__caja')];
  const caja = (f: { nativeElement: unknown }, id: string) => raiz(f).querySelector<HTMLElement>(`.c-diagrama__caja[data-id="${id}"]`)!;

  it('se crea', async () => {
    const fixture = await crear(completo);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el modelo de prueba separa lo declarado de lo que falta', () => {
    expect(declarado).toMatchObject({ nombre: 'Núcleo', items: ['Cuenta'], faltan: ['Fantasma'], completo: false });
    expect(completo).toMatchObject({ nombre: 'Todas las entidades', items: ['Cuenta', 'Cliente'], completo: true });
  });

  it('pinta una caja por entidad del diagrama con su nombre y su data-ask', async () => {
    const fixture = await crear(completo);
    expect(cajas(fixture).map((c) => c.dataset['id'])).toEqual(['Cuenta', 'Cliente']);
    const entidad = caja(fixture, 'Cuenta').querySelector('.c-diagrama-entidades__entidad')!;
    expect(entidad.getAttribute('data-ask')).toBe('entidad Cuenta');
    expect(entidad.querySelector('.c-diagrama-entidades__cabecera b')!.textContent!.trim()).toBe('Cuenta');
  });

  it('un diagrama declarado solo pinta las entidades que existen', async () => {
    const fixture = await crear(declarado);
    expect(cajas(fixture).map((c) => c.dataset['id'])).toEqual(['Cuenta']);
  });

  it('lista los campos con su tipo y marca el calculado en cursiva', async () => {
    const fixture = await crear(completo);
    const campos = [...caja(fixture, 'Cuenta').querySelectorAll('.c-diagrama-entidades__campo')];
    expect(campos.length).toBe(3);
    expect(campos[1].textContent).toContain('iban');
    expect(campos[1].textContent).toContain('texto(24)');
    expect(campos[1].querySelector('b')).not.toBeNull();
    expect(campos[1].classList.contains('c-diagrama-entidades__campo--calculado')).toBe(false);
    expect(campos[2].classList.contains('c-diagrama-entidades__campo--calculado')).toBe(true);
    expect(campos[2].querySelector('i')!.textContent).toBe('saldo');
    expect(campos[2].querySelector('b')).toBeNull();
  });

  it('el punto de regla solo sale en el campo que tiene alguna', async () => {
    const fixture = await crear(completo);
    const campos = [...caja(fixture, 'Cuenta').querySelectorAll('.c-diagrama-entidades__campo')];
    expect(campos.map((c) => c.querySelector('mlt-punto') !== null)).toEqual([false, true, false]);
    expect(caja(fixture, 'Cliente').querySelector('mlt-punto')).toBeNull();
  });

  it('pone el progreso de revisado de la entidad en su cabecera', async () => {
    const fixture = await crear(completo);
    expect(caja(fixture, 'Cuenta').querySelector('mlt-revision-progreso')).not.toBeNull();
  });

  it('con entidades que faltan enseña el aviso con sus nombres', async () => {
    const fixture = await crear(declarado);
    const aviso = raiz(fixture).querySelector('mlt-aviso')!;
    expect(aviso.textContent).toContain('No existe en la spec');
    expect(aviso.textContent).toContain('Fantasma');
  });

  it('sin entidades que falten no hay aviso', async () => {
    const fixture = await crear(completo);
    expect(raiz(fixture).querySelector('mlt-aviso')).toBeNull();
  });

  it('el diagrama lleva data-ask con el nombre del diagrama', async () => {
    const fixture = await crear(declarado);
    expect(raiz(fixture).querySelector('.c-diagrama')!.getAttribute('data-ask')).toBe('diagrama «Núcleo»');
  });

  it('sin diagramas declarados guarda y lee las posiciones con la clave diagramas-entidades', async () => {
    await crear(completo);
    expect(posiciones.posiciones).toHaveBeenCalledWith('diagramas-entidades');
    expect(posiciones.posiciones).not.toHaveBeenCalledWith(expect.stringContaining('diagramas-entidades/'));
  });

  it('un diagrama declarado usa la clave diagramas-entidades/<nombre>', async () => {
    await crear(declarado);
    expect(posiciones.posiciones).toHaveBeenCalledWith('diagramas-entidades/Núcleo');
  });

  it('pasa al lienzo las posiciones guardadas', async () => {
    posiciones.posiciones.mockReturnValue({ Cuenta: { x: 5, y: 7 } } as never);
    const fixture = await crear(completo);
    expect(fixture.debugElement.query(By.directive(Diagrama)).componentInstance.posicionesGuardadas()).toEqual({
      Cuenta: { x: 5, y: 7 },
    });
    posiciones.posiciones.mockReturnValue(null);
  });

  it('al cambiar las posiciones las guarda con la clave del diagrama', async () => {
    const fixture = await crear(declarado);
    const nuevas = { Cuenta: { x: 10, y: 20 } };
    fixture.debugElement.query(By.directive(Diagrama)).componentInstance.posicionesCambiadas.emit(nuevas);
    expect(posiciones.guardar).toHaveBeenCalledWith('diagramas-entidades/Núcleo', nuevas);
  });

  it('pulsar una caja emite entidadPulsada con su nombre', async () => {
    const fixture = await crear(completo);
    const emitidas: string[] = [];
    fixture.componentInstance.entidadPulsada.subscribe((n) => emitidas.push(n));
    caja(fixture, 'Cliente').click();
    caja(fixture, 'Cuenta').querySelector<HTMLElement>('b')!.click();
    expect(emitidas).toEqual(['Cliente', 'Cuenta']);
  });

  it('resaltar marca la caja y resaltar(null) lo quita', async () => {
    const fixture = await crear(completo);
    fixture.componentInstance.resaltar('Cuenta');
    await fixture.whenStable();
    expect(caja(fixture, 'Cuenta').classList).toContain('c-diagrama__caja--sel');
    expect(caja(fixture, 'Cliente').classList).not.toContain('c-diagrama__caja--sel');
    fixture.componentInstance.resaltar(null);
    await fixture.whenStable();
    expect(caja(fixture, 'Cuenta').classList).not.toContain('c-diagrama__caja--sel');
  });
});
