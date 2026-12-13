export const normalizar = (s) => s.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function resolverActores(texto, actores) {
    const declarados = actores.map((nombre) => ({
        nombre,
        normalizado: normalizar(nombre),
    }));
    const encontrados = new Set();
    const noExisten = [];
    for (const trozo of texto.split(',')) {
        const n = normalizar(trozo);
        const encajan = declarados.filter((a) => a.normalizado === n || a.normalizado.startsWith(`${n} `));
        if (!encajan.length)
            noExisten.push(trozo.trim());
        for (const a of encajan)
            encontrados.add(a.nombre);
    }
    return {
        actores: [...new Set(actores.filter((a) => encontrados.has(a)))],
        noExisten,
    };
}
//# sourceMappingURL=actores.js.map