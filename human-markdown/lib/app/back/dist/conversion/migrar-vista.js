const posicionNueva = (k) => k
    .replace(/^datos(?=\/|$)/, 'diagramas-entidades')
    .replace(/^pantallas(-wf)?(?=\/|$)/, 'diagramas-pantallas');
const revisadoNuevo = (k) => k.replace(/^diagrama:datos(?=\/|$)/, 'diagrama:entidades');
function renombrar(o, f) {
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]));
}
export function migrarVista(vista) {
    if (!vista)
        return vista;
    const migrada = { ...vista };
    if (migrada.posiciones)
        migrada.posiciones = renombrar(migrada.posiciones, posicionNueva);
    if (migrada.revisado)
        migrada.revisado = renombrar(migrada.revisado, revisadoNuevo);
    return migrada;
}
//# sourceMappingURL=migrar-vista.js.map