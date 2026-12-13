import {
  Controller,
  Get,
  NotFoundException,
  RequestMethod,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Publico } from '../seguridad/publico.decorator.js';
import { FrontService } from './front.service.js';

/**
 * Ruta del controller: todo lo que no tenga otra ruta. Está fuera del prefijo
 * `api` (ver `RUTAS_FUERA_DEL_PREFIJO`): `/` y `/datos/entidades` son páginas
 * del front, no de la API.
 */
const RUTA_DEL_FRONT = '{*ruta}';

/**
 * La ruta anterior tal cual, escrita para `setGlobalPrefix({ exclude })`: ahí
 * se compara como una expresión y `{*ruta}` casaría con TODAS las rutas
 * (también con `spec.json`, que perdería su prefijo). Escapada solo casa con
 * la ruta de este controller, que es la única que se escribe así.
 */
export const RUTAS_FUERA_DEL_PREFIJO = [
  { path: String.raw`\{\*ruta\}`, method: RequestMethod.GET },
];

/**
 * El front compilado: sus ficheros y, para `/` y para cualquier ruta que no
 * sea un fichero (las del router de Angular), el `index.html` con el token
 * (`<meta name="hm-token">`).
 *
 * - `@Publico()`: sin token, el token es lo que reparte. Sigue pasando por
 *   `OriginGuard`, que filtra los `Host` ajenos (DNS rebinding sobre el
 *   `index.html` con token) también para los ficheros.
 * - Va el último en `AppModule`: así `/api/...` lo resuelven antes los
 *   controllers de la API. Lo que queda debajo de `/api` sin controller es un
 *   404, no la página del front.
 * - Solo `GET` (y `HEAD`, que Express da gratis); las demás peticiones sin
 *   ruta son el 404 de siempre.
 */
@Publico()
@Controller()
export class FrontController {
  constructor(private readonly front: FrontService) {}

  @Get(RUTA_DEL_FRONT)
  async servir(@Req() req: Request, @Res() res: Response): Promise<void> {
    const ruta = req.path;
    if (ruta === '/api' || ruta.startsWith('/api/')) {
      throw new NotFoundException(`Cannot ${req.method} ${ruta}`);
    }

    const fichero = await this.front.ficheroEstatico(ruta);
    if (fichero !== undefined) {
      await enviarFichero(res, fichero, this.front.carpeta);
      return;
    }

    // Nunca en caché: lleva el token de este arranque (y con `ng build --watch` cambia).
    res.setHeader('Cache-Control', 'no-store');
    const index = await this.front.indexConToken();
    if (index === undefined) {
      res.status(503).type('html').send(this.front.paginaSinFront());
      return;
    }
    res.type('html').send(index);
  }
}

/** `sendFile` con la carpeta como `root`: él comprueba que no se sale de ella y pone ETag, tipo y rangos. */
function enviarFichero(
  res: Response,
  relativa: string,
  raiz: string,
): Promise<void> {
  return new Promise((resolver, rechazar) => {
    res.sendFile(relativa, { root: raiz, dotfiles: 'deny' }, (error) => {
      // El cliente que corta la descarga no es un error del servidor.
      if (error && !res.headersSent) rechazar(error);
      else resolver();
    });
  });
}
