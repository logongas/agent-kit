export declare class ErrorConversion extends Error {
    readonly linea: number;
    readonly mensaje: string;
    constructor(linea: number, mensaje: string);
}
export declare const REF_TYPES = "RUI|RES|VAL|RN|CC|CU|ESC|R|P|S|Q";
export declare const refType: (id: string) => string;
export declare function splitTop(s: string, sep?: string): string[];
export declare const list: (s?: string) => string[];
export interface KvItem {
    key: string;
    value: string;
    list: string[];
    listLineas: number[];
    linea: number;
}
export interface KvBlock {
    title: string;
    linea: number;
    id: string | null;
    name: string;
    items: KvItem[];
    get(k: string): KvItem | undefined;
    all(k: string): KvItem[];
}
export declare function kvBlock(lines: string[], lineaInicial: number): KvBlock;
export interface NodoArbol {
    text: string;
    kids: NodoArbol[];
    ind: number;
    linea: number;
}
export declare function tree(lines: string[], lineaInicial: number): NodoArbol[];
export declare const kv: (t: string) => {
    k: string;
    v: string;
} | null;
export declare const unquote: (v?: string) => string;
export type TipoRegla = 'RES' | 'CC' | 'VAL' | 'RN' | 'RUI';
export declare const ATRIBUTOS_REGLA: Readonly<Record<TipoRegla, readonly string[]>>;
export interface ExtraRegla {
    entidad?: string;
    accion?: string;
    pantalla?: string;
    campo?: string;
}
export interface ReglaIntermedia extends ExtraRegla {
    id: string;
    tipo: string;
    texto: string;
    ejemplos: string[];
    requisitos: string[];
    nombre: string;
    linea: number;
    lineaRequisitos?: number;
    mensaje?: string;
    cuando?: string;
    calculo?: string;
}
export declare function ruleNode(node: NodoArbol, extra?: ExtraRegla): ReglaIntermedia;
export declare function letraPrincipal<T extends {
    n: string;
}>(pasos: T[], alts: {
    n: string;
}[]): T[];
export interface AccionPaso {
    entidad: string;
    nombre: string;
}
export declare const PATRON_ENTIDAD_OPERACION = "([A-Z\u00C1\u00C9\u00CD\u00D3\u00DA\u00D1]\\w*)\\.([A-Z\u00C1\u00C9\u00CD\u00D3\u00DA\u00D1][\\w\u00E1\u00E9\u00ED\u00F3\u00FA\u00F1 ]*)";
export declare function leerEntidadOperacion(texto: string): AccionPaso | null;
export interface PasoLeido {
    n: string;
    text: string;
    screen: string | null;
    rules: string[];
    accion: AccionPaso | null;
}
export interface PasoIntermedio extends PasoLeido {
    linea: number;
}
export declare function parseStep(line: string): PasoLeido;
export declare const claveSeccion: (h: string) => string;
