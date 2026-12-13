import { ErrorConversion, kvBlock, letraPrincipal, list, parseStep, } from '../helpers.js';
const RE_ID = /^CU-\d{2}$/;
function pasosDe(item, id) {
    return (item?.list ?? []).map((l, i) => {
        const paso = parseStep(l);
        const linea = item.listLineas[i];
        if (!paso.n)
            throw new ErrorConversion(linea, `El paso «${l}» del caso de uso ${id} no empieza por su número («1. », «2b. »…)`);
        return { ...paso, linea };
    });
}
export function parseCasoUso(lineas, lineaInicial) {
    const b = kvBlock(lineas, lineaInicial);
    if (b.id === null || !RE_ID.test(b.id) || !b.name)
        throw new ErrorConversion(b.linea, `Título de caso de uso «${b.title}»: se espera «CU-nn · Nombre»`);
    const alternativas = pasosDe(b.get('alternativas'), b.id);
    return {
        id: b.id,
        nombre: b.name,
        actor: b.get('actor')?.value,
        requisitos: list(b.get('requisitos')?.value),
        pantallas: list(b.get('pantallas')?.value),
        pasos: letraPrincipal(pasosDe(b.get('pasos'), b.id), alternativas),
        alternativas,
        linea: b.linea,
        lineaActor: b.get('actor')?.linea,
        lineaRequisitos: b.get('requisitos')?.linea,
        lineaPantallas: b.get('pantallas')?.linea,
    };
}
//# sourceMappingURL=caso-uso.js.map