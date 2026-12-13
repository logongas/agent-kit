const ACCION_DE_PERSONA = /\b(pulsa|toca|selecciona|elige|escribe|rellena|marca|introduce|pestaña)\b/i;
export function esAccionDePersona(texto) {
    return ACCION_DE_PERSONA.test(texto);
}
function regla(inicial, pasos, i) {
    let s = inicial;
    i = Math.max(0, i);
    for (let k = 0; k < Math.min(i, pasos.length); k++)
        if (pasos[k].screen)
            s = pasos[k].screen;
    const p = pasos[i];
    return p?.screen && !esAccionDePersona(p.text) ? p.screen : s;
}
export function pantallaDelPaso(caso, i) {
    const inicial = caso.pantallas[0];
    return inicial ? regla(inicial, caso.pasos, i) : null;
}
export function pantallaDeAlternativa(caso, alternativa) {
    const num = parseInt(alternativa.n, 10);
    const k = caso.pasos.findIndex((p) => parseInt(p.n, 10) === num);
    return pantallaDelPaso(caso, k >= 0 ? k : Math.max(0, num - 1 || 0));
}
export function pantallasDePasos(caso) {
    return caso.pasos.map((_, i) => pantallaDelPaso(caso, i));
}
export function pantallasDeAlternativas(caso) {
    return caso.alternativas.map((a) => pantallaDeAlternativa(caso, a));
}
export function pantallasDeEscenario(caso, escenario) {
    const inicial = caso?.pantallas[0];
    return escenario.pasos.map((_, i) => inicial ? regla(inicial, escenario.pasos, i) : null);
}
//# sourceMappingURL=pantalla-del-paso.js.map