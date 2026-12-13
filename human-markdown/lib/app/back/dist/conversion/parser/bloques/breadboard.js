import { ErrorConversion } from '../helpers.js';
const RE_PANTALLA = /^(P-\d{2})\s+(\S.*)$/;
const RE_AFFORDANCE = /^-\s*\[([^\]]+)\]\s*(.*)$/;
const RE_DESTINO = /->\s*(P-\d{2})\b/;
export function parseBreadboard(lineas, lineaInicial) {
    const pantallas = [];
    lineas.forEach((raw, i) => {
        if (!raw.trim())
            return;
        const linea = lineaInicial + i;
        const texto = raw.trim();
        if (!/^\s/.test(raw)) {
            const m = texto.match(RE_PANTALLA);
            if (!m)
                throw new ErrorConversion(linea, `Pantalla «${texto}»: se espera «P-nn Nombre» (p. ej. «P-01 Mis cuentas»)`);
            pantallas.push({ id: m[1], nombre: m[2], affs: [], linea });
            return;
        }
        const actual = pantallas[pantallas.length - 1];
        if (!actual)
            throw new ErrorConversion(linea, `«${texto}» va antes de la primera pantalla: cada pantalla empieza con «P-nn Nombre»`);
        const m = texto.match(RE_AFFORDANCE);
        if (!m)
            throw new ErrorConversion(linea, `Affordance «${texto}»: se espera «- [Nombre] campo» o «- [Nombre] -> P-nn»`);
        let resto = m[2];
        let destino = null;
        const go = resto.match(RE_DESTINO);
        if (go) {
            destino = go[1];
            resto = resto.slice(0, go.index).trim();
        }
        else if (resto.includes('->'))
            throw new ErrorConversion(linea, `Affordance «${texto}»: tras «->» se espera una pantalla «P-nn»`);
        actual.affs.push({
            nombre: m[1],
            campo: resto === 'campo',
            extra: resto !== 'campo' ? resto : '',
            destino,
            linea,
        });
    });
    if (!pantallas.length)
        throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
    return pantallas;
}
//# sourceMappingURL=breadboard.js.map