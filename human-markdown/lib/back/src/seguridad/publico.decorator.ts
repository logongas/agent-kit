import { SetMetadata } from '@nestjs/common';

/** Clave de la metadata que marca una ruta como pública (sin token). */
export const ES_PUBLICO = 'hm:publico';

/**
 * Marca un controller o una ruta como pública: `TokenGuard` no le exige el
 * token. Todo lo demás lo exige (cerrado por defecto). Solo es para lo que
 * sirve el front (la página y sus estáticos); nunca para `/api`.
 */
export const Publico = () => SetMetadata(ES_PUBLICO, true);
