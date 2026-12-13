import type { INestApplication } from '@nestjs/common';
import { RUTAS_FUERA_DEL_PREFIJO } from './front/front.controller.js';

/**
 * Configuración de la app que comparten `main.ts` y los e2e (el testing module
 * no ejecuta `main.ts`): el prefijo global `api`, del que quedan fuera las
 * rutas del front.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api', { exclude: RUTAS_FUERA_DEL_PREFIJO });
}
