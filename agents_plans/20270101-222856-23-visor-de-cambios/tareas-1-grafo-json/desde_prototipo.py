#!/usr/bin/env python3
"""Hace human-code/example/ con los datos de la rama 23 que lleva el prototipo. Es de un solo uso: cuando haya escáner, el ejemplo lo hace él.

    python3 -B desde_prototipo.py <human-code>
"""
import json
import posixpath
import re
import shutil
import sys
from pathlib import Path, PurePosixPath

AQUI = Path(__file__).resolve().parent
REF = AQUI.parent / "diseno" / "referencias"
HC = Path(sys.argv[1]).resolve()
SALIDA = HC / "example"
sys.path.insert(0, str(HC / "lib"))

from escaner.grafo import Indice, comprobar_grafo  # noqa: E402
from escaner.pantallas import vistas_de_pantallas  # noqa: E402
from escaner.receta import nombres  # noqa: E402
from escaner.validar import errores_de_vistas  # noqa: E402

FA, BJ = "banco/front/src/app/", "banco/back/src/main/java/com/fpmislata/banco/"
ENTIDADES = ["comunidad-autonoma", "provincia", "municipio", "trabajador"]
LENGUAJES = {".ts": "angular-ts", ".html": "angular-html", ".scss": "scss", ".java": "java", ".sql": "sql", ".properties": "properties"}
TIPOS = [("pagina", "Página"), ("dialogo", "Diálogo"), ("componente", "Componente"), ("api", "API"), ("controller", "Controlador"),
         ("usecase", "Caso de uso"), ("service", "Servicio"), ("repository", "Repositorio"), ("dao", "DAO"), ("mapper", "Mapper"),
         ("dto", "DTO"), ("model", "Modelo"), ("entity", "Entidad"), ("sql", "Migración"), ("otro", "Otro")]
ESTADOS = [("nuevo", "Nuevo", "#f99b1c"), ("cambiado", "Cambiado", "#5bb8f5"), ("receta", "Receta repetida", "#7d92aa"),
           ("igual", "Sin cambios", "#3a5068"), ("borrado", "Borrado", "#ff8fa8")]

pagina = (REF / "prototipo.html").read_text(encoding="utf-8")
D, _ = json.JSONDecoder().raw_decode(pagina, pagina.index("const D=") + len("const D="))

# --- ficheros: de cada línea, uno de cada tres valores es texto. Se quedó sin el salto del final.
def texto(lineas):
    return "\n".join("".join(x[2::3]) for x in lineas) + "\n"

ficheros = {}
for ruta, f in sorted(D["src"]["f"].items()):
    ahora = texto(f["a"])
    antes = None if "h" not in f else ahora if f["h"] == 1 else texto(f["h"])
    ficheros[ruta] = {"lenguaje": LENGUAJES[PurePosixPath(ruta).suffix], "antes": antes, "ahora": ahora}

# --- nodos
def nuevo_id(n):
    """Las cuatro «rutas» se llaman ahora como su fichero, municipio.routes."""
    return n["id"] if not n["id"].endswith("/rutas") else n["padre"] + "/" + PurePosixPath(n["fich"][0]).stem

VIEJOS = {n["id"]: n for n in D["nodos"]}
ID = {n["id"]: nuevo_id(n) for n in D["nodos"]}

def tipo(ruta):
    carpetas = PurePosixPath(ruta).parts[:-1]
    if ruta.startswith(FA):
        if "api" in carpetas and len(carpetas) > carpetas.index("api") + 1:
            return "api"
        if ruta.endswith(".routes.ts"):
            return "otro"
        return next((t for c, t in (("paginas", "pagina"), ("dialogos", "dialogo"), ("componentes", "componente")) if c in carpetas), "otro")
    if ruta.endswith(".sql"):
        return "sql"
    return next((c for c in reversed(carpetas) if c in ("controller", "usecase", "service", "repository", "dao", "mapper", "dto", "model", "entity")), "otro")

def ordenados(nombre, rutas):
    return sorted(rutas, key=lambda r: ((".ts", ".html", ".scss").index(Path(r).suffix) if Path(r).stem == nombre and Path(r).suffix in (".ts", ".html", ".scss") else 9, r))

def nombre(n):
    """Una pieza que ha sustituido a su carpeta lleva delante el nombre de esa carpeta, salvo que ya lo contenga."""
    i = ID[n["id"]]
    carpeta, ultimo = i.rsplit("/", 1)
    if n["id"].endswith("/rutas"):
        return ultimo
    quitada = carpeta.rsplit("/", 1)[-1]
    if carpeta == n["padre"] or "/" in n["nombre"] or quitada.lower() in n["nombre"].lower():
        return n["nombre"]
    return quitada + "/" + n["nombre"]

def textos(n):
    return [ID[n["id"]]] + n["fich"] + [ficheros[r]["ahora"] for r in n["fich"]]

nodos = []
for n in D["nodos"]:
    i = ID[n["id"]]
    if "tipo" not in n:
        nodos.append({"id": i, "padre": n["padre"], "nombre": n["nombre"], "clase": "carpeta", "en": None})
        continue
    p = {"id": i, "padre": n["padre"], "nombre": nombre(n), "clase": "fichero", "en": "ambas" if n["antes"] else "ahora",
         "tipo": tipo(n["fich"][0]), "estado": "cambiado" if n["estado"] == "cambia" else n["estado"],
         "lineas": {"mas": n["mas"], "menos": n["menos"]}, "ficheros": ordenados(i.rsplit("/", 1)[1], n["fich"]), "tests": sorted(n["tests"])}
    if "parecido" in n and n["estado"] in ("nuevo", "receta"):
        parecido, otra = n["parecido"]
        p["receta"] = {"de": ID[otra], "parecido": parecido}
        quitar = nombres({"id": i, "textos": textos(n)}, {"id": ID[otra], "textos": textos(VIEJOS[otra])}, ENTIDADES)
        if quitar:
            p["receta"]["nombres"] = quitar
    nodos.append(p)
nodos.sort(key=lambda n: n["id"])
POR_ID = {n["id"]: n for n in nodos}
for c in nodos:
    if c["clase"] == "carpeta":
        en = {n["en"] for n in nodos if n["clase"] == "fichero" and n["id"].startswith(c["id"] + "/")}
        c["en"] = "ahora" if en == {"ahora"} else "ambas"

# --- relaciones. «implementa» estaba guardada al revés, de la interfaz a la clase.
def solo_tipos(de, a):
    """En el front: todo lo que se importa viene de un .model.ts, es una interface o un type, o va con import type."""
    alguno = False
    for ruta in POR_ID[de]["ficheros"]:
        for m in re.finditer(r"import\s+(type\s+)?\{([^}]*)\}\s*from\s*'(\.[^']+)'|import\(\s*'(\.[^']+)'", ficheros[ruta]["ahora"]):
            destino = posixpath.normpath(posixpath.join(posixpath.dirname(ruta), m.group(3) or m.group(4))) + ".ts"
            if destino not in POR_ID[a]["ficheros"]:
                continue
            alguno = True
            if m.group(4):
                return False
            if m.group(1) or destino.endswith(".model.ts"):
                continue
            for x in filter(None, (x.strip() for x in m.group(2).split(","))):
                propio = x.split(" as ")[0].strip()
                if not propio.startswith("type ") and not re.search(r"export (?:declare )?(?:interface|type) " + re.escape(propio) + r"\b", ficheros[destino]["ahora"]):
                    return False
    assert alguno, ("sin import", de, a)
    return True

antes = {(a, b, c) for a, b, c, _ in D["rel0"]}
relaciones = []
for a, b, c, detalle in D["rel"]:
    r = {"de": ID[a], "a": ID[b], "clase": {"tabla": "datos"}.get(c, c), "flujo": "directo", "en": "ambas" if (a, b, c) in antes else "ahora"}
    if c == "implementa":
        r.update(de=ID[b], a=ID[a], flujo="inverso")
    elif c == "usa" and (solo_tipos(r["de"], r["a"]) if a.startswith("front") else POR_ID[ID[b]]["tipo"] in ("dto", "model", "entity")):
        r["flujo"] = "no"
    if c in ("http", "tabla"):
        r["detalle"] = detalle
    relaciones.append(r)
relaciones.sort(key=lambda r: (r["de"], r["a"], r["clase"], r["en"]))

# --- pantallas
PANTALLAS = [("01-menu", "menu"), ("02-comunidades", "comunidades"), ("03-comunidad-detalle", "comunidad"), ("04-provincia-dentro", "provincia"),
             ("05-municipio-dentro", "municipio"), ("06-provincias", "provincias"), ("07-municipios", "municipios"), ("08-municipio-suelto", "municipio-suelto")]
deVista = [v for v in D["vistas"] if v["g"] == "Pantallas"]

def id_zona(z):
    return ("abre-" if len(z) > 6 else "") + z[4].rsplit("/", 1)[1]

pantallas = []
for (_, i), v in zip(PANTALLAS, deVista):
    zonas = []
    for z in sorted(v["cap"]["z"], key=lambda z: -z[2] * z[3]):
        zona = {"id": id_zona(z), "x": z[0], "y": z[1], "ancho": z[2], "alto": z[3], "nodo": ID[z[4]], "accion": "abre" if len(z) > 6 else "contiene"}
        if len(z) == 6:
            zona.update(rotulo=z[5], fuera=True)
        zonas.append(zona)
    p = {"id": i, "nombre": v["n"], "imagen": "capturas/" + i + ".png", "ancho": 1280, "alto": 800, "raiz": [ID[x] for x in v["raiz"]], "zonas": zonas}
    if v.get("nota"):
        p["nota"] = v["nota"]
    pantallas.append(p)

# --- vistas y avisos, los escritos a mano
IDS = {"Listado por páginas": "listado-por-paginas", "Padre e hijos": "padre-e-hijos", "Listado y detalle": "listado-y-detalle",
       "Filtrar municipios": "filtrar-municipios", "Guardar un municipio": "guardar-un-municipio"}
VUELTA = {("padre-e-hijos", 4), ("listado-y-detalle", 5)}
CAMINO = ["front/features/territorio/provincia/provincia-listado", "front/api/provincia", "back/territorio/controller/ProvinciaHttpApi",
          "back/territorio/controller/ProvinciaController", "back/territorio/usecase/ProvinciaUseCase", "back/territorio/domain/service/impl/ProvinciaServiceImpl",
          "back/territorio/persistence/repository/ProvinciaRepositoryImpl", "back/territorio/persistence/dao/impl/ProvinciaDaoImpl"]
vistas = []
for v in D["vistas"]:
    if v["g"] == "Pantallas":
        continue
    i = IDS[v["n"]]
    o = {"id": i, "nombre": v["n"], "grupo": {"Arquitectura": "arquitectura", "Recorridos": "recorrido"}[v["g"]]}
    if "ej" in v:
        o["ejemplo"] = v["ej"]
    o.update(abiertas=v["ab"], visibles=[ID[x] for x in v["ver"]], flechas=[{"de": ID[a], "a": ID[b]} for a, b in v["fl"]], pasos=[])
    for n, p in enumerate(v["pasos"], 1):
        paso = {"de": ID[p["x"]] if p["x"] else None, "a": ID[p["y"]], "frase": p["t"]}
        if (i, n) in VUELTA:
            paso["vuelta"] = True
        paso["codigo"] = {"fichero": p["r"], "desde": p["a"], "hasta": p["b"], "marca": p["m"]}
        o["pasos"].append(paso)
    if "rot" in v:
        o["rotulos"] = {ID[k]: t for k, t in v["rot"].items()}
    zonas = [id_zona(z) for z in v["cap"]["z"]]
    pantalla = pantallas[v["cap"]["i"]]
    o["pantalla"] = {"id": pantalla["id"], "zonas": [z["id"] for z in pantalla["zonas"] if z["id"] in zonas]}
    if "igual" in v:
        o["notas"] = [{"titulo": a, "texto": b} for a, b in v["igual"]]
    if i == "listado-por-paginas":
        o["comparar"] = {"nombre": "provincia, que los pide todos", "visibles": sorted(CAMINO), "flechas": [{"de": a, "a": b} for a, b in zip(CAMINO, CAMINO[1:])]}
    vistas.append(o)
avisos = []
for titulo, t, donde in D["mirar"]:
    avisos.append({"titulo": titulo, "texto": t, "nodos": [ID[donde.get("foco") or donde["sel"]]]})

# --- lo que se escribe
escritas = {"vistas": vistas, "avisos": avisos}
grafo = {
    "formato": 1,
    "comparacion": {"titulo": "Rama 23", "base": "db5431386a86da86e6bcf7f9c6594372ff24292b", "actual": "trabajo"},
    "estados": [{"id": i, "nombre": n, "color": c} for i, n, c in ESTADOS],
    "tipos": [{"id": i, "nombre": n} for i, n in TIPOS],
    "nodos": nodos, "relaciones": relaciones, "ficheros": ficheros, "pantallas": pantallas,
    "vistas": vistas + vistas_de_pantallas(nodos, relaciones, pantallas), "avisos": avisos,
    "fuera": json.loads((AQUI / "fuera.json").read_text(encoding="utf-8")),
}
mal = comprobar_grafo(grafo) or errores_de_vistas(Indice(grafo), grafo["vistas"], avisos)
if mal:
    sys.exit("El ejemplo no cumple el contrato:\n" + "\n".join(mal))
(SALIDA / "capturas").mkdir(parents=True, exist_ok=True)
for viejo, i in PANTALLAS:
    shutil.copyfile(str(REF / "capturas-ejemplo" / (viejo + ".png")), str(SALIDA / "capturas" / (i + ".png")))
for fichero, datos in (("grafo.json", grafo), ("vistas.json", escritas), ("pantallas.json", {"pantallas": pantallas})):
    with open(str(SALIDA / fichero), "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(datos, ensure_ascii=False, indent=1) + "\n")
print("{} piezas, {} carpetas, {} relaciones, {} ficheros, {} vistas".format(sum("tipo" in n for n in nodos), sum("tipo" not in n for n in nodos),
                                                                              len(relaciones), len(ficheros), len(grafo["vistas"])))
