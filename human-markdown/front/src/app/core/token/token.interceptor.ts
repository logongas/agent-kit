import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { API_BASE_URL } from '../../api/api';
import { TokenService } from './token.service';

/** Cabecera donde el back espera el token. */
export const CABECERA_TOKEN = 'X-HM-Token';

/** ¿La URL es del API (`/api` o `/api/...`)? */
function esDelApi(url: string): boolean {
  return (
    url === API_BASE_URL || url.startsWith(`${API_BASE_URL}/`) || url.startsWith(`${API_BASE_URL}?`)
  );
}

/** Añade `X-HM-Token` a las peticiones al API. Sin token (sin `<meta>`) las deja como están. */
export const tokenInterceptor: HttpInterceptorFn = (req, next) => {
  if (!esDelApi(req.url)) return next(req);
  const token = inject(TokenService).leer();
  return next(token ? req.clone({ setHeaders: { [CABECERA_TOKEN]: token } }) : req);
};
