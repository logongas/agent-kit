import { ErrorConversion } from '../helpers.js';
const RE_TRANSICION = /^(\S+)\s*->\s*(\S+)\s*(?::\s*(.*))?$/;
export function parseEstados(lineas, lineaInicial) {
    const cuerpo = lineas
        .map((raw, i) => ({ texto: raw.trim(), linea: lineaInicial + i }))
        .filter((l) => l.texto);
    const cabecera = cuerpo.shift();
    if (!cabecera)
        throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
    const trans = cuerpo.map(({ texto, linea }) => {
        const m = texto.match(RE_TRANSICION);
        if (!m)
            throw new ErrorConversion(linea, `Transición «${texto}»: se espera «Origen -> Destino : etiqueta [guarda]»`);
        let label = m[3] || '';
        let guard = '';
        const g = label.match(/\[(.+)\]\s*$/);
        if (g) {
            guard = g[1];
            label = label.slice(0, g.index).trim();
        }
        return { from: m[1], to: m[2], label, guard, linea };
    });
    return { entidad: cabecera.texto, trans, linea: cabecera.linea };
}
//# sourceMappingURL=estados.js.map