"""Un grafo.json: consultarlo y comprobar que cumple su contrato. Lo que es solo de forma lo dice el esquema; aquí, lo que une unas partes con otras.

    python3 -B -m escaner.grafo <grafo.json>      (desde human-code/lib)
"""
from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict

from escaner import esquema

ESTADOS = ("nuevo", "cambiado", "receta", "igual", "borrado")


class Indice:
    """Un grafo con sus índices. Solo lectura."""

    def __init__(self, grafo):
        self.grafo = grafo
        self.nodos = {n["id"]: n for n in grafo["nodos"]}
        self.ficheros = grafo["ficheros"]
        self.pantallas = {p["id"]: p for p in grafo["pantallas"]}
        self._duena = {}
        for n in grafo["nodos"]:
            for ruta in n.get("ficheros", []) + n.get("tests", []):
                self._duena.setdefault(ruta, n["id"])
        self._va = defaultdict(set)                                     # flechas de ejecución de ahora
        self._implementan = defaultdict(set)                            # interfaz -> quien la implementa
        for r in grafo["relaciones"]:
            if r["en"] == "antes" or r["flujo"] == "no":
                continue
            x, y = (r["de"], r["a"]) if r["flujo"] == "directo" else (r["a"], r["de"])
            self._va[x].add(y)
            if r["flujo"] == "inverso":
                self._implementan[x].add(y)

    def es_pieza(self, i):
        return i in self.nodos and self.nodos[i]["clase"] == "fichero"

    def es_carpeta(self, i):
        return i in self.nodos and self.nodos[i]["clase"] == "carpeta"

    def existe_ahora(self, i):
        return i in self.nodos and self.nodos[i]["en"] != "antes"

    def duena(self, ruta):
        """La pieza de un fichero o de un test, o None."""
        return self._duena.get(ruta)

    def antecesores(self, i):
        """Las carpetas que lo contienen, de la raíz hacia dentro. Aguanta un grafo con ciclos."""
        r, p = [], self.nodos[i]["padre"]
        while p is not None and p in self.nodos and p not in r:
            r.insert(0, p)
            p = self.nodos[p]["padre"]
        return r

    def saltos_desde(self, x):
        """A dónde hay un salto válido: una flecha de ejecución, o dos pasando por la interfaz que implementa la segunda punta."""
        va = self._va.get(x, set())
        return sorted(va.union(*(self._implementan.get(i, set()) for i in va)))

    def salto_valido(self, x, y):
        return y in self.saltos_desde(x)


def comprobar_grafo(grafo):
    """Todos los errores, menos los de las vistas, que son de validar.py. Si falla la forma, solo esos: lo demás no se puede mirar."""
    mal = esquema.errores(grafo)
    if mal:
        return mal
    g = Indice(grafo)
    return _estados(g) + _nodos(g) + _ficheros(g) + _relaciones(g) + _pantallas(g) + _fuera(g)


def repetidos(valores, que):
    return ["{}: «{}» está {} veces".format(que, v, n) for v, n in Counter(valores).items() if n > 1]


def _estados(g):
    r = repetidos([t["id"] for t in g.grafo["tipos"]], "tipos")
    if sorted(e["id"] for e in g.grafo["estados"]) != sorted(ESTADOS):
        r.append("estados: tienen que estar los cinco, una vez cada uno: " + ", ".join(ESTADOS))
    return r


def _nodos(g):
    r = repetidos([n["id"] for n in g.grafo["nodos"]], "nodos")
    tipos, dentro = {t["id"] for t in g.grafo["tipos"]}, defaultdict(set)
    for n in g.grafo["nodos"]:
        mal = lambda texto: r.append("nodo «{}»: {}".format(n["id"], texto))
        if n["padre"] is not None and not g.es_carpeta(n["padre"]):
            mal("su padre «{}» no existe o no es una carpeta".format(n["padre"]))
            continue
        arriba = g.antecesores(n["id"])
        if n["id"] in arriba or (arriba and g.nodos[arriba[0]]["padre"] is not None):
            mal("sus padres dan vueltas: no llega a ninguna raíz")
            continue
        if n["clase"] == "carpeta":
            continue
        for p in arriba:
            dentro[p].update(("antes", "ahora") if n["en"] == "ambas" else (n["en"],))
        if n["tipo"] not in tipos:
            mal("el tipo «{}» no está en «tipos»".format(n["tipo"]))
        toca = {"borrado": "antes", "nuevo": "ahora", "receta": "ahora"}.get(n["estado"], "ambas")
        if n["en"] != toca:
            mal("con estado «{}», «en» tiene que ser «{}» y es «{}»".format(n["estado"], toca, n["en"]))
        if n["estado"] == "igual" and n["lineas"] != {"mas": 0, "menos": 0}:
            mal("está igual, pero tiene líneas cambiadas")
        if set(n.get("rutaAntes", {})) - set(n["ficheros"]):
            mal("«rutaAntes» nombra un fichero que no es suyo")
        receta = n.get("receta")
        if receta is None:
            if n["estado"] == "receta":
                mal("es receta y no dice de quién")
        elif not g.es_pieza(receta["de"]) or receta["de"] == n["id"]:
            mal("la receta «{}» no es otra pieza".format(receta["de"]))
        elif n["estado"] not in ("receta", "nuevo"):
            mal("solo una pieza nueva puede llevar «receta»")
        elif any(not x["mio"] and not x["suyo"] for x in receta.get("nombres", [])):
            mal("un grupo de «nombres» está vacío en los dos lados")
    for n in g.grafo["nodos"]:
        if n["clase"] == "carpeta":
            toca = "ambas" if len(dentro[n["id"]]) == 2 else "".join(dentro[n["id"]])
            if toca != n["en"]:
                r.append("carpeta «{}»: «en» tiene que ser «{}», por lo que lleva dentro".format(n["id"], toca)
                         if toca else "carpeta «{}»: está vacía".format(n["id"]))
    return r


def _ficheros(g):
    r, de = [], defaultdict(list)
    for n in g.grafo["nodos"]:
        for ruta in n.get("ficheros", []) + n.get("tests", []):
            de[ruta].append(n["id"])
            f = g.ficheros.get(ruta)
            if f is None:
                r.append("nodo «{}»: «{}» no está en «ficheros»".format(n["id"], ruta))
            elif ruta in n["ficheros"] and ((n["en"] == "ahora" and f["antes"] is not None) or (n["en"] == "antes" and f["ahora"] is not None)):
                r.append("nodo «{}»: solo es de «{}», pero «{}» tiene texto en la otra versión".format(n["id"], n["en"], ruta))
    r += ["fichero «{}»: está en varias piezas: {}".format(k, ", ".join(v)) for k, v in de.items() if len(v) > 1]
    r += ["fichero «{}»: no es de ninguna pieza".format(k) for k in g.ficheros if k not in de]
    return r + ["fichero «{}»: no tiene texto en ninguna versión".format(k) for k, f in g.ficheros.items() if f["antes"] is None and f["ahora"] is None]


def _relaciones(g):
    r = repetidos(["{de} -> {a} ({clase}, {en})".format(**x) for x in g.grafo["relaciones"]], "relaciones")
    for x in g.grafo["relaciones"]:
        mal = lambda texto: r.append("relación {de} -> {a} ({clase}): {0}".format(texto, **x))
        malas = [i for i in (x["de"], x["a"]) if not g.es_pieza(i)]
        if malas:
            mal("«{}» no existe o no es una pieza".format(malas[0]))
            continue
        if x["de"] == x["a"]:
            mal("es consigo misma")
        for i in (x["de"], x["a"]):
            if g.nodos[i]["en"] not in ("ambas", x["en"]):
                mal("es de «{}», pero «{}» solo de «{}»".format(x["en"], i, g.nodos[i]["en"]))
        if ("detalle" in x) != (x["clase"] in ("http", "datos")):
            mal("«detalle» va en las «http» y «datos», y solo en ellas")
    return r


def _pantallas(g):
    r = repetidos([p["id"] for p in g.grafo["pantallas"]], "pantallas")
    for p in g.grafo["pantallas"]:
        que = "pantalla «{}»".format(p["id"])
        r += ["{}: «{}», de «raiz», no es una pieza".format(que, i) for i in p["raiz"] if not g.es_pieza(i)]
        r += repetidos([z["id"] for z in p["zonas"]], que + ", zonas")
        r += ["{}, zona «{}»: «{}» no es una pieza".format(que, z["id"], z["nodo"]) for z in p["zonas"] if not g.es_pieza(z["nodo"])]
        r += ["{}, zona «{}»: no se ve en la captura y no lo dice ningún «rotulo»".format(que, z["id"]) for z in p["zonas"] if z.get("fuera") and "rotulo" not in z]
        areas = [z["ancho"] * z["alto"] for z in p["zonas"]]
        if areas != sorted(areas, reverse=True):
            r.append("{}: las zonas van de mayor a menor, o las grandes taparían a las pequeñas".format(que))
    return r


def _fuera(g):
    rutas = [x["ruta"] for x in g.grafo["fuera"]]
    r = repetidos(rutas, "fuera") + ["fuera: «{}» sí está en el mapa".format(x) for x in rutas if x in g.ficheros]
    return r + ([] if rutas == sorted(rutas) else ["fuera: no está por orden de ruta"])


def main(argumentos):
    from escaner.validar import errores_de_vistas          # aquí, porque validar.py usa este módulo

    if len(argumentos) != 1:
        print("Uso: python3 -B -m escaner.grafo <grafo.json>", file=sys.stderr)
        return 1
    with open(argumentos[0], encoding="utf-8") as f:
        grafo = json.load(f)
    mal = comprobar_grafo(grafo) or errores_de_vistas(Indice(grafo), grafo["vistas"], grafo["avisos"])
    for e in mal:
        print("ERROR: " + e, file=sys.stderr)
    print("{}: {}".format(argumentos[0], "{} errores".format(len(mal)) if mal else "cumple el contrato"))
    return 1 if mal else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
