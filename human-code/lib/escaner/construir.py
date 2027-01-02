"""Mete grafo.json y las capturas en la plantilla ya compilada de la app: sale human-code.html, que se abre sin nada más.

    python3 -B human-code/lib/escaner/construir.py <carpeta> [salida]
"""
from __future__ import annotations

import base64
import json
import os
import re
import sys
from pathlib import Path

PLANTILLA = Path(__file__).resolve().parents[1] / "plantilla.html"
HUECO = "/*DATOS*/"
FORMATO = re.compile(r'<meta name="human-code" content="formato=(\d+)">')
PLANTILLA_MALA = "plantilla.html no vale: hay que volver a compilarla con «just build»"


class ErrorHumanCode(Exception):
    """Un fallo previsto. Su mensaje dice qué hacer."""


def incrustar(plantilla, grafo):
    """La página con los datos dentro."""
    if plantilla.count(HUECO) != 1:
        raise ErrorHumanCode(PLANTILLA_MALA)
    # En JSON, un «<» solo puede estar dentro de un texto: sin ninguno, nada cierra el <script>
    datos = json.dumps(grafo, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return plantilla.replace(HUECO, datos)        # nunca re.sub: los datos llevan barras


def construir(carpeta, salida=None):
    """Escribe la página en salida o, sin ella, en human-code.html de la carpeta. Devuelve los avisos."""
    carpeta = Path(carpeta)
    salida = Path(os.path.abspath(str(salida if salida is not None else carpeta / "human-code.html")))
    grafo = _leer_grafo(carpeta / "grafo.json")
    plantilla = _leer(PLANTILLA, "Hay que compilarla con «just build»")
    _mismo_formato(plantilla, grafo)
    avisos = _poner_imagenes(grafo, carpeta)
    _escribir(salida, incrustar(plantilla, grafo))
    return avisos


def _leer(ruta, que_hacer):
    try:
        with open(str(ruta), encoding="utf-8", newline="") as f:
            return f.read()
    except (OSError, UnicodeDecodeError) as e:
        raise ErrorHumanCode("no se puede leer {} ({}). {}".format(ruta, e, que_hacer))


def _leer_grafo(ruta):
    texto = _leer(ruta, "La carpeta tiene que ser la que escribe el escáner")
    try:
        grafo = json.loads(texto)
    except ValueError as e:
        raise ErrorHumanCode("{} no es un JSON ({}). Hay que volver a generarlo con el escáner".format(ruta, e))
    if not isinstance(grafo, dict):
        raise ErrorHumanCode("{} no es un grafo. Hay que volver a generarlo con el escáner".format(ruta))
    return grafo


def _mismo_formato(plantilla, grafo):
    m = FORMATO.search(plantilla)
    if not m:
        raise ErrorHumanCode(PLANTILLA_MALA)
    if grafo.get("formato") != int(m.group(1)):
        raise ErrorHumanCode("grafo.json tiene el formato {} y la página lee el {}: hay que volver a generarlo con el escáner de esta versión de human-code"
                             .format(grafo.get("formato"), m.group(1)))


def _poner_imagenes(grafo, carpeta):
    """Cambia, en el grafo ya leído, la ruta de cada captura por la propia imagen."""
    avisos = []
    for p in grafo.get("pantallas", []):
        if p["imagen"] is None:
            continue
        try:
            p["imagen"] = "data:image/png;base64," + base64.b64encode((carpeta / p["imagen"]).read_bytes()).decode("ascii")
        except OSError:
            avisos.append("Pantalla «{}»: no se puede leer su captura, {}. Sale sin imagen".format(p["id"], p["imagen"]))
            p["imagen"] = None
    return avisos


def _escribir(salida, texto):
    """En un temporal que después se renombra: nunca queda a medias."""
    temporal = salida.with_name(".{}.{}.tmp".format(salida.name, os.getpid()))
    try:
        try:
            with open(str(temporal), "w", encoding="utf-8", newline="\n") as f:
                f.write(texto)
            os.replace(str(temporal), str(salida))
        finally:
            if temporal.exists():
                temporal.unlink()
    except OSError as e:
        raise ErrorHumanCode("no se puede escribir {} ({}). Comprueba que la carpeta existe y que se puede escribir en ella".format(salida, e))


def main(argumentos):
    if len(argumentos) not in (1, 2):
        print("Uso: python3 -B construir.py <carpeta> [salida]", file=sys.stderr)
        return 1
    try:
        avisos = construir(*argumentos)
    except ErrorHumanCode as e:
        print("ERROR: {}".format(e), file=sys.stderr)
        return 1
    for a in avisos:
        print("Aviso: " + a, file=sys.stderr)
    print(os.path.abspath(argumentos[1] if len(argumentos) == 2 else os.path.join(argumentos[0], "human-code.html")))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
