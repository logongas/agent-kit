import { Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { PosicionesService } from '../../../../core/vista/posiciones.service';
import { DialogoEntidadService } from '../../../entidad/dialogos/dialogo-entidad/dialogo-entidad-service';
import { DiagramaEntidadPagina } from './diagrama-entidad-pagina';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'id', tipo: 'entero' }],
        relaciones: [{ verbo: 'pertenece a', cardinalidad: 'N..1', destino: 'Cliente' }],
      },
      { nombre: 'Cliente', campos: [{ nombre: 'id', tipo: 'entero' }] },
      { nombre: 'Banco', campos: [{ nombre: 'id', tipo: 'entero' }] },
    ],
    diagramas: [
      { nombre: 'Núcleo', entidades: ['Cuenta', 'Cliente'] },
      { nombre: 'Aparte', entidades: ['Banco'] },
    ],
  },
  casosUso: [],
  pantallas: { lista: [] },
};

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => k,
  fecha: () => '',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

describe('DiagramaEntidadPagina', () => {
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
      imports: [DiagramaEntidadPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: PosicionesService, useValue: posiciones },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: DialogoEntidadService, useValue: { open: abrirDialogo } },
      ],
    }).compileComponents();
    navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  async function crear(entradas: { diagrama?: string; entidad?: string } = {}) {
    const fixture = TestBed.createComponent(DiagramaEntidadPagina);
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
    const fixture = await crear({ diagrama: 'Aparte' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('se crea con setInput(entidad)', async () => {
    const fixture = await crear({ entidad: 'Cuenta' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el h1 es «Diagramas de entidades»', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('h1')!.textContent).toContain('Diagramas de entidades');
  });

  it('la lista tiene los diagramas declarados y el completo, con su recuento', async () => {
    const fixture = await crear();
    const lista = items(fixture);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__titulo')!.textContent)).toEqual(['Núcleo', 'Aparte', 'Diagrama completo']);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__sub')!.textContent)).toEqual(['2 entidades', '1 entidad', '3 entidades']);
  });

  it('cada elemento de la lista lleva data-ask con el nombre del diagrama entre comillas «»', async () => {
    const fixture = await crear();
    const asks = items(fixture).map((i) => i.querySelector('a')!.getAttribute('data-ask'));
    expect(asks).toEqual(['diagrama «Núcleo»', 'diagrama «Aparte»', 'diagrama «Diagrama completo»']);
  });

  it('los enlaces de la lista van a /diagramas-entidades/<diagrama>', async () => {
    const fixture = await crear();
    const hrefs = items(fixture).map((i) => decodeURIComponent(i.querySelector('a')!.getAttribute('href')!));
    expect(hrefs).toEqual(['/diagramas-entidades/Núcleo', '/diagramas-entidades/Aparte', '/diagramas-entidades/Diagrama completo']);
  });

  it('cada elemento lleva el progreso de sus entidades', async () => {
    const fixture = await crear();
    expect(items(fixture).every((i) => i.querySelector('mlt-revision-progreso') !== null)).toBe(true);
  });

  it('sin parámetros está activo el primer diagrama y pinta sus cajas', async () => {
    const fixture = await crear();
    expect(activo(fixture)).toBe('Núcleo');
    expect(cajas(fixture)).toEqual(['Cuenta', 'Cliente']);
  });

  it('con el diagrama de la URL está activo ese diagrama', async () => {
    const fixture = await crear({ diagrama: 'Aparte' });
    expect(activo(fixture)).toBe('Aparte');
    expect(cajas(fixture)).toEqual(['Banco']);
  });

  it('el diagrama completo se elige por su nombre, con espacios', async () => {
    const fixture = await crear({ diagrama: 'Diagrama completo' });
    expect(activo(fixture)).toBe('Diagrama completo');
    expect(cajas(fixture)).toEqual(['Cuenta', 'Cliente', 'Banco']);
  });

  it('un diagrama desconocido elige el primero', async () => {
    const fixture = await crear({ diagrama: 'Nada' });
    expect(activo(fixture)).toBe('Núcleo');
  });

  it('con una entidad que sale en el diagrama de la URL se queda en él', async () => {
    const fixture = await crear({ diagrama: 'Núcleo', entidad: 'Cliente' });
    expect(activo(fixture)).toBe('Núcleo');
  });

  it('con una entidad que no sale en el diagrama de la URL pasa al primero que la tiene', async () => {
    const fixture = await crear({ diagrama: 'Núcleo', entidad: 'Banco' });
    expect(activo(fixture)).toBe('Aparte');
  });

  it('con solo la entidad elige el primer diagrama que la tiene', async () => {
    const fixture = await crear({ entidad: 'Banco' });
    expect(activo(fixture)).toBe('Aparte');
    expect(cajas(fixture)).toEqual(['Banco']);
  });

  it('con una entidad resalta su caja', async () => {
    const fixture = await crear({ diagrama: 'Núcleo', entidad: 'Cuenta' });
    await fixture.whenStable();
    expect(caja(fixture, 'Cuenta').classList).toContain('c-diagrama__caja--sel');
    expect(caja(fixture, 'Cliente').classList).not.toContain('c-diagrama__caja--sel');
  });

  it('sin entidad no resalta ninguna caja', async () => {
    const fixture = await crear({ diagrama: 'Núcleo' });
    expect(raiz(fixture).querySelector('.c-diagrama__caja--sel')).toBeNull();
  });

  it('al quitar la entidad deja de resaltar la caja', async () => {
    const fixture = await crear({ diagrama: 'Núcleo', entidad: 'Cuenta' });
    fixture.componentRef.setInput('entidad', undefined);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('.c-diagrama__caja--sel')).toBeNull();
  });

  it('la cabecera del panel es el nombre del diagrama activo, con su check', async () => {
    const fixture = await crear({ diagrama: 'Aparte' });
    const cabecera = raiz(fixture).querySelector('mlt-cabecera-panel')!;
    expect(cabecera.querySelector('h2')!.textContent!.trim()).toBe('Aparte');
    expect(cabecera.querySelector('mlt-revision-check')).not.toBeNull();
  });

  it('la colocación automática usa la clave de posiciones del diagrama activo', async () => {
    await crear({ diagrama: 'Aparte' });
    expect(personalizada).toHaveBeenCalledWith('diagramas-entidades/Aparte');
  });

  it('la clave de posiciones del diagrama completo no lleva el nombre', async () => {
    await crear({ diagrama: 'Diagrama completo' });
    expect(personalizada).toHaveBeenCalledWith('diagramas-entidades');
  });

  it('el botón de colocación automática solo se ve con posiciones personalizadas', async () => {
    const oculto = await crear({ diagrama: 'Aparte' });
    expect(raiz(oculto).querySelector<HTMLElement>('mlt-colocacion-automatica')!.hidden).toBe(true);

    personalizada.mockReturnValue(true);
    const visible = await crear({ diagrama: 'Aparte' });
    expect(raiz(visible).querySelector<HTMLElement>('mlt-colocacion-automatica')!.hidden).toBe(false);
  });

  describe('abrirDetalle', () => {
    it('pulsar una caja navega al mismo diagrama con ?entidad=<nombre>', async () => {
      const fixture = await crear({ diagrama: 'Núcleo' });
      caja(fixture, 'Cliente').click();
      expect(navegar).toHaveBeenCalledTimes(1);
      expect(navegar).toHaveBeenCalledWith(['/diagramas-entidades', 'Núcleo'], { queryParams: { entidad: 'Cliente' } });
    });

    it('en el diagrama completo navega con el nombre del completo', async () => {
      const fixture = await crear({ diagrama: 'Diagrama completo' });
      caja(fixture, 'Banco').click();
      expect(navegar).toHaveBeenCalledWith(['/diagramas-entidades', 'Diagrama completo'], { queryParams: { entidad: 'Banco' } });
    });

    it('sin diagrama en la URL navega al diagrama activo (el primero)', async () => {
      const fixture = await crear();
      caja(fixture, 'Cuenta').click();
      expect(navegar).toHaveBeenCalledWith(['/diagramas-entidades', 'Núcleo'], { queryParams: { entidad: 'Cuenta' } });
    });

    it('llamado directamente usa el diagrama activo', async () => {
      const fixture = await crear({ diagrama: 'Aparte' });
      (fixture.componentInstance as unknown as { abrirDetalle(n: string): void }).abrirDetalle('Banco');
      expect(navegar).toHaveBeenCalledWith(['/diagramas-entidades', 'Aparte'], { queryParams: { entidad: 'Banco' } });
    });
  });

  describe('detalle en un diálogo', () => {
    const señal = <T>(llamada: number, posicion: number) => abrirDialogo.mock.calls[llamada][posicion] as Signal<T>;

    it('sin ?entidad= no abre ningún diálogo', async () => {
      await crear({ diagrama: 'Núcleo' });
      expect(abrirDialogo).not.toHaveBeenCalled();
    });

    it('con ?entidad= abre el diálogo «Entidad» con las señales de la entidad y del diagrama', async () => {
      await crear({ diagrama: 'Núcleo', entidad: 'Cuenta' });
      expect(abrirDialogo).toHaveBeenCalledTimes(1);
      expect(abrirDialogo.mock.calls[0][0]).toEqual({ titulo: 'Entidad' });
      expect(señal<{ nombre: string } | null>(0, 1)()?.nombre).toBe('Cuenta');
      expect(señal<string | null>(0, 2)()).toBe('Núcleo');
    });

    it('con solo la entidad, el diagrama del diálogo es el activo (el primero que la tiene)', async () => {
      await crear({ entidad: 'Banco' });
      expect(señal<{ nombre: string } | null>(0, 1)()?.nombre).toBe('Banco');
      expect(señal<string | null>(0, 2)()).toBe('Aparte');
    });

    it('una entidad que no existe en la spec no abre ningún diálogo ni lanza', async () => {
      await crear({ diagrama: 'Núcleo', entidad: 'Fantasma' });
      expect(abrirDialogo).not.toHaveBeenCalled();
    });

    it('pulsar una caja solo navega (el diálogo lo abre la URL, no el clic)', async () => {
      const fixture = await crear({ diagrama: 'Núcleo' });
      caja(fixture, 'Cuenta').click();
      expect(navegar).toHaveBeenCalledTimes(1);
      expect(abrirDialogo).not.toHaveBeenCalled();
    });

    it('al llegar la entidad a la URL con la página ya creada, abre el diálogo', async () => {
      const fixture = await crear({ diagrama: 'Núcleo' });
      fixture.componentRef.setInput('entidad', 'Cliente');
      await fixture.whenStable();
      expect(abrirDialogo).toHaveBeenCalledTimes(1);
      expect(señal<{ nombre: string } | null>(0, 1)()?.nombre).toBe('Cliente');
    });

    it('cambiar la entidad de la URL no abre otro diálogo y la señal pasa a la nueva', async () => {
      const fixture = await crear({ diagrama: 'Núcleo', entidad: 'Cuenta' });
      fixture.componentRef.setInput('entidad', 'Cliente');
      await fixture.whenStable();
      expect(abrirDialogo).toHaveBeenCalledTimes(1);
      expect(cerrarDialogo).not.toHaveBeenCalled();
      expect(señal<{ nombre: string } | null>(0, 1)()?.nombre).toBe('Cliente');
      expect(navegar).not.toHaveBeenCalled();
    });

    it('cuando la persona cierra el diálogo navega al diagrama sin parámetro y con replaceUrl', async () => {
      await crear({ diagrama: 'Núcleo', entidad: 'Cuenta' });
      cerrado.next(undefined);
      expect(navegar).toHaveBeenCalledTimes(1);
      expect(navegar).toHaveBeenCalledWith(['/diagramas-entidades', 'Núcleo'], { replaceUrl: true });
    });

    it('cerrar desde un diagrama que no era el de la URL vuelve al diagrama activo', async () => {
      await crear({ diagrama: 'Núcleo', entidad: 'Banco' });
      cerrado.next(undefined);
      expect(navegar).toHaveBeenCalledWith(['/diagramas-entidades', 'Aparte'], { replaceUrl: true });
    });

    it('quitar la entidad de la URL (atrás) cierra el diálogo sin navegar', async () => {
      const fixture = await crear({ diagrama: 'Núcleo', entidad: 'Cuenta' });
      fixture.componentRef.setInput('entidad', undefined);
      await fixture.whenStable();
      expect(cerrarDialogo).toHaveBeenCalledTimes(1);
      cerrado.next(undefined);
      expect(navegar).not.toHaveBeenCalled();
    });

    it('al destruir la página cierra el diálogo y no navega', async () => {
      const fixture = await crear({ diagrama: 'Núcleo', entidad: 'Cuenta' });
      fixture.destroy();
      expect(cerrarDialogo).toHaveBeenCalledTimes(1);
      cerrado.next(undefined);
      expect(navegar).not.toHaveBeenCalled();
    });
  });
});
