import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { fromEvent } from 'rxjs';

import { contextoDe } from '../../../core/peticion/peticion';
import { PeticionService } from '../../../core/peticion/peticion.service';
import { BotonFlotante } from '../../ui/componentes/boton-flotante/boton-flotante';
import { DialogoPeticionService } from '../dialogo-peticion/dialogo-peticion-service';
import { ATRIBUTO_SIN_ROBOT, nombreDeVista, objetivoDeRobot, posicionDeRobot } from './robot-objetivo';

/** Milisegundos que tarda en ocultarse el botón al salir de los artefactos. */
const RETARDO_OCULTAR = 250;

/** El robot: botón 🤖 en la esquina del artefacto bajo el ratón y botón fijo de la vista entera, que abren el diálogo de petición. */
@Component({
  selector: 'mlt-robot',
  imports: [BotonFlotante],
  templateUrl: './robot.html',
  styleUrl: './robot.scss',
  host: { class: 'c-robot', 'data-sin-robot': '' },
})
export class Robot {
  private readonly router = inject(Router);
  private readonly dialogoPeticion = inject(DialogoPeticionService);
  private readonly peticion = inject(PeticionService);
  private readonly snackBar = inject(MatSnackBar);

  /** El artefacto bajo el ratón. */
  protected readonly objetivo = signal<HTMLElement | null>(null);
  protected readonly posicion = computed(() => {
    const objetivo = this.objetivo();
    return objetivo
      ? posicionDeRobot(objetivo.getBoundingClientRect(), { ancho: window.innerWidth, alto: window.innerHeight })
      : null;
  });

  private temporizador: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    fromEvent<MouseEvent>(document, 'mouseover')
      .pipe(takeUntilDestroyed())
      .subscribe((e) => {
        this.cancelarOcultar();

        // Sobre el propio robot se deja el botón como está
        if (e.target instanceof Element && e.target.closest(`[${ATRIBUTO_SIN_ROBOT}]`)) return;

        const el = objetivoDeRobot(e.target);
        if (!el) {
          this.temporizador = setTimeout(() => this.objetivo.set(null), RETARDO_OCULTAR);
        } else if (el !== this.objetivo()) {
          this.objetivo.set(el);
        }
      });

    fromEvent(window, 'scroll', { capture: true })
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.objetivo.set(null));

    inject(DestroyRef).onDestroy(() => this.cancelarOcultar());
  }

  /** Abre el diálogo de petición con el contexto del artefacto (o solo el de la vista si es `null`) y avisa si se envió. */
  protected async abrir(elemento: HTMLElement | null): Promise<void> {
    this.objetivo.set(null);
    const contexto = contextoDe(elemento, nombreDeVista(this.router.url));
    const respuesta = await this.dialogoPeticion.open({ titulo: 'Pedir un cambio a Claude' }, contexto);
    if (respuesta) {
      const panel = this.peticion.panel() || '(sin panel)';
      this.snackBar.open(`🤖 Enviado a ${panel}${respuesta.aviso ? ' · ' + respuesta.aviso : ''}`, undefined, {
        duration: 3200,
      });
    }
  }

  private cancelarOcultar(): void {
    clearTimeout(this.temporizador);
    this.temporizador = undefined;
  }
}
