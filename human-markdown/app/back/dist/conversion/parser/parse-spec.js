import { parseAccion } from './bloques/accion.js';
import { parseActor } from './bloques/actor.js';
import { parseBreadboard, } from './bloques/breadboard.js';
import { parseCasoUso } from './bloques/caso-uso.js';
import { parseDiagrama } from './bloques/diagrama.js';
import { parseEntidad } from './bloques/entidad.js';
import { parseEscenario, } from './bloques/escenario.js';
import { parseEstados } from './bloques/estados.js';
import { parseWireframe, } from './bloques/wireframe.js';
import { ErrorConversion, claveSeccion } from './helpers.js';
export const REGISTRO_PARSERS = new Map([
    ['actor', parseActor],
    ['entidad', parseEntidad],
    ['accion', parseAccion],
    ['caso-uso', parseCasoUso],
    ['escenario', parseEscenario],
    ['estados', parseEstados],
    ['diagrama', parseDiagrama],
    ['breadboard', parseBreadboard],
    ['wireframe', parseWireframe],
]);
function sinComillas(valor) {
    const v = valor.trim();
    return v.length >= 2 &&
        v[0] === v[v.length - 1] &&
        (v[0] === '"' || v[0] === "'")
        ? v.slice(1, -1)
        : v;
}
const RE_PENDIENTE = /^-\s+(\w-\d{2})\s+·\s+(.*)$/;
export function parseSpec(md, parsers = REGISTRO_PARSERS) {
    const modelo = {
        meta: {},
        titulo: '',
        texto: {},
        actores: [],
        requisitos: [],
        entidades: [],
        acciones: [],
        estados: [],
        diagramas: { entidades: [], pantallas: [] },
        casos: [],
        escenarios: [],
        breadboard: [],
        pantallas: [],
        supuestos: [],
        preguntas: [],
    };
    const errores = [];
    const lineas = md.replace(/\r/g, '').split('\n');
    let inicio = 0;
    if (lineas[0] === '---') {
        const fin = lineas.indexOf('---', 1);
        if (fin < 0) {
            errores.push(new ErrorConversion(1, 'Front-matter sin cerrar'));
        }
        else {
            let fuentes = null;
            for (const l of lineas.slice(1, fin)) {
                const m = l.match(/^(\w+):\s*(.*)$/);
                if (m) {
                    fuentes = null;
                    if (m[1] === 'sources' && m[2].trim() === '') {
                        fuentes = [];
                        modelo.meta.sources = fuentes;
                    }
                    else {
                        modelo.meta[m[1]] = m[2];
                    }
                    continue;
                }
                const r = fuentes && l.match(/^\s+(?:-\s*)?resource:\s*(.*)$/);
                if (fuentes && r && sinComillas(r[1]))
                    fuentes.push({ resource: sinComillas(r[1]) });
            }
            inicio = fin + 1;
        }
    }
    const textoPorSeccion = new Map();
    const anadirTexto = (seccion, l) => {
        const t = textoPorSeccion.get(seccion);
        if (t)
            t.push(l);
        else
            textoPorSeccion.set(seccion, [l]);
    };
    const despachar = (tipo, buf, lineaApertura, seccion) => {
        if (tipo === 'regla') {
            errores.push(new ErrorConversion(lineaApertura, 'Bloque «regla» suelto: las reglas van dentro de una entidad, una acción o un wireframe'));
            return;
        }
        const parser = parsers.get(tipo);
        if (!parser) {
            errores.push(new ErrorConversion(lineaApertura, tipo
                ? `Tipo de bloque desconocido: «${tipo}»`
                : 'Tipo de bloque desconocido: el bloque no indica su tipo'));
            return;
        }
        let r;
        try {
            r = parser(buf, lineaApertura + 1);
        }
        catch (e) {
            if (e instanceof ErrorConversion) {
                errores.push(e);
                return;
            }
            throw e;
        }
        switch (tipo) {
            case 'actor':
                modelo.actores.push(r);
                break;
            case 'entidad':
                modelo.entidades.push(r);
                break;
            case 'accion':
                modelo.acciones.push(r);
                break;
            case 'caso-uso':
                modelo.casos.push(r);
                break;
            case 'escenario':
                modelo.escenarios.push(r);
                break;
            case 'estados':
                modelo.estados.push(r);
                break;
            case 'diagrama':
                modelo.diagramas[seccion === 'entidades' ? 'entidades' : 'pantallas'].push(r);
                break;
            case 'breadboard':
                if (Array.isArray(r))
                    modelo.breadboard.push(...r);
                else
                    modelo.breadboard.push(r);
                break;
            case 'wireframe':
                modelo.pantallas.push(r);
                break;
            default:
                errores.push(new ErrorConversion(lineaApertura, `El tipo de bloque «${tipo}» no tiene destino en el modelo`));
        }
    };
    let seccion = '';
    let fence = null;
    let buf = [];
    for (let i = inicio; i < lineas.length; i++) {
        const line = lineas[i];
        if (fence) {
            if (line.startsWith('```')) {
                despachar(fence.tipo, buf, fence.linea, seccion);
                fence = null;
                buf = [];
            }
            else
                buf.push(line);
            continue;
        }
        if (line.startsWith('```')) {
            fence = { tipo: line.slice(3).trim(), linea: i + 1 };
            continue;
        }
        if (line.startsWith('# ')) {
            modelo.titulo = line.slice(2).trim();
            continue;
        }
        if (line.startsWith('## ')) {
            seccion = claveSeccion(line.slice(3).trim());
            continue;
        }
        if (!line.trim()) {
            anadirTexto(seccion, '');
            continue;
        }
        if (seccion === 'requisitos' && line.startsWith('|')) {
            const cells = line
                .split('|')
                .slice(1, -1)
                .map((c) => c.trim());
            if (/^R-\d+/.test(cells[0]))
                modelo.requisitos.push({
                    id: cells[0],
                    texto: cells[1] ?? '',
                    prioridad: cells[2] ?? '',
                    linea: i + 1,
                });
            continue;
        }
        const pendiente = line.match(RE_PENDIENTE);
        if (pendiente && seccion === 'supuestos') {
            modelo.supuestos.push({
                id: pendiente[1],
                texto: pendiente[2],
                linea: i + 1,
            });
            continue;
        }
        if (pendiente && seccion === 'preguntas-abiertas') {
            modelo.preguntas.push({
                id: pendiente[1],
                texto: pendiente[2],
                linea: i + 1,
            });
            continue;
        }
        anadirTexto(seccion, line);
    }
    if (fence)
        errores.push(new ErrorConversion(fence.linea, `Bloque «${fence.tipo}» sin cerrar: falta la valla de cierre`));
    modelo.texto = Object.fromEntries([...textoPorSeccion].map(([k, ls]) => [
        k,
        ls
            .join('\n')
            .split(/\n\s*\n/)
            .map((p) => p.replace(/\n/g, ' ').trim())
            .filter(Boolean),
    ]));
    return { modelo, errores };
}
//# sourceMappingURL=parse-spec.js.map