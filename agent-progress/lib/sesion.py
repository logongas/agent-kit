"""Cuándo empezó y acabó la última sesión de un plan, según su .aplicado.json.

Los escribe planes.py (skill do-plan) junto al plan <X>.md: .X.aplicado.json
mientras se aplica y X.aplicado.json cuando ha quedado aplicado.
"""

import json
import re
from datetime import datetime

FASE = re.compile(r"(.+)-\d{3}$")


def ficheros(plan):
    """El temporal y el definitivo del plan; los de una fase son los de su plan."""
    base = plan.stem
    fase = FASE.match(base)
    if fase and plan.with_name(fase.group(1) + ".md").is_file():
        base = fase.group(1)
    return [plan.with_name(f".{base}.aplicado.json"), plan.with_name(f"{base}.aplicado.json")]


def sesiones(fichero):
    """Las sesiones del fichero, como pares (inicio, fin) de fechas con zona.

    Se salta lo que no se entiende: el fichero puede faltar o estar a medio escribir.
    """
    try:
        lista = json.loads(fichero.read_text(encoding="utf-8"))["sesiones"]
    except (OSError, ValueError, KeyError, TypeError):
        return []
    pares = []
    for sesion in lista if isinstance(lista, list) else []:
        try:
            inicio, fin = sesion["inicio"], sesion.get("fin")
            pares.append((datetime.fromisoformat(inicio).astimezone(),
                          datetime.fromisoformat(fin).astimezone() if fin else None))
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
    return pares


def ultima(plan):
    """(inicio, fin) en ISO de la sesión con el inicio mayor, mirando los dos ficheros.

    El fin es None si sigue abierta, y los dos lo son si no hay ninguna sesión.
    """
    todas = [par for fichero in ficheros(plan) for par in sesiones(fichero)]
    if not todas:
        return None, None
    inicio, fin = max(todas, key=lambda par: par[0])
    return inicio.isoformat(), fin.isoformat() if fin else None
