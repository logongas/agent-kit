import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';

import { provideIconos } from './core/iconos/iconos';

export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners(), provideIconos()],
};
