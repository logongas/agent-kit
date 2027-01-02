"""Las vistas de las pantallas, que no necesitan criterio: salen de «pantallas» y de «relaciones»."""
from __future__ import annotations


def alcance(raiz, relaciones):
    """Lo que se alcanza ahora desde raiz, sin pasar por las «abre» y parándose en la primera pieza a la que se llega por «http»."""
    salen = {}
    for r in relaciones:
        if r["en"] != "antes" and r["clase"] != "abre":
            salen.setdefault(r["de"], []).append(r)
    visto, seguidas, cola = set(raiz), set(raiz), list(raiz)
    while cola:
        for r in salen.get(cola.pop(), []):
            visto.add(r["a"])
            # Aparte de visto: a una pieza se puede llegar por «http» y también por otro camino que sí sigue.
            if r["clase"] != "http" and r["a"] not in seguidas:
                seguidas.add(r["a"])
                cola.append(r["a"])
    return visto


def vistas_de_pantallas(nodos, relaciones, pantallas):
    """Una vista del grupo «pantalla» por cada una, en su orden."""
    padre = {n["id"]: n["padre"] for n in nodos}

    def padres(i):
        """Las carpetas que la contienen, de dentro afuera: la última es la raíz de su árbol."""
        r = []
        while padre[i] is not None:
            i = padre[i]
            r.append(i)
        return r

    vistas = []
    for p in pantallas:
        visibles = alcance(p["raiz"], relaciones) | {z["nodo"] for z in p["zonas"]}
        arboles = {(padres(i) or [i])[-1] for i in p["raiz"]}
        abiertas = {c for i in visibles for c in padres(i) if padres(i)[-1] in arboles}
        vistas.append({"id": "pantalla-" + p["id"], "nombre": p["nombre"], "grupo": "pantalla", "abiertas": sorted(abiertas),
                       "visibles": sorted(visibles), "flechas": [], "pasos": [],
                       "pantalla": {"id": p["id"], "zonas": [z["id"] for z in p["zonas"]]}})
    return vistas
