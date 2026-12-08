export class ErrorConversion extends Error {
    linea;
    mensaje;
    constructor(linea, mensaje) {
        super(`línea ${linea}: ${mensaje}`);
        this.linea = linea;
        this.mensaje = mensaje;
        this.name = 'ErrorConversion';
    }
}
export const REF_TYPES = 'RUI|RES|VAL|RN|CC|CU|ESC|R|P|S|Q';
export const refType = (id) => id.split('-')[0];
export function splitTop(s, sep = ',') {
    const out = [];
    let depth = 0;
    let cur = '';
    for (const ch of s) {
        if (ch === '(')
            depth++;
        if (ch === ')')
            depth--;
        if (ch === sep && depth === 0) {
            out.push(cur.trim());
            cur = '';
        }
        else
            cur += ch;
    }
    if (cur.trim())
        out.push(cur.trim());
    return out;
}
export const list = (s) => s
    ? splitTop(s)
        .map((x) => x.trim())
        .filter(Boolean)
    : [];
const RE_CLAVE_VALOR = /^([^:\s][^:]*?):\s*(.*)$/;
export function kvBlock(lines, lineaInicial) {
    const body = lines
        .map((raw, i) => ({ raw, linea: lineaInicial + i }))
        .filter((l) => l.raw.trim());
    const cabecera = body.shift();
    if (!cabecera)
        throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
    const title = cabecera.raw.trim();
    const items = [];
    for (const { raw, linea } of body) {
        const indent = raw.match(/^ */)[0].length;
        const line = raw.trim();
        const m = line.match(RE_CLAVE_VALOR);
        if (indent <= 2 && m) {
            items.push({
                key: m[1].trim(),
                value: m[2].trim(),
                list: [],
                listLineas: [],
                linea,
            });
        }
        else if (items.length) {
            const ultimo = items[items.length - 1];
            ultimo.list.push(line);
            ultimo.listLineas.push(linea);
        }
    }
    const [id, ...rest] = title.split(' · ');
    return {
        title,
        linea: cabecera.linea,
        id: rest.length ? id.trim() : null,
        name: rest.length ? rest.join(' · ').trim() : title,
        items,
        get: (k) => items.find((i) => i.key === k),
        all: (k) => items.filter((i) => i.key === k),
    };
}
export function tree(lines, lineaInicial) {
    const root = { text: '', kids: [], ind: -1, linea: lineaInicial };
    const stack = [root];
    lines.forEach((raw, i) => {
        if (!raw.trim())
            return;
        const ind = raw.match(/^ */)[0].length;
        const node = {
            text: raw.trim(),
            kids: [],
            ind,
            linea: lineaInicial + i,
        };
        while (stack[stack.length - 1].ind >= ind)
            stack.pop();
        stack[stack.length - 1].kids.push(node);
        stack.push(node);
    });
    return root.kids;
}
export const kv = (t) => {
    const m = t.match(RE_CLAVE_VALOR);
    return m ? { k: m[1].trim(), v: m[2].trim() } : null;
};
export const unquote = (v) => (v || '').replace(/^"(.*)"$/, '$1');
export const ATRIBUTOS_REGLA = {
    RES: ['campo', 'mensaje'],
    CC: ['cuando', 'calculo'],
    VAL: ['campo', 'mensaje'],
    RN: [],
    RUI: [],
};
const ATRIBUTOS_COMUNES = ['ejemplo', 'requisitos'];
const esTipoRegla = (t) => Object.hasOwn(ATRIBUTOS_REGLA, t);
export function ruleNode(node, extra) {
    const [id, ...rest] = node.text.split(' · ');
    const tipo = refType(id.trim());
    const r = {
        id: id.trim(),
        tipo,
        texto: rest.join(' · ').trim(),
        ejemplos: [],
        requisitos: [],
        ...extra,
        nombre: '',
        linea: node.linea,
    };
    const propios = esTipoRegla(tipo) ? ATRIBUTOS_REGLA[tipo] : [];
    for (const k of node.kids) {
        const a = kv(k.text);
        if (!a)
            continue;
        const clave = a.k === 'cálculo' ? 'calculo' : a.k;
        if (!ATRIBUTOS_COMUNES.includes(clave) && !propios.includes(clave)) {
            const admitidos = [...propios, ...ATRIBUTOS_COMUNES].join(', ');
            throw new ErrorConversion(k.linea, `El atributo «${a.k}» no existe en la regla ${r.id} (admite: ${admitidos})`);
        }
        if (clave === 'ejemplo')
            r.ejemplos.push(a.v);
        else if (clave === 'requisitos') {
            r.requisitos = list(a.v);
            r.lineaRequisitos = k.linea;
        }
        else if (clave === 'mensaje')
            r.mensaje = unquote(a.v);
        else if (clave === 'calculo')
            r.calculo = a.v;
        else if (clave === 'campo')
            r.campo = a.v;
        else if (clave === 'cuando')
            r.cuando = a.v;
    }
    r.nombre = r.texto;
    return r;
}
export function letraPrincipal(pasos, alts) {
    pasos.forEach((p) => {
        if (/^\d+$/.test(p.n) &&
            alts.some((a) => parseInt(a.n, 10) === parseInt(p.n, 10)))
            p.n += 'a';
    });
    return pasos;
}
export const PATRON_ENTIDAD_OPERACION = '([A-ZÁÉÍÓÚÑ]\\w*)\\.([A-ZÁÉÍÓÚÑ][\\wáéíóúñ ]*)';
const RE_ENTIDAD_OPERACION_ENTERA = new RegExp(`^${PATRON_ENTIDAD_OPERACION}$`);
export function leerEntidadOperacion(texto) {
    const m = texto.trim().match(RE_ENTIDAD_OPERACION_ENTERA);
    return m ? { entidad: m[1], nombre: m[2].trim() } : null;
}
export function parseStep(line) {
    const m = line.match(/^(\w+)\.\s+(.*)$/);
    const n = m ? m[1] : '';
    let text = m ? m[2] : line;
    let screen = null;
    const go = text.match(/\s*->\s*(P-\d{2})\s*$/);
    if (go) {
        screen = go[1];
        text = text.slice(0, go.index);
    }
    else {
        const inline = text.match(/->\s*(P-\d{2})/);
        if (inline)
            screen = inline[1];
    }
    const rules = [
        ...text.matchAll(new RegExp(`\\[((?:${REF_TYPES})-\\d{2})\\]`, 'g')),
    ].map((x) => x[1]);
    text = text
        .replace(new RegExp(`\\s*\\[((?:${REF_TYPES})-\\d{2})\\]`, 'g'), '')
        .trim();
    const acc = text.match(new RegExp(`\\s*\\[${PATRON_ENTIDAD_OPERACION}\\]`));
    let accion = null;
    if (acc) {
        accion = { entidad: acc[1], nombre: acc[2].trim() };
        text = (text.slice(0, acc.index) + text.slice(acc.index + acc[0].length)).trim();
    }
    return { n, text, screen, rules, accion };
}
export const claveSeccion = (h) => h
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-');
//# sourceMappingURL=helpers.js.map