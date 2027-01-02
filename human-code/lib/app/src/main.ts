import { ErrorHandler } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';

import { App } from './app/app';
import { appConfig } from './app/app.config';

let haFallado = false;

/** Angular no rechaza el arranque si falla la primera pintada: solo avisa aquí, y la página quedaría en blanco. */
class ErroresAlArrancar extends ErrorHandler {
  override handleError(error: unknown): void {
    super.handleError(error);
    haFallado = true;
  }
}

/** Sin Angular, que es justo lo que ha fallado. */
function decirQueNoArranca(): void {
  const aviso = document.createElement('p');
  aviso.setAttribute('role', 'alert');
  aviso.textContent =
    'human-code no ha podido arrancar. Recarga la página y, si sigue igual, vuelve a generarla. El error está en la consola del navegador (F12).';
  document.querySelector('hc-app')?.remove();
  document.body.prepend(aviso);
}

bootstrapApplication(App, {
  providers: [...appConfig.providers, { provide: ErrorHandler, useClass: ErroresAlArrancar }],
}).then(
  (app) => {
    // Lo que falle después, con la página ya pintada, no la quita
    if (!haFallado) return;
    app.destroy();
    decirQueNoArranca();
  },
  (error) => {
    console.error(error);
    decirQueNoArranca();
  },
);
