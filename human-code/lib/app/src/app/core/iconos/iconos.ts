import { EnvironmentProviders, inject, provideEnvironmentInitializer } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';

import arrowDropDown from '@material-symbols/svg-400/outlined/arrow_drop_down.svg';
import arrowRight from '@material-symbols/svg-400/outlined/arrow_right.svg';
import close from '@material-symbols/svg-400/outlined/close.svg';
import fitScreen from '@material-symbols/svg-400/outlined/fit_screen.svg';

/**
 * Los iconos de la app, con su nombre en Material Symbols. Van dentro de la página: para usar otro, se añade aquí,
 * y en la plantilla, `<mat-icon svgIcon="close" />`.
 */
export const ICONOS: Readonly<Record<string, string>> = {
  arrow_drop_down: arrowDropDown,
  arrow_right: arrowRight,
  close,
  fit_screen: fitScreen,
};

/** Registra los iconos. Lo necesita también el test de cualquier componente que lleve uno. */
export function provideIconos(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const registro = inject(MatIconRegistry);
    const saneador = inject(DomSanitizer);
    for (const [nombre, svg] of Object.entries(ICONOS)) {
      registro.addSvgIconLiteral(nombre, saneador.bypassSecurityTrustHtml(svg));
    }
  });
}
