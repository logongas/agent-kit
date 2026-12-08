import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject } from 'rxjs';

import { ProgresoService } from '../../../core/revision/progreso.service';
import { Especificacion } from '../../../core/spec/modelo';
import { SpecService } from '../../../core/spec/spec.service';
import { MenuLateral } from '../menu-lateral/menu-lateral';
import { Robot } from '../robot/robot';
import { MainLayout } from './main-layout';

/** Sustituye al menú real (que necesita el modelo completo): lee `spec.m` al crearse, como las páginas. */
@Component({ selector: 'mlt-menu-lateral', template: '<nav class="menu-falso">menú</nav>' })
class MenuFalso {
  constructor() {
    inject(SpecService).m;
  }
}

/** Sustituye al robot real (que necesita el diálogo de petición, el router y el snackbar). */
@Component({ selector: 'mlt-robot', template: '<span class="robot-falso">🤖</span>' })
class RobotFalso {}

const lecturas: string[] = [];

@Component({ template: '<p class="pagina-falsa">Página de prueba</p>' })
class PaginaFalsa {
  constructor() {
    lecturas.push(inject(SpecService).m.meta.proyecto);
  }
}

const modeloMinimo = { meta: { proyecto: 'Banco', modulo: 'cuentas', version: '1', estado: 'borrador' } } as unknown as Especificacion;

describe('MainLayout', () => {
  const modelo = signal<Especificacion | null>(null);
  const lecturasDeM = vi.fn();
  const recurso = { isLoading: signal(false), error: signal<unknown>(undefined), hasValue: signal(false) };
  let coincide: BehaviorSubject<{ matches: boolean }>;

  beforeEach(() => {
    modelo.set(null);
    lecturasDeM.mockClear();
    lecturas.length = 0;
    recurso.isLoading.set(false);
    recurso.error.set(undefined);
    coincide = new BehaviorSubject<{ matches: boolean }>({ matches: true });

    TestBed.configureTestingModule({
      imports: [MainLayout],
      providers: [
        provideRouter([
          {
            path: '',
            component: MainLayout,
            children: [
              { path: 'pagina', component: PaginaFalsa },
              { path: 'otra', component: PaginaFalsa },
              { path: 'progreso', component: PaginaFalsa, data: { robot: false } },
              { path: 'activo', component: PaginaFalsa, data: { robot: true } },
            ],
          },
        ]),
        {
          provide: SpecService,
          useValue: {
            recurso,
            modelo: computed(() => modelo()),
            get m() {
              lecturasDeM();
              const m = modelo();
              if (!m) throw new Error('La especificación aún no se ha cargado');
              return m;
            },
          },
        },
        { provide: ProgresoService, useValue: { total: signal({ ok: 3, total: 10 }) } },
        { provide: BreakpointObserver, useValue: { observe: () => coincide } },
      ],
    });
    TestBed.overrideComponent(MainLayout, { remove: { imports: [MenuLateral, Robot] }, add: { imports: [MenuFalso, RobotFalso] } });
  });

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  async function crear() {
    const fixture = TestBed.createComponent(MainLayout);
    await fixture.whenStable();
    return fixture;
  }

  it('se crea', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('mientras no hay modelo no hay router-outlet ni menú lateral, y no se lee spec.m', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('router-outlet')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-menu-lateral')).toBeNull();
    expect(lecturasDeM).not.toHaveBeenCalled();
    // el marco (cabecera y pie) sí se pinta
    expect(raiz(fixture).querySelector('mlt-cabecera')).not.toBeNull();
    expect(raiz(fixture).querySelector('mlt-pie')).not.toBeNull();
  });

  it('al cargarse el modelo aparecen el router-outlet y el menú lateral', async () => {
    const fixture = await crear();
    modelo.set(modeloMinimo);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('router-outlet')).not.toBeNull();
    expect(raiz(fixture).querySelector('mlt-menu-lateral .menu-falso')).not.toBeNull();
    expect(lecturasDeM).toHaveBeenCalled();
  });

  it('si el modelo vuelve a ser null (recarga) desaparecen otra vez', async () => {
    modelo.set(modeloMinimo);
    const fixture = await crear();
    expect(raiz(fixture).querySelector('router-outlet')).not.toBeNull();
    modelo.set(null);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('router-outlet')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-menu-lateral')).toBeNull();
  });

  it('mientras el recurso carga enseña la barra de carga y no el contenido', async () => {
    recurso.isLoading.set(true);
    modelo.set(modeloMinimo);
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mat-progress-bar')).not.toBeNull();
    expect(raiz(fixture).querySelector('router-outlet')).toBeNull();
  });

  it('cabecera y pie enseñan los datos del modelo cuando llega', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('.c-cabecera__titulo')).toBeNull();
    modelo.set(modeloMinimo);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('.c-cabecera__titulo')!.textContent).toBe('Banco');
    expect(raiz(fixture).querySelector('.c-cabecera__logo')!.textContent).toBe('B');
    expect(raiz(fixture).querySelector('.c-cabecera__avance')!.textContent).toContain('3 de 10 revisados');
  });

  describe('con una ruta cuya página lee spec.m en su constructor', () => {
    it('no la instancia (ni lanza) mientras no hay modelo, y la crea al llegar', async () => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/pagina');
      await harness.fixture.whenStable();
      expect(raiz(harness.fixture).querySelector('mlt-main-layout')).not.toBeNull();
      expect(raiz(harness.fixture).querySelector('.pagina-falsa')).toBeNull();
      expect(lecturas).toEqual([]);

      modelo.set(modeloMinimo);
      await harness.fixture.whenStable();
      expect(raiz(harness.fixture).querySelector('.pagina-falsa')!.textContent).toBe('Página de prueba');
      expect(lecturas).toEqual(['Banco']);
    });

    it('con el modelo ya cargado la página se pinta directamente', async () => {
      modelo.set(modeloMinimo);
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/pagina');
      await harness.fixture.whenStable();
      expect(raiz(harness.fixture).querySelector('.pagina-falsa')).not.toBeNull();
    });
  });

  describe('robot', () => {
    const robot = (f: { nativeElement: unknown }) => raiz(f).querySelector('mlt-robot');

    it('mientras no hay modelo no se crea', async () => {
      const fixture = await crear();
      expect(robot(fixture)).toBeNull();
    });

    it('con el modelo cargado sale, también sin ninguna navegación hecha', async () => {
      modelo.set(modeloMinimo);
      const fixture = await crear();
      expect(robot(fixture)!.querySelector('.robot-falso')).not.toBeNull();
    });

    it('sale al llegar el modelo y desaparece si el modelo vuelve a ser null', async () => {
      const fixture = await crear();
      modelo.set(modeloMinimo);
      await fixture.whenStable();
      expect(robot(fixture)).not.toBeNull();
      modelo.set(null);
      await fixture.whenStable();
      expect(robot(fixture)).toBeNull();
    });

    it('no sale si el recurso falla y no hay modelo', async () => {
      recurso.error.set(new Error('no hay spec'));
      const fixture = await crear();
      expect(robot(fixture)).toBeNull();
    });

    it('sale en una página normal', async () => {
      modelo.set(modeloMinimo);
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/pagina');
      await harness.fixture.whenStable();
      expect(robot(harness.fixture)).not.toBeNull();
    });

    it('no sale en la ruta con data.robot = false (progreso)', async () => {
      modelo.set(modeloMinimo);
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/progreso');
      await harness.fixture.whenStable();
      expect(raiz(harness.fixture).querySelector('.pagina-falsa')).not.toBeNull();
      expect(robot(harness.fixture)).toBeNull();
    });

    it('sale en una ruta con data.robot = true', async () => {
      modelo.set(modeloMinimo);
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/activo');
      await harness.fixture.whenStable();
      expect(robot(harness.fixture)).not.toBeNull();
    });

    it('al navegar de progreso a otra página sale, y al volver a progreso desaparece', async () => {
      modelo.set(modeloMinimo);
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/progreso');
      await harness.fixture.whenStable();
      expect(robot(harness.fixture)).toBeNull();

      await harness.navigateByUrl('/otra');
      await harness.fixture.whenStable();
      expect(robot(harness.fixture)).not.toBeNull();

      await harness.navigateByUrl('/progreso');
      await harness.fixture.whenStable();
      expect(robot(harness.fixture)).toBeNull();
    });

    it('en progreso no sale aunque el modelo llegue después de navegar', async () => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/progreso');
      modelo.set(modeloMinimo);
      await harness.fixture.whenStable();
      expect(robot(harness.fixture)).toBeNull();
    });
  });

  describe('menú lateral según el ancho', () => {
    const modo = (f: { nativeElement: unknown }) => raiz(f).querySelector('mat-sidenav')!.classList;

    it('en escritorio el menú está fijo (side) y abierto', async () => {
      const fixture = await crear();
      expect(modo(fixture)).toContain('mat-drawer-side');
      expect(modo(fixture)).toContain('mat-drawer-opened');
    });

    it('en pantalla estrecha el menú es superpuesto (over) y empieza cerrado', async () => {
      coincide.next({ matches: false });
      const fixture = await crear();
      expect(modo(fixture)).toContain('mat-drawer-over');
      expect(modo(fixture)).not.toContain('mat-drawer-opened');
    });
  });
});
