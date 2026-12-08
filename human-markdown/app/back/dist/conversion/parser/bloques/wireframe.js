import { ErrorConversion, leerEntidadOperacion, list, ruleNode, } from '../helpers.js';
const RE_CABECERA = /^(P-\d{2})\s+(\S.*)$/;
const RE_RUI = /^RUI-\d{2} · \S/;
const RE_COMPONENTE = /\[([^\]]+)\]/g;
const RE_LANZA = /lanza=(\S*)/g;
const AL_CAMBIAR = ['campo', 'area', 'editor', 'selector', 'check'];
export function cuandoDelComponente(tipo, textos) {
    const x = textos[0] ? ` «${textos[0]}»` : '';
    if (['tabla', 'lista', 'tarjeta'].includes(tipo))
        return 'al pulsar un elemento';
    if (tipo === 'pestanas')
        return 'al cambiar de pestaña';
    if (tipo === 'cola')
        return 'al llegar una petición';
    if (tipo === 'dialogo')
        return `al abrir${x}`;
    if (AL_CAMBIAR.includes(tipo))
        return `al cambiar${x}`;
    return `al pulsar${x}`;
}
function componente(inner, linea, fila, acciones) {
    const tipo = inner.match(/^\s*(\w+)/)?.[1];
    if (!tipo)
        throw new ErrorConversion(linea, `Componente «[${inner}]» en «${fila}»: tiene que empezar por su tipo (p. ej. «[boton "Enviar"]»)`);
    const textos = [...inner.matchAll(/"([^"]*)"/g)].map((y) => y[1]);
    const lanza = [...inner.matchAll(RE_LANZA)];
    if (lanza.length > 1)
        throw new ErrorConversion(linea, `Componente «[${inner}]» en «${fila}»: lleva más de un «lanza=»; un componente lanza una operación como mucho`);
    if (lanza.length) {
        const op = leerEntidadOperacion(lanza[0][1]);
        if (!op)
            throw new ErrorConversion(linea, `Componente «[${inner}]» en «${fila}»: «lanza=${lanza[0][1]}» tiene que ser «lanza=Entidad.Operación», sin espacios (p. ej. «lanza=Cuenta.Crear»)`);
        acciones.push({ ...op, cuando: cuandoDelComponente(tipo, textos), linea });
    }
    return {
        tipo,
        textos,
        alto: +(inner.match(/alto=(\d+)/)?.[1] || 0),
        destino: inner.match(/->\s*(P-\d{2})/)?.[1] || null,
        linea,
    };
}
function fila(resto, linea, acciones) {
    return resto.split(/\s\|\s/).map((col) => {
        const comps = [...col.matchAll(RE_COMPONENTE)].map((x) => componente(x[1], linea, `fila:${resto}`, acciones));
        if (!comps.length)
            throw new ErrorConversion(linea, `Fila sin componentes en «${col.trim()}»: cada columna lleva uno o más «[tipo "texto"]»`);
        return comps;
    });
}
function accion(resto, linea) {
    const i = resto.indexOf('·');
    const cuando = i < 0 ? '' : resto.slice(i + 1).trim();
    if (!cuando)
        throw new ErrorConversion(linea, `Acción «${resto.trim()}»: falta cuándo se lanza; se escribe «accion: Entidad.Operación · cuándo» (p. ej. «accion: Cuenta.Leer · al cargar»)`);
    const op = leerEntidadOperacion(resto.slice(0, i));
    if (!op)
        throw new ErrorConversion(linea, `Acción «${resto.trim()}»: «${resto.slice(0, i).trim()}» tiene que ser «Entidad.Operación»; se escribe «accion: Entidad.Operación · cuándo» (p. ej. «accion: Cuenta.Leer · al cargar»)`);
    return { ...op, cuando, linea };
}
export function parseWireframe(lineas, lineaInicial) {
    const cuerpo = lineas
        .map((raw, i) => ({ t: raw.trim(), linea: lineaInicial + i }))
        .filter((l) => l.t);
    const cabecera = cuerpo.shift();
    if (!cabecera)
        throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
    const m = cabecera.t.match(RE_CABECERA);
    if (!m)
        throw new ErrorConversion(cabecera.linea, `Pantalla «${cabecera.t}»: la primera línea tiene que ser «P-nn Nombre» (p. ej. «P-01 Mis cuentas»)`);
    const scr = {
        id: m[1],
        nombre: m[2],
        dialogo: null,
        sistema: null,
        datos: [],
        filas: [],
        ui: [],
        pestanas: [],
        acciones: [],
        linea: cabecera.linea,
    };
    let dest = scr.filas;
    for (const { t, linea } of cuerpo) {
        if (t.startsWith('pestana:')) {
            const nombre = t.slice(8).trim();
            if (!nombre)
                throw new ErrorConversion(linea, 'La pestaña no tiene nombre: se espera «pestana: Nombre»');
            scr.pestanas.push({ nombre, filas: (dest = []) });
        }
        else if (t.startsWith('dialogo:'))
            scr.dialogo = t.slice(8).trim();
        else if (t.startsWith('sistema:')) {
            scr.sistema = t.slice(8).trim();
            scr.lineaSistema = linea;
        }
        else if (t.startsWith('datos:')) {
            scr.datos = list(t.slice(6));
            scr.lineaDatos = linea;
        }
        else if (t.startsWith('ui:')) {
            const regla = t.slice(3).trim();
            if (!RE_RUI.test(regla))
                throw new ErrorConversion(linea, `Regla «${regla}»: «ui:» se escribe «ui: RUI-nn · texto»`);
            scr.ui.push(ruleNode({ text: regla, kids: [], ind: 0, linea }, { pantalla: scr.id }));
        }
        else if (t.startsWith('fila:'))
            dest.push(fila(t.slice(5), linea, scr.acciones));
        else if (t.startsWith('accion:'))
            scr.acciones.push(accion(t.slice(7), linea));
        else
            throw new ErrorConversion(linea, `Línea «${t}» no reconocida en el wireframe: debe empezar por datos:, dialogo:, sistema:, fila:, pestana:, accion: o ui:`);
    }
    if (scr.pestanas.length) {
        const comunes = scr.filas;
        scr.filasComunes = comunes;
        scr.filas = [...comunes, ...scr.pestanas[0].filas];
    }
    return scr;
}
//# sourceMappingURL=wireframe.js.map