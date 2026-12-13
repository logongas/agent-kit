import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { DiagramaVista, Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { PosicionesService } from '../../../../core/vista/posiciones.service';
import { Diagrama } from '../../../../shared/ui/componentes/diagrama/diagrama';
import { DiagramaPantallas } from './diagrama-pantallas';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [],
  pantallas: {
    lista: [
      {
        id: 'P-01',
        nombre: 'Mis cuentas',
        affordances: [{ nombre: 'Ver cuenta', destino: 'P-02' }],
        filas: [[[{ tipo: 'titulo', textos: ['Mis cuentas'] }]]],
      },
      {
        id: 'P-02',
        nombre: 'Detalle de cuenta',
        affordances: [{ nombre: 'Volver', destino: 'P-01' }],
        filas: [[[{ tipo: 'titulo', textos: ['Detalle'] }]]],
      },
      { id: 'P-03', nombre: 'Aparte', filas: [[[{ tipo: 'titulo', textos: ['Aparte'] }]]] },
    ],
    diagramas: [{ nombre: 'Cuentas', pantallas: ['P-01', 'P-02', 'P-99'] }],
  },
};

describe('DiagramaPantallas', () => {
  const m = new Especificacion(json);
  const posiciones = { posiciones: vi.fn<(clave: string) => null>(() => null), guardar: vi.fn() };
  const revisionFalsa = {
    has: () => true,
    estado: () => 'no',
    que: (k: string) => k,
    fecha: () => '',
    progreso: () => ({ hechos: 1, total: 2 }),
    toggle: () => undefined,
  };
  const [declarado] = m.diagramasDe('pantallas');
  /** El que lo tiene todo: el que sale cuando no hay ninguno declarado. */
  const [completo] = new Especificacion({ ...json, pantallas: { ...json.pantallas, diagramas: [] } }).diagramasDe('pantallas');

  beforeEach(async () => {
    posiciones.posiciones.mockClear();
    posiciones.guardar.mockClear();
    await TestBed.configureTestingModule({
      imports: [DiagramaPantallas],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: PosicionesService, useValue: posiciones },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(diagrama: DiagramaVista) {
    const fixture = TestBed.createComponent(DiagramaPantallas);
    fixture.componentRef.setInput('diagrama', diagrama);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const cajas = (f: { nativeElement: unknown }) => [...raiz(f).querySelectorAll<HTMLElement>('.c-diagrama__caja')];
  const caja = (f: { nativeElement: unknown }, id: string) => raiz(f).querySelector<HTMLElement>(`.c-diagrama__caja[data-id="${id}"]`)!;
  const lienzo = (f: ComponentFixture<unknown>): Diagrama => f.debugElement.query(By.directive(Diagrama)).componentInstance;

  it('se crea', async () => {
    const fixture = await crear(completo);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el modelo de prueba separa lo declarado de lo que falta', () => {
    expect(declarado).toMatchObject({ nombre: 'Cuentas', items: ['P-01', 'P-02'], faltan: ['P-99'], completo: false });
    expect(completo.items).toEqual(['P-01', 'P-02', 'P-03']);
    expect(completo.completo).toBe(true);
  });

  it('pinta una tarjeta de pantalla por cada pantalla del diagrama', async () => {
    const fixture = await crear(completo);
    expect(cajas(fixture).map((c) => c.dataset['id'])).toEqual(['P-01', 'P-02', 'P-03']);
    expect(caja(fixture, 'P-02').querySelector('mlt-tarjeta-pantalla')!.textContent).toContain('Detalle de cuenta');
    expect(cajas(fixture).every((c) => c.querySelector('mlt-tarjeta-pantalla') !== null)).toBe(true);
  });

  it('las tarjetas enseñan el progreso de revisado', async () => {
    const fixture = await crear(completo);
    expect(caja(fixture, 'P-01').querySelector('mlt-revision-progreso')).not.toBeNull();
  });

  it('un diagrama declarado solo pinta las pantallas que existen', async () => {
    const fixture = await crear(declarado);
    expect(cajas(fixture).map((c) => c.dataset['id'])).toEqual(['P-01', 'P-02']);
  });

  it('con pantallas que faltan enseña el aviso con sus ids', async () => {
    const fixture = await crear(declarado);
    const aviso = raiz(fixture).querySelector('mlt-aviso')!;
    expect(aviso.textContent).toContain('No existe en la spec');
    expect(aviso.textContent).toContain('P-99');
  });

  it('sin pantallas que falten no hay aviso', async () => {
    const fixture = await crear(completo);
    expect(raiz(fixture).querySelector('mlt-aviso')).toBeNull();
  });

  it('el diagrama lleva data-ask con el nombre del diagrama', async () => {
    const fixture = await crear(declarado);
    expect(raiz(fixture).querySelector('.c-diagrama')!.getAttribute('data-ask')).toBe('diagrama «Cuentas»');
  });

  it('el diagrama es dirigido y su raíz es la primera pantalla', async () => {
    const fixture = await crear(declarado);
    expect(lienzo(fixture).directional()).toBe(true);
    expect(lienzo(fixture).roots()).toEqual(['P-01']);
  });

  it('las aristas salen de los affordances con destino dentro del diagrama (ida y vuelta fundidas)', async () => {
    const fixture = await crear(declarado);
    expect(lienzo(fixture).aristas()).toEqual([{ from: 'P-01', to: 'P-02', label: 'Ver cuenta', both: true, labelBack: 'Volver' }]);
  });

  it('sin diagramas declarados usa la clave diagramas-pantallas', async () => {
    await crear(completo);
    expect(posiciones.posiciones).toHaveBeenCalledWith('diagramas-pantallas');
    expect(posiciones.posiciones).not.toHaveBeenCalledWith(expect.stringContaining('diagramas-pantallas/'));
  });

  it('un diagrama declarado usa la clave diagramas-pantallas/<nombre>', async () => {
    await crear(declarado);
    expect(posiciones.posiciones).toHaveBeenCalledWith('diagramas-pantallas/Cuentas');
  });

  it('al cambiar las posiciones las guarda con la clave del diagrama', async () => {
    const fixture = await crear(completo);
    const nuevas = { 'P-01': { x: 1, y: 2 } };
    lienzo(fixture).posicionesCambiadas.emit(nuevas);
    expect(posiciones.guardar).toHaveBeenCalledWith('diagramas-pantallas', nuevas);
  });

  it('pulsar una caja emite pantallaPulsada con su id', async () => {
    const fixture = await crear(completo);
    const emitidas: string[] = [];
    fixture.componentInstance.pantallaPulsada.subscribe((id) => emitidas.push(id));
    caja(fixture, 'P-03').click();
    caja(fixture, 'P-01').querySelector<HTMLElement>('mlt-tarjeta-pantalla')!.click();
    expect(emitidas).toEqual(['P-03', 'P-01']);
  });

  it('resaltar marca la caja y resaltar(null) lo quita', async () => {
    const fixture = await crear(completo);
    fixture.componentInstance.resaltar('P-02');
    await fixture.whenStable();
    expect(caja(fixture, 'P-02').classList).toContain('c-diagrama__caja--sel');
    expect(caja(fixture, 'P-01').classList).not.toContain('c-diagrama__caja--sel');
    fixture.componentInstance.resaltar(null);
    await fixture.whenStable();
    expect(caja(fixture, 'P-02').classList).not.toContain('c-diagrama__caja--sel');
  });
});
