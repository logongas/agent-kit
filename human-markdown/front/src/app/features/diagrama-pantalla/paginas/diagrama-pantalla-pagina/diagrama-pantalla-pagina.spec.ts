import { Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { PosicionesService } from '../../../../core/vista/posiciones.service';
import { DialogoPantallaService } from '../../../pantalla/dialogos/dialogo-pantalla/dialogo-pantalla-service';
import { DiagramaPantallaPagina } from './diagrama-pantalla-pagina';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [],
  pantallas: {
    lista: [
      { id: 'P-01', nombre: 'Mis cuentas', affordances: [{ nombre: 'Ver cuenta', destino: 'P-02' }], filas: [[[{ tipo: 'titulo', textos: ['Mis cuentas'] }]]] },
      { id: 'P-02', nombre: 'Detalle', affordances: [{ nombre: 'Volver', destino: 'P-01' }], filas: [[[{ tipo: 'titulo', textos: ['Detalle'] }]]] },
      { id: 'P-03', nombre: 'Aparte', filas: [[[{ tipo: 'titulo', textos: ['Aparte'] }]]] },
    ],
    diagramas: [
      { nombre: 'Cuentas', pantallas: ['P-01', 'P-02'] },
      { nombre: 'Resto', pantallas: ['P-03'] },
    ],
  },
};

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => k,
  fecha: () => '',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

describe('DiagramaPantallaPagina', () => {
  const m = new Especificacion(json);
  const personalizada = vi.fn<(clave: string) => boolean>(() => false);
  const posiciones = { posiciones: vi.fn<(clave: string) => null>(() => null), guardar: vi.fn(), personalizada, olvidar: vi.fn() };
  let navegar: ReturnType<typeof vi.spyOn>;
  /** El diálogo falso: `afterClosed` es un `Subject` que el test emite para simular que la persona lo cierra. */
  let cerrado: Subject<unknown>;
  const cerrarDialogo = vi.fn();
  const abrirDialogo = vi.fn();

  beforeEach(async () => {
    personalizada.mockReset().mockReturnValue(false);
    cerrado = new Subject();
    cerrarDialogo.mockReset();
    abrirDialogo.mockReset().mockImplementation(() => ({ close: cerrarDialogo, afterClosed: () => cerrado.asObservable() }));
    await TestBed.configureTestingModule({
      imports: [DiagramaPantallaPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: PosicionesService, useValue: posiciones },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: DialogoPantallaService, useValue: { open: abrirDialogo } },
      ],
    }).compileComponents();
    navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  async function crear(entradas: { diagrama?: string; pantalla?: string } = {}) {
    const fixture = TestBed.createComponent(DiagramaPantallaPagina);
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const items = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll<HTMLElement>('mlt-vista-partida-item'));
  const activo = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-vista-partida-item--activo')?.getAttribute('data-key');
  const cajas = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll<HTMLElement>('.c-diagrama__caja')).map((c) => c.dataset['id']);
  const caja = (f: { nativeElement: unknown }, id: string) => raiz(f).querySelector<HTMLElement>(`.c-diagrama__caja[data-id="${id}"]`)!;

  it('se crea sin parámetros', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('se crea con setInput(diagrama)', async () => {
    const fixture = await crear({ diagrama: 'Resto' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('se crea con setInput(pantalla)', async () => {
    const fixture = await crear({ pantalla: 'P-01' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el h1 es «Diagramas de pantallas»', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('h1')!.textContent).toContain('Diagramas de pantallas');
  });

  it('la lista tiene los diagramas declarados y el completo, con su recuento', async () => {
    const fixture = await crear();
    const lista = items(fixture);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__titulo')!.textContent)).toEqual(['Cuentas', 'Resto', 'Diagrama completo']);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__sub')!.textContent)).toEqual(['2 pantallas', '1 pantalla', '3 pantallas']);
  });

  it('cada elemento de la lista lleva data-ask con el nombre del diagrama entre comillas «»', async () => {
    const fixture = await crear();
    const asks = items(fixture).map((i) => i.querySelector('a')!.getAttribute('data-ask'));
    expect(asks).toEqual(['diagrama «Cuentas»', 'diagrama «Resto»', 'diagrama «Diagrama completo»']);
  });

  it('los enlaces de la lista van a /diagramas-pantallas/<diagrama>', async () => {
    const fixture = await crear();
    const hrefs = items(fixture).map((i) => decodeURIComponent(i.querySelector('a')!.getAttribute('href')!));
    expect(hrefs).toEqual(['/diagramas-pantallas/Cuentas', '/diagramas-pantallas/Resto', '/diagramas-pantallas/Diagrama completo']);
  });

  it('cada elemento lleva el progreso de sus pantallas', async () => {
    const fixture = await crear();
    expect(items(fixture).every((i) => i.querySelector('mlt-revision-progreso') !== null)).toBe(true);
  });

  it('sin parámetros está activo el primer diagrama y pinta sus cajas', async () => {
    const fixture = await crear();
    expect(activo(fixture)).toBe('Cuentas');
    expect(cajas(fixture)).toEqual(['P-01', 'P-02']);
  });

  it('con el diagrama de la URL está activo ese diagrama', async () => {
    const fixture = await crear({ diagrama: 'Resto' });
    expect(activo(fixture)).toBe('Resto');
    expect(cajas(fixture)).toEqual(['P-03']);
  });

  it('el diagrama completo se elige por su nombre, con espacios', async () => {
    const fixture = await crear({ diagrama: 'Diagrama completo' });
    expect(activo(fixture)).toBe('Diagrama completo');
    expect(cajas(fixture)).toEqual(['P-01', 'P-02', 'P-03']);
  });

  it('un diagrama desconocido elige el primero', async () => {
    const fixture = await crear({ diagrama: 'Nada' });
    expect(activo(fixture)).toBe('Cuentas');
  });

  it('con una pantalla que sale en el diagrama de la URL se queda en él', async () => {
    const fixture = await crear({ diagrama: 'Cuentas', pantalla: 'P-02' });
    expect(activo(fixture)).toBe('Cuentas');
  });

  it('con una pantalla que no sale en el diagrama de la URL pasa al primero que la tiene', async () => {
    const fixture = await crear({ diagrama: 'Cuentas', pantalla: 'P-03' });
    expect(activo(fixture)).toBe('Resto');
  });

  it('con solo la pantalla elige el primer diagrama que la tiene', async () => {
    const fixture = await crear({ pantalla: 'P-03' });
    expect(activo(fixture)).toBe('Resto');
    expect(cajas(fixture)).toEqual(['P-03']);
  });

  it('con una pantalla resalta su caja', async () => {
    const fixture = await crear({ diagrama: 'Cuentas', pantalla: 'P-01' });
    await fixture.whenStable();
    expect(caja(fixture, 'P-01').classList).toContain('c-diagrama__caja--sel');
    expect(caja(fixture, 'P-02').classList).not.toContain('c-diagrama__caja--sel');
  });

  it('sin pantalla no resalta ninguna caja', async () => {
    const fixture = await crear({ diagrama: 'Cuentas' });
    expect(raiz(fixture).querySelector('.c-diagrama__caja--sel')).toBeNull();
  });

  it('al quitar la pantalla deja de resaltar la caja', async () => {
    const fixture = await crear({ diagrama: 'Cuentas', pantalla: 'P-01' });
    fixture.componentRef.setInput('pantalla', undefined);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('.c-diagrama__caja--sel')).toBeNull();
  });

  it('la cabecera del panel es el nombre del diagrama activo, con su check', async () => {
    const fixture = await crear({ diagrama: 'Resto' });
    const cabecera = raiz(fixture).querySelector('mlt-cabecera-panel')!;
    expect(cabecera.querySelector('h2')!.textContent!.trim()).toBe('Resto');
    expect(cabecera.querySelector('mlt-revision-check')).not.toBeNull();
  });

  it('la colocación automática usa la clave de posiciones del diagrama activo', async () => {
    await crear({ diagrama: 'Resto' });
    expect(personalizada).toHaveBeenCalledWith('diagramas-pantallas/Resto');
  });

  it('la clave de posiciones del diagrama completo no lleva el nombre', async () => {
    await crear({ diagrama: 'Diagrama completo' });
    expect(personalizada).toHaveBeenCalledWith('diagramas-pantallas');
  });

  it('el botón de colocación automática solo se ve con posiciones personalizadas', async () => {
    const oculto = await crear({ diagrama: 'Resto' });
    expect(raiz(oculto).querySelector<HTMLElement>('mlt-colocacion-automatica')!.hidden).toBe(true);

    personalizada.mockReturnValue(true);
    const visible = await crear({ diagrama: 'Resto' });
    expect(raiz(visible).querySelector<HTMLElement>('mlt-colocacion-automatica')!.hidden).toBe(false);
  });

  describe('abrirDetalle', () => {
    it('pulsar una caja navega al mismo diagrama con ?pantalla=<id>', async () => {
      const fixture = await crear({ diagrama: 'Cuentas' });
      caja(fixture, 'P-02').click();
      expect(navegar).toHaveBeenCalledTimes(1);
      expect(navegar).toHaveBeenCalledWith(['/diagramas-pantallas', 'Cuentas'], { queryParams: { pantalla: 'P-02' } });
    });

    it('en el diagrama completo navega con el nombre del completo', async () => {
      const fixture = await crear({ diagrama: 'Diagrama completo' });
      caja(fixture, 'P-03').click();
      expect(navegar).toHaveBeenCalledWith(['/diagramas-pantallas', 'Diagrama completo'], { queryParams: { pantalla: 'P-03' } });
    });

    it('sin diagrama en la URL navega al diagrama activo (el primero)', async () => {
      const fixture = await crear();
      caja(fixture, 'P-01').click();
      expect(navegar).toHaveBeenCalledWith(['/diagramas-pantallas', 'Cuentas'], { queryParams: { pantalla: 'P-01' } });
    });

    it('llamado directamente usa el diagrama activo', async () => {
      const fixture = await crear({ diagrama: 'Resto' });
      (fixture.componentInstance as unknown as { abrirDetalle(n: string): void }).abrirDetalle('P-03');
      expect(navegar).toHaveBeenCalledWith(['/diagramas-pantallas', 'Resto'], { queryParams: { pantalla: 'P-03' } });
    });
  });

  describe('detalle en un diálogo', () => {
    const pantallaDe = (llamada: number) => (abrirDialogo.mock.calls[llamada][1] as Signal<{ id: string } | null>)()?.id;

    it('sin ?pantalla= no abre ningún diálogo', async () => {
      await crear({ diagrama: 'Cuentas' });
      expect(abrirDialogo).not.toHaveBeenCalled();
    });

    it('con ?pantalla= abre el diálogo «Pantalla» con la señal de la pantalla', async () => {
      await crear({ diagrama: 'Cuentas', pantalla: 'P-02' });
      expect(abrirDialogo).toHaveBeenCalledTimes(1);
      expect(abrirDialogo.mock.calls[0][0]).toEqual({ titulo: 'Pantalla' });
      expect(pantallaDe(0)).toBe('P-02');
    });

    it('un id que no existe en la spec no abre ningún diálogo ni lanza', async () => {
      await crear({ diagrama: 'Cuentas', pantalla: 'P-99' });
      expect(abrirDialogo).not.toHaveBeenCalled();
    });

    it('un id que no es una pantalla (una entidad) no abre ningún diálogo', async () => {
      await crear({ diagrama: 'Cuentas', pantalla: 'Cuenta' });
      expect(abrirDialogo).not.toHaveBeenCalled();
    });

    it('pulsar una caja solo navega (el diálogo lo abre la URL, no el clic)', async () => {
      const fixture = await crear({ diagrama: 'Cuentas' });
      caja(fixture, 'P-02').click();
      expect(navegar).toHaveBeenCalledTimes(1);
      expect(abrirDialogo).not.toHaveBeenCalled();
    });

    it('al llegar la pantalla a la URL con la página ya creada, abre el diálogo', async () => {
      const fixture = await crear({ diagrama: 'Cuentas' });
      fixture.componentRef.setInput('pantalla', 'P-01');
      await fixture.whenStable();
      expect(abrirDialogo).toHaveBeenCalledTimes(1);
      expect(pantallaDe(0)).toBe('P-01');
    });

    it('cambiar la pantalla de la URL no abre otro diálogo y la señal pasa a la nueva', async () => {
      const fixture = await crear({ diagrama: 'Cuentas', pantalla: 'P-01' });
      fixture.componentRef.setInput('pantalla', 'P-02');
      await fixture.whenStable();
      expect(abrirDialogo).toHaveBeenCalledTimes(1);
      expect(cerrarDialogo).not.toHaveBeenCalled();
      expect(pantallaDe(0)).toBe('P-02');
      expect(navegar).not.toHaveBeenCalled();
    });

    it('cuando la persona cierra el diálogo navega al diagrama sin parámetro y con replaceUrl', async () => {
      await crear({ diagrama: 'Cuentas', pantalla: 'P-01' });
      cerrado.next(undefined);
      expect(navegar).toHaveBeenCalledTimes(1);
      expect(navegar).toHaveBeenCalledWith(['/diagramas-pantallas', 'Cuentas'], { replaceUrl: true });
    });

    it('cerrar desde un diagrama que no era el de la URL vuelve al diagrama activo', async () => {
      await crear({ diagrama: 'Cuentas', pantalla: 'P-03' });
      cerrado.next(undefined);
      expect(navegar).toHaveBeenCalledWith(['/diagramas-pantallas', 'Resto'], { replaceUrl: true });
    });

    it('quitar la pantalla de la URL (atrás) cierra el diálogo sin navegar', async () => {
      const fixture = await crear({ diagrama: 'Cuentas', pantalla: 'P-01' });
      fixture.componentRef.setInput('pantalla', undefined);
      await fixture.whenStable();
      expect(cerrarDialogo).toHaveBeenCalledTimes(1);
      cerrado.next(undefined);
      expect(navegar).not.toHaveBeenCalled();
    });

    it('al destruir la página cierra el diálogo y no navega', async () => {
      const fixture = await crear({ diagrama: 'Cuentas', pantalla: 'P-01' });
      fixture.destroy();
      expect(cerrarDialogo).toHaveBeenCalledTimes(1);
      cerrado.next(undefined);
      expect(navegar).not.toHaveBeenCalled();
    });
  });
});
