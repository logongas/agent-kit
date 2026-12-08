import { ErrorConversion, kv, list, ruleNode, tree, } from '../helpers.js';
export function parseAccion(lineas, lineaInicial) {
    const [head, ...body] = tree(lineas, lineaInicial);
    if (!head)
        throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
    const [entidad, ...rest] = head.text.split(' · ');
    const nombre = rest.join(' · ').trim();
    if (!entidad.trim() || !nombre)
        throw new ErrorConversion(head.linea, `Cabecera de acción «${head.text}»: se espera «Entidad · Operación»`);
    const acc = {
        entidad: entidad.trim(),
        nombre,
        key: `${entidad.trim()}.${nombre}`,
        actor: '',
        requisitos: [],
        envia: '',
        valida: [],
        hace: [],
        linea: head.linea,
    };
    for (const n of [...head.kids, ...body]) {
        const a = kv(n.text);
        if (!a)
            continue;
        if (a.k === 'actor') {
            acc.actor = a.v;
            acc.lineaActor = n.linea;
        }
        else if (a.k === 'requisitos') {
            acc.requisitos = list(a.v);
            acc.lineaRequisitos = n.linea;
        }
        else if (a.k === 'envia')
            acc.envia = a.v;
        else if (a.k === 'alcance')
            acc.alcance = a.v;
        else if (a.k === 'no')
            acc.no = a.v;
        else if (a.k === 'valida' || a.k === 'hace')
            acc[a.k] = n.kids.map((k) => ruleNode(k, { entidad: acc.entidad, accion: acc.nombre }));
    }
    return acc;
}
//# sourceMappingURL=accion.js.map