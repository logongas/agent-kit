import { ErrorConversion } from '../helpers.js';
export function parseDiagrama(lineas, lineaInicial) {
    const cuerpo = lineas
        .map((raw, i) => ({ texto: raw.trim(), linea: lineaInicial + i }))
        .filter((l) => l.texto);
    const cabecera = cuerpo.shift();
    if (!cabecera)
        throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
    const elementos = cuerpo
        .flatMap((l) => l.texto
        .split(',')
        .map((x) => ({ texto: x.trim(), linea: l.linea }))
        .filter((x) => x.texto))
        .map((x) => ({
        texto: x.texto.match(/^(P-\d{2})\b/)?.[1] || x.texto,
        linea: x.linea,
    }));
    const items = elementos.map((x) => x.texto);
    if (!items.length)
        throw new ErrorConversion(cabecera.linea, `El diagrama «${cabecera.texto}» no tiene nada dentro: debajo del nombre se esperan las entidades o las pantallas separadas por comas`);
    return {
        nombre: cabecera.texto,
        items,
        lineasItems: elementos.map((x) => x.linea),
        linea: cabecera.linea,
    };
}
//# sourceMappingURL=diagrama.js.map