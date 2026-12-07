import { z } from 'zod';

/**
 * Cuerpo de `POST /api/Peticion`. No es estricto: el front actual aún manda
 * `panel` y se ignora (el panel lo fija el arranque).
 */
export const peticionSchema = z.object({
  mensaje: z.string().trim().min(1),
});

/** Lo que llega ya validado (con el mensaje sin espacios a los lados). */
export type PeticionDto = z.infer<typeof peticionSchema>;
