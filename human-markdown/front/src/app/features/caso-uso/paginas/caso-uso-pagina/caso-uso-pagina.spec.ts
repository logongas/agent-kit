import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { FlashService } from '../../../../core/navegacion/flash.service';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { CasoUsoArtefacto } from '../../componentes/caso-uso/caso-uso';
import { CasoUsoPagina } from './caso-uso-pagina';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [
    {
      id: 'CU-01',
      nombre: 'Consultar mis cuentas',
      actor: 'Cliente',
      actores: ['Cliente'],
      pantallas: ['P-01'],
      pasos: [{ n: '1', texto: 'Entra en Cuentas', pantalla: 'P-01' }],
      escenarios: [{ id: 'ESC-01', nombre: 'Ve sus cuentas', tipo: 'feliz', pasos: [], espera: [{ texto: 'Ve dos cuentas' }] }],
    },
    {
      id: 'CU-02',
      nombre: 'Abrir cuenta',
      actor: 'Cliente',
      actores: ['Cliente'],
      pantallas: ['P-01'],
      pasos: [{ n: '1', texto: 'Entra en Cuentas', pantalla: 'P-01' }],
      escenarios: [{ id: 'ESC-02', nombre: 'Abre una', tipo: 'feliz', pasos: [], espera: [{ texto: 'Ve la cuenta' }] }],
    },
  ],
  pantallas: { lista: [{ id: 'P-01', nombre: 'Mis cuentas', filas: [[[{ tipo: 'titulo', textos: ['Mis cuentas'] }]]] }] },
};

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => k,
  fecha: () => '',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

describe('CasoUsoPagina', () => {
  const m = new Especificacion(json);
  const flash = { destacar: vi.fn() };
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    flash.destacar.mockClear();
    await TestBed.configureTestingModule({
      imports: [CasoUsoPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: FlashService, useValue: flash },
      ],
    }).compileComponents();
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  async function crear(entradas: { id?: string; pestana?: string } = {}) {
    const fixture = TestBed.createComponent(CasoUsoPagina);
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const items = (f: ComponentFixture<unknown>) => [...raiz(f).querySelectorAll<HTMLAnchorElement>('a.c-vista-partida-item')];
  const activos = (f: ComponentFixture<unknown>) => items(f).filter((a) => a.classList.contains('c-vista-partida-item--activo')).map((a) => a.dataset['key']);
  const pane = (f: ComponentFixture<unknown>): CasoUsoArtefacto | undefined => f.debugElement.query(By.directive(CasoUsoArtefacto))?.componentInstance;

  it('se crea', async () => {
    const fixture = await crear({ id: 'CU-01', pestana: 'escenarios' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta el título y un elemento de la lista por caso con su resumen y su enlace', async () => {
    const fixture = await crear({ id: 'CU-01' });
    expect(raiz(fixture).querySelector('mlt-titulo')!.textContent).toContain('Lo que hace cada usuario');
    expect(items(fixture).map((a) => a.dataset['key'])).toEqual(['CU-01', 'CU-02']);
    expect(items(fixture)[0].querySelector('.c-vista-partida-item__sub')!.textContent).toBe('1 paso · 0 alternativas · 1 escenario');
    expect(items(fixture)[1].getAttribute('href')).toBe('/casos/CU-02');
    expect(items(fixture)[0].getAttribute('data-ask')).toBe('caso de uso CU-01 · Consultar mis cuentas');
  });

  it('pone el data-ask de la lista', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('.l-vista-partida__area-lista')!.getAttribute('data-ask')).toBe('lista de casos de uso');
  });

  it('sin parámetros elige el primer caso con la pestaña Flujo', async () => {
    const fixture = await crear();
    expect(activos(fixture)).toEqual(['CU-01']);
    expect(pane(fixture)!.artefacto().id).toBe('CU-01');
    expect(pane(fixture)!.pestana()).toBe('flujo');
  });

  it('con un id desconocido elige el primer caso', async () => {
    const fixture = await crear({ id: 'CU-99' });
    expect(pane(fixture)!.artefacto().id).toBe('CU-01');
  });

  it('con un CU elige ese caso y marca activo su elemento', async () => {
    const fixture = await crear({ id: 'CU-02' });
    expect(activos(fixture)).toEqual(['CU-02']);
    expect(pane(fixture)!.artefacto().id).toBe('CU-02');
  });

  it('con la pestaña escenarios de la URL abre Escenarios', async () => {
    const fixture = await crear({ id: 'CU-01', pestana: 'escenarios' });
    expect(pane(fixture)!.pestana()).toBe('escenarios');
    expect(raiz(fixture).querySelector('mlt-escenarios mlt-escenario')).not.toBeNull();
  });

  it('un ESC elige su caso, abre Escenarios y llama a flash con el id del escenario', async () => {
    const fixture = await crear({ id: 'ESC-02' });
    expect(pane(fixture)!.artefacto().id).toBe('CU-02');
    expect(pane(fixture)!.pestana()).toBe('escenarios');
    expect(activos(fixture)).toEqual(['CU-02']);
    expect(flash.destacar).toHaveBeenLastCalledWith('ESC-02');
  });

  it('un CU llama a flash con null', async () => {
    await crear({ id: 'CU-01' });
    expect(flash.destacar).toHaveBeenLastCalledWith(null);
  });

  it('recuerda la pestaña al cambiar de caso sin pestaña en la URL', async () => {
    const fixture = await crear({ id: 'CU-01', pestana: 'escenarios' });
    fixture.componentRef.setInput('id', 'CU-02');
    fixture.componentRef.setInput('pestana', undefined);
    await fixture.whenStable();
    expect(pane(fixture)!.artefacto().id).toBe('CU-02');
    expect(pane(fixture)!.pestana()).toBe('escenarios');
    expect(items(fixture)[0].getAttribute('href')).toBe('/casos/CU-01/escenarios');
  });

  it('con la pestaña recordada flujo los enlaces de la lista no llevan pestaña', async () => {
    const fixture = await crear({ id: 'CU-01' });
    expect(items(fixture).map((a) => a.getAttribute('href'))).toEqual(['/casos/CU-01', '/casos/CU-02']);
  });

  it('elegir una pestaña en el panel navega con replaceUrl y recuerda la pestaña', async () => {
    const fixture = await crear({ id: 'CU-01' });
    pane(fixture)!.pestana.set('escenarios');
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/casos', 'CU-01', 'escenarios'], { replaceUrl: true });
    expect(items(fixture)[1].getAttribute('href')).toBe('/casos/CU-02/escenarios');
  });

  it('elegir Flujo navega a la ruta sin pestaña', async () => {
    const fixture = await crear({ id: 'CU-02', pestana: 'escenarios' });
    pane(fixture)!.pestana.set('flujo');
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/casos', 'CU-02'], { replaceUrl: true });
  });

  it('sin casos enseña «No hay nada que mostrar.» y ningún panel', async () => {
    const vacio = new Especificacion({ ...json, casosUso: [] });
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [CasoUsoPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m: vacio, modelo: signal(vacio) } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: FlashService, useValue: flash },
      ],
    }).compileComponents();
    const fixture = await crear();
    expect(items(fixture)).toHaveLength(0);
    expect(pane(fixture)).toBeUndefined();
    expect(raiz(fixture).querySelector('mlt-nota')!.textContent).toContain('No hay nada que mostrar.');
  });
});
