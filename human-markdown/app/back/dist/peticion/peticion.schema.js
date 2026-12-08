import { z } from 'zod';
export const peticionSchema = z.object({
    mensaje: z.string().trim().min(1),
});
//# sourceMappingURL=peticion.schema.js.map