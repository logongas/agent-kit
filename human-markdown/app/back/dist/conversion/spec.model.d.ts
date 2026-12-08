export interface SpecMeta {
    proyecto: string;
    modulo: string;
    version?: string;
    estado?: string;
    origen?: string;
    description?: string;
    sources?: {
        resource: string;
    }[];
}
export interface SpecActor {
    nombre: string;
    icono: 'persona' | 'empresa' | 'sistema';
    identifica?: string;
    externo?: boolean;
    puede?: string[];
    nota?: string;
}
export interface SpecRequisito {
    id: string;
    texto: string;
    prioridad: 'imprescindible' | 'deseable' | 'fuera de alcance';
}
export type TipoCampo = 'entero' | 'decimal' | 'texto' | 'fecha' | 'fecha-hora' | 'booleano' | 'enum';
export interface SpecCampo {
    nombre: string;
    tipo: TipoCampo;
    tamano?: number;
    valores?: string[];
    obligatorio?: boolean;
    calculado?: boolean;
    autogenerado?: boolean;
    unico?: boolean;
    condiciones?: string[];
    nota?: string;
}
export interface SpecRelacion {
    verbo: string;
    cardinalidad: string;
    destino: string;
}
interface SpecReglaBase {
    texto: string;
    ejemplos?: string[];
    requisitos?: string[];
}
export interface SpecRES extends SpecReglaBase {
    id: string;
    campo?: string;
    mensaje?: string;
}
export interface SpecCC extends SpecReglaBase {
    id: string;
    cuando?: string;
    calculo?: string;
}
export interface SpecVAL extends SpecReglaBase {
    id: string;
    campo?: string;
    mensaje: string;
}
export interface SpecRN extends SpecReglaBase {
    id: string;
}
export interface SpecRUI extends SpecReglaBase {
    id: string;
}
export type SpecRegla = SpecRES | SpecCC | SpecVAL | SpecRN | SpecRUI;
export interface SpecOperacion {
    nombre: string;
    noSePermite?: string;
    actor?: string;
    actores?: string[];
    requisitos?: string[];
    envia?: {
        campos: string[];
        nota?: string;
    };
    alcance?: string;
    valida?: SpecVAL[];
    hace?: SpecRN[];
}
export interface SpecEntidad {
    nombre: string;
    descripcion?: string;
    campos: SpecCampo[];
    relaciones?: SpecRelacion[];
    restricciones?: SpecRES[];
    calculados?: SpecCC[];
    operaciones?: SpecOperacion[];
}
export interface SpecDiagramaDatos {
    nombre: string;
    entidades: string[];
}
export interface SpecDiagramaPantallas {
    nombre: string;
    pantallas: string[];
}
export interface SpecTransicion {
    desde: string;
    hasta: string;
    etiqueta?: string;
    guarda?: string;
}
export interface SpecEstados {
    entidad: string;
    transiciones: SpecTransicion[];
}
export interface SpecPaso {
    n: string;
    texto: string;
    pantalla?: string;
    ocurreEn?: string;
    esAccion?: true;
    operacion?: {
        entidad: string;
        operacion: string;
    };
    reglas?: string[];
}
export interface SpecEspera {
    texto: string;
    pantalla?: string;
}
export interface SpecEscenario {
    id: string;
    nombre: string;
    tipo: 'feliz' | 'error' | 'alternativa' | 'pantalla';
    prueba?: string[];
    partida: string;
    pasos: SpecPaso[];
    espera: SpecEspera[];
}
export interface SpecCasoUso {
    id: string;
    nombre: string;
    actor: string;
    actores: string[];
    requisitos?: string[];
    pantallas: string[];
    pasos: SpecPaso[];
    alternativas?: SpecPaso[];
    escenarios?: SpecEscenario[];
}
export type TipoComponente = 'titulo' | 'texto' | 'nota' | 'boton' | 'enlace' | 'campo' | 'area' | 'editor' | 'selector' | 'check' | 'dato' | 'tabla' | 'lista' | 'tarjeta' | 'imagen' | 'menu' | 'pestanas' | 'dialogo' | 'cola';
export interface SpecComponente {
    tipo: TipoComponente;
    textos?: string[];
    alto?: number;
    destino?: string;
}
export type SpecFila = SpecComponente[][];
export interface SpecAffordance {
    nombre: string;
    campo?: boolean;
    detalle?: string;
    destino?: string;
}
export interface SpecAccionPantalla {
    entidad: string;
    nombre: string;
    cuando: string;
}
export interface SpecPantalla {
    id: string;
    nombre: string;
    sistema?: string;
    dialogo?: string;
    datos?: string[];
    acciones?: SpecAccionPantalla[];
    affordances?: SpecAffordance[];
    filas?: SpecFila[];
    pestanas?: {
        nombre: string;
        filas: SpecFila[];
    }[];
    ui?: SpecRUI[];
}
export interface SpecPendiente {
    id: string;
    texto: string;
}
export interface SpecPunto {
    x: number;
    y: number;
}
export interface SpecMarca {
    huella: string;
    fecha: string;
}
export interface SpecPendienteDecidido {
    huella: string;
    decision: 'confirmado' | 'corregido' | 'respondido';
    texto?: string;
}
export interface SpecVista {
    posiciones?: Record<string, Record<string, SpecPunto>>;
    revisado?: Record<string, SpecMarca>;
    pendiente?: Record<string, SpecPendienteDecidido>;
}
export interface SpecJson {
    formato: 'human-spec/spec@1';
    meta: SpecMeta;
    titulo: string;
    resumen: string;
    problema: string;
    actores: SpecActor[];
    requisitos: SpecRequisito[];
    datos: {
        texto?: string;
        entidades: SpecEntidad[];
        textoDiagramas?: string;
        diagramas?: SpecDiagramaDatos[];
    };
    estados: SpecEstados[];
    casosUso: SpecCasoUso[];
    pantallas: {
        texto?: string;
        lista: SpecPantalla[];
        textoDiagramas?: string;
        diagramas?: SpecDiagramaPantallas[];
    };
    supuestos: SpecPendiente[];
    preguntas: SpecPendiente[];
    vista?: SpecVista;
}
export {};
