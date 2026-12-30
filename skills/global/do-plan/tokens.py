"""Los tokens que ha gastado una sesión de Claude Code en una franja de tiempo.

Lo usa planes.py al cerrar una sesión en local. Los lee de los .jsonl que deja
Claude Code en ~/.claude/projects: el de la sesión y los de sus subagentes. Son
aproximados: la entrada sale muy por debajo de la real y se cuenta todo lo que se
haya hecho en la sesión en esa franja, no solo aplicar el plan. No dan el coste.
"""
import glob
import json
import os
from datetime import datetime

# Nombre de cada dato en el .aplicado.json y en el «usage» de los mensajes.
CLAVES = {"entrada": "input_tokens", "salida": "output_tokens",
          "cache_leida": "cache_read_input_tokens",
          "cache_escrita": "cache_creation_input_tokens"}


def ficheros(id_sesion):
    """El .jsonl de la sesión y los de sus subagentes. Da error si no está el primero."""
    proyectos = os.path.join(os.path.expanduser("~"), ".claude", "projects")
    base = os.path.join(glob.escape(proyectos), "*", glob.escape(id_sesion))
    sesion = glob.glob(base + ".jsonl")
    if not sesion:
        raise FileNotFoundError(f"No está el .jsonl de la sesión {id_sesion}")
    return sesion + sorted(glob.glob(os.path.join(base, "subagents", "**", "agent-*.jsonl"),
                                     recursive=True))


def mensajes(rutas):
    """Los mensajes del modelo, por su id: (hora, modelo, usage). Un mensaje sale en
    varias líneas, y a veces en varios ficheros: la hora es la de la primera y el
    usage, el de la última."""
    vistos = {}
    for ruta in rutas:
        with open(ruta, encoding="utf-8", errors="replace") as f:
            for linea in f:
                try:
                    datos = json.loads(linea)
                except ValueError:  # Una línea a medio escribir.
                    continue
                if datos.get("type") != "assistant" or datos["message"]["model"] == "<synthetic>":
                    continue
                mensaje = datos["message"]
                # fromisoformat no entiende la Z antes de Python 3.11.
                hora = datetime.fromisoformat(datos["timestamp"].replace("Z", "+00:00"))
                if mensaje["id"] in vistos:
                    hora = vistos[mensaje["id"]][0]
                vistos[mensaje["id"]] = (hora, mensaje["model"], mensaje["usage"])
    return vistos.values()


def modelos(id_sesion, inicio, fin):
    """El gasto de cada modelo entre inicio y fin (datetime con zona), con la forma de
    «modelos» del .aplicado.json. Vacío si no hay ningún mensaje en esa franja."""
    gasto = {}
    for hora, modelo, usage in mensajes(ficheros(id_sesion)):
        if inicio <= hora <= fin:
            suma = gasto.setdefault(modelo, dict.fromkeys(CLAVES, 0))
            for clave, original in CLAVES.items():
                suma[clave] += usage[original]
    return {modelo: dict(suma, coste=None) for modelo, suma in gasto.items()}
