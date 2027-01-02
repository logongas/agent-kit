#!/usr/bin/env python3
"""Lee ficheros markdown enlazados y genera un JSON con su progreso.

Uso: python3 extraer.py fichero.md
"""

import json
import re
import sys
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote

# "- [ ]", "- [x]", "- [✅]", "- [❌]", también en listas numeradas
CHECK = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+\[([ xX✅❌])\]\s*(.*)")
# La parte "](otro.md)" o "](otro.md#seccion)" de un enlace
ENLACE = re.compile(r"\]\(([^)#\s]+\.md)(?:#[^)\s]*)?\)", re.IGNORECASE)
VALLA = re.compile(r"^\s*(`{3,}|~{3,})")
# Una fuente de la cabecera YAML de un plan: "  - resource: tareas.md"
FUENTE = re.compile(r"^\s*-\s+resource:\s*[\"']?([^\"'#]+?)[\"']?\s*$")


@dataclass
class Nodo:
    """Un fichero markdown: sus checks y los ficheros que cuelgan de él."""

    ruta: Path
    titulo: str
    checks: list = field(default_factory=list)  # [marca, texto]
    enlaces: list = field(default_factory=list)
    fuentes: list = field(default_factory=list)  # los planes de los que parte (sources)
    con_fuentes: bool = False  # tiene sources: es un plan, no una fase
    hijos: list = field(default_factory=list)


def leer(ruta):
    """Lee un fichero markdown, ignorando lo que hay en bloques de código."""
    nodo = Nodo(ruta, titulo=ruta.name)
    valla = None
    con_titulo = False
    lineas = ruta.read_text(encoding="utf-8", errors="replace").splitlines()
    if lineas and lineas[0].strip() == "---":
        # Cabecera YAML: solo interesan las fuentes, que no son tareas de este plan
        fin = next((i for i, l in enumerate(lineas[1:], 1) if l.strip() == "---"), 0)
        for linea in lineas[1:fin]:
            if fuente := FUENTE.match(linea):
                nodo.con_fuentes = True
                if not fuente[1].startswith("/"):
                    nodo.fuentes.append((ruta.parent / fuente[1].strip()).resolve())
        lineas = lineas[fin + 1:]
    for linea in lineas:
        marca = VALLA.match(linea)
        if valla:
            if marca and marca[1].startswith(valla):
                valla = None
            continue
        if marca:
            valla = marca[1]
            continue

        if not con_titulo and linea.startswith("# "):
            nodo.titulo = linea[2:].replace("`", "").replace("**", "").strip()
            con_titulo = True

        # El texto de un check es solo su línea: las siguientes, sin check, son su explicación
        check = CHECK.match(linea)
        if check:
            nodo.checks.append([check[1], check[2]])

        sin_codigo = re.sub(r"`[^`]*`", "", linea)
        nodo.enlaces += [unquote(e) for e in ENLACE.findall(sin_codigo) if "://" not in e]
    return nodo


def cargar(raiz):
    """Construye el árbol siguiendo los enlaces a partir del fichero raíz.

    Se recorre por niveles y cada fichero aparece una sola vez, colgando del
    enlace más cercano a la raíz. Así no hay ciclos ni barras repetidas.
    Solo se siguen los enlaces a la carpeta de la raíz y sus subcarpetas: los
    de fuera son referencias (a otro plan...) y sus checks no son de este.
    Tampoco se siguen los planes de los que parte un fichero (su `sources`),
    aunque estén en la misma carpeta: ya se aplicaron antes y no son tareas de
    este plan. Ni los ficheros que tienen `sources`: las fases no lo llevan, así
    que son otros planes (el siguiente, por ejemplo) que solo se mencionan.
    """
    carpeta = raiz.parent
    arbol = leer(raiz)
    vistos = {raiz}
    fuentes = set(arbol.fuentes)
    pendientes = deque([arbol])
    while pendientes:
        nodo = pendientes.popleft()
        for enlace in nodo.enlaces:
            ruta = (nodo.ruta.parent / enlace).resolve()
            if (ruta in vistos or ruta in fuentes or carpeta not in ruta.parents
                    or not ruta.is_file()):
                continue
            vistos.add(ruta)
            try:
                hijo = leer(ruta)
            except OSError:
                continue
            if hijo.con_fuentes:
                continue
            nodo.hijos.append(hijo)
            pendientes.append(hijo)
    return arbol


def nombre_tarea(texto):
    """El título en negrita del check o, si no tiene, todo su texto."""
    negrita = re.match(r"\*\*(.+?)\*\*", texto)
    if negrita:
        texto = negrita[1]
    texto = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", texto)  # enlaces
    return texto.replace("**", "").replace("`", "").strip().rstrip(".")


def buscar(nodo, marca):
    """Primer check con esa marca: los del fichero y después los de sus hijos."""
    for m, texto in nodo.checks:
        if m == marca:
            return {"tarea": nombre_tarea(texto), "titulo": nodo.titulo,
                    "fallida": marca == "❌"}
    for hijo in nodo.hijos:
        if encontrado := buscar(hijo, marca):
            return encontrado
    return None


def a_diccionario(nodo):
    """Convierte un nodo sumando a sus checks los de sus hijos.

    Los hijos sin ningún check (diseños, notas...) se descartan.
    """
    hijos = [h for h in map(a_diccionario, nodo.hijos) if h["total"]]
    return {
        "titulo": nodo.titulo,
        "fichero": str(nodo.ruta),
        "hechos": sum(m in "xX✅" for m, _ in nodo.checks) + sum(h["hechos"] for h in hijos),
        "fallidos": sum(m == "❌" for m, _ in nodo.checks) + sum(h["fallidos"] for h in hijos),
        "total": len(nodo.checks) + sum(h["total"] for h in hijos),
        "hijos": hijos,
    }


def extraer(fichero):
    """Devuelve el progreso de un fichero markdown, listo para pasar a JSON."""
    raiz = Path(fichero).expanduser().resolve()
    arbol = cargar(raiz)
    return {
        "generado": datetime.now().isoformat(timespec="seconds"),
        # Si algo ha fallado se enseña eso; si no, lo primero que queda pendiente
        "actual": buscar(arbol, "❌") or buscar(arbol, " "),
        "raiz": a_diccionario(arbol),
    }


def main():
    if len(sys.argv) != 2:
        sys.exit("Uso: python3 extraer.py fichero.md")
    try:
        datos = extraer(sys.argv[1])
    except OSError as error:
        sys.exit(f"No se puede leer {sys.argv[1]}: {error.strerror}")
    print(json.dumps(datos, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
