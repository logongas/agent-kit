import { DOCUMENT, inject, Injectable } from '@angular/core';

/** Nombre del `<meta>` donde el back deja el token de este arranque al servir el `index.html`. */
export const META_TOKEN = 'hm-token';

/** El token de la API: el back lo inyecta en `<meta name="hm-token" content="…">` y el front lo manda en `X-HM-Token`. */
@Injectable({ providedIn: 'root' })
export class TokenService {
  private readonly document = inject(DOCUMENT);

  /** El token del `<meta>`, o `null` si no hay meta (tests, build sin back) o está vacío. */
  leer(): string | null {
    const contenido = this.document
      .querySelector(`meta[name="${META_TOKEN}"]`)
      ?.getAttribute('content');
    return contenido ? contenido : null;
  }
}
