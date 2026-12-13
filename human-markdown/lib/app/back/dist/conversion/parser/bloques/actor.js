import { kvBlock, list } from '../helpers.js';
export function parseActor(lineas, lineaInicial) {
    const b = kvBlock(lineas, lineaInicial);
    return {
        nombre: b.title,
        icono: b.get('icono')?.value || 'persona',
        identifica: b.get('identifica')?.value,
        puede: list(b.get('puede')?.value),
        externo: b.get('externo')?.value === 'sí',
        nota: b.get('nota')?.value,
        linea: b.linea,
        lineaIcono: b.get('icono')?.linea,
        lineaPuede: b.get('puede')?.linea,
    };
}
//# sourceMappingURL=actor.js.map