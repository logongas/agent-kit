import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatSidenav, MatSidenavContainer, MatSidenavContent } from '@angular/material/sidenav';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';

import { datoDeRuta } from '../../../core/navegacion/datos-ruta';
import { SpecService } from '../../../core/spec/spec.service';
import { Recurso } from '../../ui/componentes/recurso/recurso';
import { Cabecera } from '../cabecera/cabecera';
import { MenuLateral } from '../menu-lateral/menu-lateral';
import { Pie } from '../pie/pie';
import { Robot } from '../robot/robot';

/** El marco de todas las páginas: cabecera, menú lateral a la izquierda, página y pie. */
@Component({
  selector: 'mlt-main-layout',
  imports: [MatSidenavContainer, MatSidenav, MatSidenavContent, RouterOutlet, Recurso, Cabecera, MenuLateral, Pie, Robot],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss',
})
export class MainLayout {
  protected readonly spec = inject(SpecService);
  private readonly router = inject(Router);

  /** `false` cuando la ruta activa lleva `data: { robot: false }`; se recalcula en cada navegación terminada. */
  protected readonly robotActivo = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      startWith(null),
      map(() => datoDeRuta(this.router.routerState.snapshot.root, 'robot') !== false),
    ),
    { initialValue: true },
  );

  protected readonly escritorio = toSignal(inject(BreakpointObserver).observe('(min-width: 900px)').pipe(map((r) => r.matches)), {
    initialValue: true,
  });
  protected readonly abierto = signal(false);
  protected readonly modo = computed(() => (this.escritorio() ? 'side' : 'over'));
}
