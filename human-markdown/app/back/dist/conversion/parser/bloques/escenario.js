import { ErrorConversion, kvBlock, list, parseStep, } from '../helpers.js';
const RE_ID = /^ESC-\d{2}$/;
const RE_CASO = /^CU-\d{2}$/;
export function parseEscenario(lineas, lineaInicial) {
    const b = kvBlock(lineas, lineaInicial);
    if (b.id === null || !RE_ID.test(b.id) || !b.name)
        throw new ErrorConversion(b.linea, `Título de escenario «${b.title}»: se espera «ESC-nn · Nombre»`);
    const caso = b.get('caso');
    if (!caso)
        throw new ErrorConversion(b.linea, `El escenario ${b.id} no dice su caso de uso («caso: CU-nn»)`);
    if (!RE_CASO.test(caso.value))
        throw new ErrorConversion(caso.linea, `El caso «${caso.value}» del escenario ${b.id}: se espera «CU-nn»`);
    const pasos = b.get('pasos');
    return {
        id: b.id,
        nombre: b.name,
        caso: caso.value,
        tipo: b.get('tipo')?.value || 'feliz',
        prueba: list(b.get('prueba')?.value),
        partida: b.get('partida')?.value || '',
        pasos: (pasos?.list ?? []).map((l, i) => {
            const paso = parseStep(l);
            if (!paso.n)
                throw new ErrorConversion(pasos.listLineas[i], `El paso «${l}» del escenario ${b.id} no empieza por su número («1. », «2. »…)`);
            return { ...paso, linea: pasos.listLineas[i] };
        }),
        espera: (b.get('espera')?.list ?? []).map((l, i) => ({
            ...parseStep(l.replace(/^-\s*/, '')),
            linea: b.get('espera').listLineas[i],
        })),
        linea: b.linea,
        lineaCaso: caso.linea,
        lineaTipo: b.get('tipo')?.linea,
        lineaPrueba: b.get('prueba')?.linea,
    };
}
//# sourceMappingURL=escenario.js.map