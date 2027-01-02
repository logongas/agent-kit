"""Los datos de los tests, que también usan los de TypeScript: el grafo mínimo y el ejemplo."""
from __future__ import annotations

import json
from pathlib import Path

MINIMO = Path(__file__).resolve().parents[2] / "grafo" / "tests" / "minimo.json"
EJEMPLO = Path(__file__).resolve().parents[3] / "example"


def minimo():
    """Una copia nueva cada vez, para poder romperla."""
    return json.loads(MINIMO.read_text(encoding="utf-8"))


def ejemplo(nombre):
    """Un JSON de human-code/example. Es grande: se lee una vez por clase de test y no se cambia."""
    return json.loads((EJEMPLO / nombre).read_text(encoding="utf-8"))
