"""Pone agent-sandbox/lib/ y agent-sandbox/tests/ en sys.path para los tests de `tests/it/`.

Vale lanzado desde cualquier carpeta, con `python3 -m unittest discover -s agent-sandbox/tests/it`.
"""

import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
TESTS = os.path.dirname(AQUI)
RAIZ = os.path.dirname(TESTS)  # agent-sandbox/
KIT = os.path.dirname(RAIZ)

for ruta in (TESTS, os.path.join(RAIZ, "lib")):
    if ruta not in sys.path:
        sys.path.insert(0, ruta)
