"""Comprueba las vistas y los avisos contra un grafo: lo que pide el contrato de «vistas» y «avisos»."""
from __future__ import annotations

from escaner import esquema
from escaner.grafo import repetidos

MAX_ARQUITECTURA = 4


def errores_de_vistas(g, vistas, avisos):
    """Las vistas y los avisos contra el Indice de un grafo ya comprobado. Lo usan el grafo entero y, antes de unirlo, un vistas.json."""
    r = []
    for i, v in enumerate(vistas):
        r += esquema.errores(v, esquema.definicion("vista"), "vistas[{}]".format(i))
    for i, a in enumerate(avisos):
        r += esquema.errores(a, esquema.definicion("aviso"), "avisos[{}]".format(i))
    if r:
        return r
    r = repetidos([v["id"] for v in vistas], "vistas")
    cuantas = sum(v["grupo"] == "arquitectura" for v in vistas)
    if cuantas > MAX_ARQUITECTURA:
        r.append("vistas: hay {} de arquitectura y como máximo son {}".format(cuantas, MAX_ARQUITECTURA))
    for v in vistas:
        r += ["Vista «{}»{}".format(v["id"], e) for e in _vista(g, v)]
    for a in avisos:
        r += ["Aviso «{}»: «{}» no existe".format(a["titulo"], i) for i in a["nodos"] if i not in g.nodos]
        r += ["Aviso «{}»: {}".format(a["titulo"], e) for e in _codigo(g, a.get("codigo"), None)]
    return r


def _corto(i):
    return "la persona" if i is None else i.rsplit("/", 1)[-1]


def _visibles(g, ids):
    for i in ids:
        if not g.es_pieza(i):
            yield ": «{}», de «visibles», no existe o no es una pieza".format(i)
        elif g.nodos[i]["en"] == "antes":
            yield ": «{}», de «visibles», ya no existe".format(i)


def _flechas(g, flechas, ve, donde):
    for f in flechas:
        que = "{}, flecha de {} a {}".format(donde, _corto(f["de"]), _corto(f["a"]))
        for i in (f["de"], f["a"]):
            if i not in ve:
                yield "{}: «{}» no está en «visibles»".format(que, i)
        if not g.salto_valido(f["de"], f["a"]):
            yield que + ": no hay ningún salto entre ellas"


def _vista(g, v):
    abiertas, ve = set(v["abiertas"]), set(v["visibles"])
    for c in v["abiertas"]:
        if not g.es_carpeta(c):
            yield ": «{}», de «abiertas», no existe o no es una carpeta".format(c)
        else:
            for p in g.antecesores(c):
                if p not in abiertas:
                    yield ": «{}» está abierta dentro de «{}», que no lo está".format(c, p)
    yield from _visibles(g, v["visibles"])
    yield from _flechas(g, v["flechas"], ve, "")
    for n, p in enumerate(v["pasos"], 1):
        que, de, a = ", paso {}".format(n), p["de"], p["a"]
        puntas = [a] if de is None else [de, a]
        for i in puntas:
            if i not in ve:
                yield "{}: «{}» no está en «visibles»".format(que, i)
        if de is None:
            if n > 1:
                yield que + ": solo el primero puede empezar sin «de»"
        else:
            x, y = (a, de) if p.get("vuelta") else (de, a)
            if not g.salto_valido(x, y):
                yield "{}: no hay ningún salto de {} a {}.{}".format(que, _corto(x), _corto(y), "" if not g.salto_valido(y, x) else
                    "\n  Al revés sí lo hay: " + ("quítale «vuelta»." if p.get("vuelta") else "si es la respuesta, ponle \"vuelta\": true."))
            if v["grupo"] == "arquitectura" and g.es_pieza(de) and g.es_pieza(a):
                # La carpeta cerrada de más afuera es la que se ve en lugar de la pieza.
                cerradas = [next((c for c in g.antecesores(i) if c not in abiertas), None) for i in puntas]
                if cerradas[0] is not None and cerradas[0] == cerradas[1]:
                    yield "{}: no se vería, las dos puntas están dentro de «{}», que está cerrada".format(que, cerradas[0])
        for e in _codigo(g, p.get("codigo"), puntas):
            yield "{}: {}".format(que, e)
    comparar, tambien = v.get("comparar"), set()
    if comparar:
        tambien = set(comparar["visibles"])
        for e in _visibles(g, comparar["visibles"]):
            yield ", comparar" + e
        yield from _flechas(g, comparar["flechas"], ve | tambien, ", comparar")
    for i in v.get("rotulos", {}):
        if i not in ve | tambien and not (g.es_carpeta(i) and any(i in g.antecesores(x) for x in ve | tambien if x in g.nodos)):
            yield ": el rótulo de «{}» no se vería".format(i)
    if "pantalla" in v:
        pantalla = g.pantallas.get(v["pantalla"]["id"])
        if pantalla is None:
            yield ": la pantalla «{}» no existe".format(v["pantalla"]["id"])
        else:
            for z in v["pantalla"]["zonas"]:
                if z not in [x["id"] for x in pantalla["zonas"]]:
                    yield ": la pantalla «{}» no tiene la zona «{}»".format(pantalla["id"], z)


def _lineas(texto):
    """Las líneas de un texto. El salto final cierra la última: no abre otra vacía."""
    lineas = texto.split("\n")
    return lineas[:-1] if lineas[-1] == "" else lineas


def _codigo(g, codigo, piezas):
    if codigo is None:
        return
    ruta = codigo["fichero"]
    texto = g.ficheros.get(ruta, {}).get("ahora")
    if texto is None:
        yield "el fichero «{}» no está en el grafo o ya no existe".format(ruta)
        return
    if piezas is not None and g.duena(ruta) not in piezas:
        yield "«{}» no es de ninguna de sus dos puntas".format(ruta)
    lineas = _lineas(texto)[codigo["desde"] - 1:codigo["hasta"]]
    if codigo["hasta"] < codigo["desde"] or len(lineas) != codigo["hasta"] - codigo["desde"] + 1:
        yield "«{}» no tiene las líneas {}-{}".format(ruta, codigo["desde"], codigo["hasta"])
    elif "marca" in codigo and not any(codigo["marca"] in x for x in lineas):
        yield "«{}» no está dentro de ninguna de las líneas {}-{} de «{}»".format(codigo["marca"], codigo["desde"], codigo["hasta"], ruta)
