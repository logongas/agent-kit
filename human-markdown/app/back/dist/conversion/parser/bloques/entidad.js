import { ErrorConversion, kv, ruleNode, splitTop, tree, } from '../helpers.js';
const RE_RELACION = /^(.+?)\s+([\d.N]+)\s+(\S+)$/;
export function parseEntidad(lineas, lineaInicial) {
    const [head, ...body] = tree(lineas, lineaInicial);
    if (!head)
        throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
    const nombre = head.text;
    const e = {
        nombre,
        descripcion: '',
        campos: [],
        relaciones: [],
        restricciones: [],
        calculados: [],
        linea: head.linea,
    };
    for (const n of [...head.kids, ...body]) {
        const a = kv(n.text);
        if (!a)
            continue;
        if (a.k === 'descripcion')
            e.descripcion = a.v;
        else if (a.k === 'relaciones')
            for (const r of n.kids) {
                const m = r.text.match(RE_RELACION);
                if (!m)
                    throw new ErrorConversion(r.linea, `Relación mal formada «${r.text}»: se espera «verbo cardinalidad Entidad» (p. ej. «tiene 0..N Cuenta»)`);
                e.relaciones.push({
                    verbo: m[1],
                    card: m[2],
                    destino: m[3],
                    linea: r.linea,
                });
            }
        else if (a.k === 'restricciones')
            e.restricciones = n.kids.map((k) => ruleNode(k, { entidad: nombre }));
        else if (a.k === 'calculados')
            e.calculados = n.kids.map((k) => {
                const r = ruleNode(k, { entidad: nombre });
                return { ...r, campo: r.texto };
            });
        else {
            const [def, nota] = a.v.split(' — ');
            const [tipo, ...mods] = splitTop(def);
            if (!tipo)
                throw new ErrorConversion(n.linea, `El campo «${a.k}» no tiene tipo (se espera «${a.k}: tipo, modificadores»)`);
            e.campos.push({
                nombre: a.k,
                tipo,
                mods,
                nota: nota || '',
                obligatorio: mods.includes('obligatorio'),
                calculado: mods.includes('calculado'),
                linea: n.linea,
            });
        }
    }
    return e;
}
//# sourceMappingURL=entidad.js.map