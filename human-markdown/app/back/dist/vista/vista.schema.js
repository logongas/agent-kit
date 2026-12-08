import { z } from 'zod';
const CLAVE_REVISADO = /^(seccion|actor|entidad|accion|estados|flujo):.+$|^diagrama:(entidades|pantallas)(\/.+)?$|^(R|RES|CC|VAL|RN|RUI|CU|ESC|P)-\d{2}$/;
const CLAVE_PENDIENTE = /^(S|Q)-\d{2}$/;
const CLAVE_POSICIONES = /^diagramas-(entidades|pantallas)(\/.+)?$|^estados\/.+$/;
const huella = z
    .string()
    .regex(/^[0-9a-f]{8}$/, 'debe ser 8 dígitos hexadecimales');
const marca = z.strictObject({ huella });
const pendienteDecidido = z.strictObject({
    huella,
    decision: z.enum(['confirmado', 'corregido', 'respondido']),
    texto: z.string().optional(),
});
const punto = z.strictObject({ x: z.int(), y: z.int() });
export const cambiosVistaSchema = z
    .strictObject({
    revisado: z
        .record(z.string().regex(CLAVE_REVISADO, 'clave de revisado no válida'), marca.nullable())
        .optional(),
    pendiente: z
        .record(z.string().regex(CLAVE_PENDIENTE, 'debe ser S-nn o Q-nn'), pendienteDecidido.nullable())
        .optional(),
    posiciones: z
        .record(z.string().regex(CLAVE_POSICIONES, 'clave de diagrama no válida'), z.record(z.string(), punto).nullable())
        .optional(),
})
    .refine((cambios) => Object.values(cambios).some((mapa) => mapa !== undefined), 'debe incluir revisado, pendiente o posiciones');
//# sourceMappingURL=vista.schema.js.map