import { z } from 'zod';
export declare const cambiosVistaSchema: z.ZodObject<{
    revisado: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodNullable<z.ZodObject<{
        huella: z.ZodString;
    }, z.core.$strict>>>>;
    pendiente: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodNullable<z.ZodObject<{
        huella: z.ZodString;
        decision: z.ZodEnum<{
            confirmado: "confirmado";
            corregido: "corregido";
            respondido: "respondido";
        }>;
        texto: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>>>;
    posiciones: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodNullable<z.ZodRecord<z.ZodString, z.ZodObject<{
        x: z.ZodInt;
        y: z.ZodInt;
    }, z.core.$strict>>>>>;
}, z.core.$strict>;
export type CambiosVistaDto = z.infer<typeof cambiosVistaSchema>;
