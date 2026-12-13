"""Pone agent-sandbox/lib/ en sys.path para que los tests importen el paquete.

Cada test lo importa primero (`import _path`); vale lanzado desde cualquier carpeta,
también con `python3 -m unittest discover -s agent-sandbox/tests` desde la raíz del kit.
"""

import os
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(RAIZ, "lib")
if LIB not in sys.path:
    sys.path.insert(0, LIB)
