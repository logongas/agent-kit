"""La receta repetida: los nombres propios de dos piezas hermanas, que no cuentan al compararlas (receta.nombres)."""
from __future__ import annotations

import re
import unicodedata


def plural(singular, irregulares=None):
    """pedido-urgente -> pedidos-urgentes, salvo lo que diga irregulares ({singular: plural})."""
    return (irregulares or {}).get(singular) or "-".join(p + ("s" if p[-1] in "aeiou" else "es") for p in singular.split("-"))


def formas(nombre):
    """Las escrituras de un nombre con guiones, sin acentos, de la más larga a la más corta."""
    p = nombre.split("-")
    may = [x.capitalize() for x in p]
    r = {"-".join(p), "_".join(p), "_".join(p).upper(), p[0] + "".join(may[1:]), "".join(may), "".join(p),
         " ".join(p), " ".join([may[0]] + p[1:]), " ".join(may), " ".join(p).upper()}
    return sorted(r, key=lambda x: (-len(x), x))


def sin_acentos(texto):
    """Letra a letra, para que las posiciones sigan valiendo. La ñ se queda."""
    return "".join(c if c in "ñÑ" else unicodedata.normalize("NFD", c)[0] for c in texto)


def usadas(singular, textos, irregulares=None):
    """(formas del singular, formas del plural) que aparecen de verdad en los textos, con sus acentos. Gana la más larga."""
    de = {f: 1 for f in formas(plural(singular, irregulares))}
    de.update({f: 0 for f in formas(singular)})                         # si el plural es igual, es el singular
    busca = re.compile("|".join(re.escape(f) for f in sorted(de, key=lambda x: (-len(x), x))))
    r = (set(), set())
    for t in textos:
        for m in busca.finditer(sin_acentos(t)):
            r[de[m.group()]].add(t[m.start():m.end()])
    return sorted(r[0]), sorted(r[1])


def entidad_propia(id_pieza, entidades, irregulares=None):
    """La entidad del último tramo del id o, si no la tiene, la del más cercano. None si no hay ninguna."""
    for tramo in reversed(id_pieza.split("/")):
        t = sin_acentos(tramo)
        hay = [(len(f), e) for e in entidades for f in formas(e) + formas(plural(e, irregulares)) if f in t]
        if hay:
            return max(hay)[1]
    return None


def nombres(mia, suya, entidades, irregulares=None):
    """receta.nombres de dos piezas, cada una {"id", "textos"}; "textos" son sus rutas y su código. [] si no hay nada que quitar."""
    lados = []
    for p in (mia, suya):
        e = entidad_propia(p["id"], entidades, irregulares)
        lados.append(usadas(e, p["textos"], irregulares) if e else ([], []))
    return [{"mio": m, "suyo": s} for m, s in zip(*lados) if m or s]
