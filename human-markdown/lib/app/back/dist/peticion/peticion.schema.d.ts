import { z } from 'zod';
export declare const peticionSchema: z.ZodObject<{
    mensaje: z.ZodString;
}, z.core.$strip>;
export type PeticionDto = z.infer<typeof peticionSchema>;
