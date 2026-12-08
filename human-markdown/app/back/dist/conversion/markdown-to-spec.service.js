var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Injectable } from '@nestjs/common';
import { resolverActores } from './actores.js';
import { migrarVista } from './migrar-vista.js';
import { esAccionDePersona, pantallasDeAlternativas, pantallasDeEscenario, pantallasDePasos, } from './pantalla-del-paso.js';
import { parseSpec } from './parser/parse-spec.js';
import { SpecSemanticaService } from './spec-semantica.service.js';
const VACIAS_SIEMPRE = new Set([
    'resumen',
    'problema',
    'actores',
    'requisitos',
    'estados',
    'casosUso',
    'supuestos',
    'preguntas',
    'datos.entidades',
    'pantallas.lista',
]);
const LISTAS_VACIAS = new Set(['campos', 'filas', 'pasos', 'transiciones']);
const sobra = (ruta, k, v) => !VACIAS_SIEMPRE.has(ruta) &&
    (v == null ||
        v === '' ||
        v === false ||
        (Array.isArray(v) && !v.length && !LISTAS_VACIAS.has(k)));
function limpiar(o, ruta = '') {
    if (Array.isArray(o))
        return o.map((x) => limpiar(x, `${ruta}[]`));
    if (o && typeof o === 'object') {
        const r = {};
        for (const [k, v] of Object.entries(o)) {
            const rutaHija = ruta ? `${ruta}.${k}` : k;
            if (sobra(rutaHija, k, v))
                continue;
            r[k] = limpiar(v, rutaHija);
        }
        return r;
    }
    return o;
}
function textoDeSeccion(md, titulo) {
    const lines = md.replace(/\r/g, '').split('\n');
    const i = lines.findIndex((l) => l === `## ${titulo}`);
    if (i < 0)
        return [];
    const trozos = [[]];
    let fence = false;
    for (const l of lines.slice(i + 1)) {
        if (l.startsWith('## '))
            break;
        if (l.startsWith('```')) {
            if (trozos.length === 1)
                trozos.push([]);
            fence = !fence;
            continue;
        }
        if (!fence)
            trozos[trozos.length - 1].push(l);
    }
    return trozos.map((t) => t
        .join('\n')
        .split(/\n\s*\n/)
        .map((x) => x.replace(/\s*\n\s*/g, ' ').trim())
        .filter(Boolean)
        .join('\n\n'));
}
function regla(r, extra = []) {
    const o = { id: r.id, texto: r.texto };
    for (const k of extra)
        if (r[k] != null)
            o[k] = r[k];
    o.ejemplos = r.ejemplos;
    o.requisitos = r.requisitos;
    return o;
}
function campo(c) {
    const o = { nombre: c.nombre };
    const t = c.tipo.match(/^([\w-]+)(?:\((.*)\))?$/);
    o.tipo = t ? t[1] : c.tipo;
    if (t) {
        if (t[1] === 'enum') {
            if (t[2] !== undefined)
                o.valores = t[2].split(',').map((x) => x.trim());
        }
        else if (t[2])
            o.tamano = +t[2];
    }
    const otras = [];
    for (const m of c.mods) {
        const k = m.normalize('NFD').replace(/[̀-ͯ]/g, '');
        if (['obligatorio', 'calculado', 'autogenerado', 'unico'].includes(k))
            o[k] = true;
        else if (k !== 'opcional')
            otras.push(m);
    }
    o.condiciones = otras;
    o.nota = c.nota;
    return o;
}
function operacion(a, declarados) {
    if (a.no)
        return { nombre: a.nombre, noSePermite: a.no };
    const o = {
        nombre: a.nombre,
        actor: a.actor,
        actores: resolverActores(a.actor, declarados).actores,
        requisitos: a.requisitos,
    };
    if (a.envia) {
        const [lista, nota] = a.envia.split(' — ');
        o.envia = {
            campos: lista.trim() === 'nada' ? [] : lista.split(',').map((x) => x.trim()),
            nota,
        };
    }
    o.alcance = a.alcance;
    o.valida = a.valida.map((r) => regla(r, ['campo', 'mensaje']));
    o.hace = a.hace.map((r) => regla(r));
    return o;
}
const paso = (p, ocurreEn) => ({
    n: p.n.replace(/a$/, ''),
    texto: p.text,
    pantalla: p.screen,
    ocurreEn,
    esAccion: esAccionDePersona(p.text) || undefined,
    operacion: p.accion && {
        entidad: p.accion.entidad,
        operacion: p.accion.nombre,
    },
    reglas: p.rules,
});
const zip = (pasos, ocurren) => pasos.map((p, i) => paso(p, ocurren[i]));
const fila = (cols) => cols.map((col) => col.map((c) => ({
    tipo: c.tipo,
    textos: c.textos,
    alto: c.alto || null,
    destino: c.destino,
})));
let MarkdownToSpecService = class MarkdownToSpecService {
    semantica;
    constructor(semantica) {
        this.semantica = semantica;
    }
    convertir(textoMd, vistaAnterior) {
        const { modelo: M, errores } = parseSpec(textoMd);
        if (errores.length)
            return { json: undefined, errores };
        const erroresSemanticos = this.semantica.validar(M);
        if (erroresSemanticos.length)
            return { json: undefined, errores: erroresSemanticos };
        const parrafos = (k) => (M.texto[k] ?? []).join('\n\n');
        const accionesDe = (entidad) => M.acciones.filter((a) => a.entidad === entidad);
        const escenariosDe = (cuId) => M.escenarios.filter((x) => x.caso === cuId);
        const [txtDatos, txtDiagDatos] = textoDeSeccion(textoMd, 'Entidades');
        const [txtPant, txtDiagPant] = textoDeSeccion(textoMd, 'Breadboards');
        const wfById = new Map(M.pantallas.map((p) => [p.id, p]));
        const nombresDeActores = M.actores.map((a) => a.nombre);
        const out = {
            formato: 'human-spec/spec@1',
            meta: M.meta,
            titulo: M.titulo,
            resumen: parrafos('resumen'),
            problema: parrafos('problema'),
            actores: M.actores.map((a) => ({
                nombre: a.nombre,
                icono: a.icono,
                identifica: a.identifica,
                externo: a.externo,
                puede: a.puede,
                nota: a.nota,
            })),
            requisitos: M.requisitos.map((r) => ({
                id: r.id,
                texto: r.texto,
                prioridad: r.prioridad,
            })),
            datos: {
                texto: txtDatos,
                entidades: M.entidades.map((e) => ({
                    nombre: e.nombre,
                    descripcion: e.descripcion,
                    campos: e.campos.map(campo),
                    relaciones: e.relaciones.map((r) => ({
                        verbo: r.verbo,
                        cardinalidad: r.card,
                        destino: r.destino,
                    })),
                    restricciones: e.restricciones.map((r) => regla(r, ['campo', 'mensaje'])),
                    calculados: e.calculados.map((r) => regla(r, ['cuando', 'calculo'])),
                    operaciones: accionesDe(e.nombre).map((a) => operacion(a, nombresDeActores)),
                })),
                textoDiagramas: txtDiagDatos,
                diagramas: M.diagramas.entidades.map((d) => ({
                    nombre: d.nombre,
                    entidades: d.items,
                })),
            },
            estados: M.estados.map((s) => ({
                entidad: s.entidad,
                transiciones: s.trans.map((t) => ({
                    desde: t.from,
                    hasta: t.to,
                    etiqueta: t.label,
                    guarda: t.guard,
                })),
            })),
            casosUso: M.casos.map((c) => ({
                id: c.id,
                nombre: c.nombre,
                actor: c.actor,
                actores: resolverActores(c.actor ?? '', nombresDeActores).actores,
                requisitos: c.requisitos,
                pantallas: c.pantallas,
                pasos: zip(c.pasos, pantallasDePasos(c)),
                alternativas: zip(c.alternativas, pantallasDeAlternativas(c)),
                escenarios: escenariosDe(c.id).map((x) => ({
                    id: x.id,
                    nombre: x.nombre,
                    tipo: x.tipo,
                    prueba: x.prueba,
                    partida: x.partida,
                    pasos: zip(x.pasos, pantallasDeEscenario(c, x)),
                    espera: x.espera.map((p) => ({ texto: p.text, pantalla: p.screen })),
                })),
            })),
            pantallas: {
                texto: txtPant,
                lista: [
                    ...M.pantallas.map((p) => p.id),
                    ...M.breadboard.map((b) => b.id).filter((id) => !wfById.has(id)),
                ].map((id) => {
                    const wf = wfById.get(id);
                    const bb = M.breadboard.find((b) => b.id === id);
                    return {
                        id,
                        nombre: wf?.nombre || bb?.nombre,
                        sistema: wf?.sistema,
                        dialogo: wf?.dialogo,
                        datos: wf?.datos,
                        acciones: wf?.acciones.map((a) => ({
                            entidad: a.entidad,
                            nombre: a.nombre,
                            cuando: a.cuando,
                        })),
                        affordances: (bb?.affs ?? []).map((a) => ({
                            nombre: a.nombre,
                            campo: a.campo,
                            detalle: a.extra,
                            destino: a.destino,
                        })),
                        filas: wf ? (wf.filasComunes || wf.filas).map(fila) : undefined,
                        pestanas: wf?.pestanas.map((t) => ({
                            nombre: t.nombre,
                            filas: t.filas.map(fila),
                        })),
                        ui: wf?.ui.map((r) => regla(r)),
                    };
                }),
                textoDiagramas: txtDiagPant,
                diagramas: M.diagramas.pantallas.map((d) => ({
                    nombre: d.nombre,
                    pantallas: d.items,
                })),
            },
            supuestos: M.supuestos.map((x) => ({ id: x.id, texto: x.texto })),
            preguntas: M.preguntas.map((x) => ({ id: x.id, texto: x.texto })),
        };
        const json = {
            ...limpiar(out),
            vista: migrarVista(vistaAnterior) || {},
        };
        return { json, errores };
    }
};
MarkdownToSpecService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [SpecSemanticaService])
], MarkdownToSpecService);
export { MarkdownToSpecService };
//# sourceMappingURL=markdown-to-spec.service.js.map