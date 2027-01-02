"""Comprueba un valor contra un JSON Schema, sin dependencias. Solo conoce las palabras de CONOCIDAS: con otra, falla."""
from __future__ import annotations

import json
import re
from pathlib import Path

ESQUEMA = json.loads((Path(__file__).resolve().parent.parent / "grafo" / "grafo.schema.json").read_text(encoding="utf-8"))

TIPOS = {
    "object": dict, "array": list, "string": str, "boolean": bool, "null": type(None),
    "integer": int, "number": (int, float),
}
NOMBRES = {"object": "un objeto", "array": "una lista", "string": "un texto", "boolean": "true o false", "null": "null",
           "integer": "un número entero", "number": "un número"}
CONOCIDAS = {
    "$schema", "$defs", "$ref", "title", "description", "type", "const", "enum", "pattern", "minLength", "minimum", "maximum",
    "minItems", "maxItems", "uniqueItems", "items", "properties", "required", "additionalProperties", "if", "then", "else",
}


def definicion(nombre):
    """El trozo del esquema de una parte: definicion("vista")."""
    return ESQUEMA["$defs"][nombre]


def _es(valor, tipo):
    if isinstance(valor, bool) and tipo in ("integer", "number"):
        return False
    return isinstance(valor, TIPOS[tipo])


def _sin(esquema, *palabras):
    return {k: v for k, v in esquema.items() if k not in palabras}


def _cumple(patron, texto):
    """Como en JavaScript: un «$» al final es el final del texto. En Python también vale antes de un salto de línea."""
    return re.search(re.sub(r"\$$", r"\\Z", patron), texto)


def errores(valor, esquema=ESQUEMA, donde=""):
    """Todo lo que no cumple, cada cosa con su sitio: «vistas[2].pasos[0]: falta «frase»»."""
    raras = set(esquema) - CONOCIDAS
    if raras:
        raise ValueError("esquema.py no conoce {}: hay que añadirlo".format(sorted(raras)))
    if "$ref" in esquema:
        return errores(valor, definicion(esquema["$ref"].rsplit("/", 1)[1]), donde) + errores(valor, _sin(esquema, "$ref"), donde)
    if "if" in esquema:
        rama = esquema.get("else" if errores(valor, esquema["if"], donde) else "then", {})
        return errores(valor, rama, donde) + errores(valor, _sin(esquema, "if", "then", "else"), donde)
    sitio = donde or "la raíz"
    mal = lambda texto: ["{}: {}".format(sitio, texto)]
    if "const" in esquema and (valor != esquema["const"] or isinstance(valor, bool) != isinstance(esquema["const"], bool)):
        return mal("tiene que ser {!r} y es {!r}".format(esquema["const"], valor))
    if "enum" in esquema and valor not in esquema["enum"]:
        return mal("{!r} no vale: tiene que ser uno de {}".format(valor, ", ".join(esquema["enum"])))
    if "type" in esquema:
        tipos = esquema["type"] if isinstance(esquema["type"], list) else [esquema["type"]]
        if not any(_es(valor, t) for t in tipos):
            return mal("tiene que ser {}".format(" o ".join(NOMBRES[t] for t in tipos)))
    r = []
    if isinstance(valor, str):
        if len(valor) < esquema.get("minLength", 0):
            r += mal("está vacío")
        if "pattern" in esquema and not _cumple(esquema["pattern"], valor):
            r += mal("{!r} no cumple {}".format(valor, esquema["pattern"]))
    elif isinstance(valor, (int, float)) and not isinstance(valor, bool):
        if valor < esquema.get("minimum", valor) or valor > esquema.get("maximum", valor):
            r += mal("{} está fuera de lo permitido".format(valor))
    elif isinstance(valor, list):
        if len(valor) < esquema.get("minItems", 0):
            r += mal("necesita al menos {}".format(esquema["minItems"]))
        if len(valor) > esquema.get("maxItems", len(valor)):
            r += mal("no puede tener más de {}".format(esquema["maxItems"]))
        if esquema.get("uniqueItems"):
            r += [e for i, x in enumerate(valor) if x in valor[:i] for e in mal("{!r} está repetido".format(x))]
        for i, x in enumerate(valor):
            r += errores(x, esquema.get("items", {}), "{}[{}]".format(donde, i))
    elif isinstance(valor, dict):
        propias = esquema.get("properties", {})
        r += [e for k in esquema.get("required", []) if k not in valor for e in mal("falta «{}»".format(k))]
        for k, x in valor.items():
            hijo = "{}.{}".format(donde, k) if donde else k
            resto = esquema.get("additionalProperties", {})
            if k in propias:
                r += errores(x, propias[k], hijo)
            elif resto is False:
                r += mal("«{}» no es un campo de aquí".format(k))
            else:
                r += errores(x, resto, hijo)
    return r
