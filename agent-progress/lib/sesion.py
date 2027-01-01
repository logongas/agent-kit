"""Las ejecuciones (sesiones) de un plan, según su .aplicado.json, y lo que se dice de cada una.

Los escribe planes.py (skill do-plan) junto al plan <X>.md: .X.aplicado.json
mientras se aplica y X.aplicado.json cuando ha quedado aplicado. Aquí no se usa
Rich: los colores los pone pintar.py a partir del estado de cada texto.
"""

import json
import re
from datetime import datetime

FASE = re.compile(r"(.+)-\d{3}$")

# Estados de un texto, de los que sale su color; None si no tiene ninguno
BIEN, MAL, AVISO = "bien", "mal", "aviso"
ESTADO_TESTS = {"pasan": BIEN, "no hacen falta": BIEN, "fallan": MAL, "sin comprobar": AVISO}


def ficheros(plan):
    """El temporal y el definitivo del plan; los de una fase son los de su plan."""
    base = plan.stem
    fase = FASE.match(base)
    if fase and plan.with_name(fase.group(1) + ".md").is_file():
        base = fase.group(1)
    return [plan.with_name(f".{base}.aplicado.json"), plan.with_name(f"{base}.aplicado.json")]


def fecha_de(iso):
    return datetime.fromisoformat(iso).astimezone()


def leer(fichero):
    """Las sesiones de un fichero, con las fechas como datetime con zona.

    Se salta lo que no se entiende: el fichero puede faltar o estar a medio escribir.
    """
    try:
        lista = json.loads(fichero.read_text(encoding="utf-8"))["sesiones"]
    except (OSError, ValueError, KeyError, TypeError):
        return []
    leidas = []
    for sesion in lista if isinstance(lista, list) else []:
        try:
            # Las sesiones antiguas no tienen tipo ni sitio
            tipo, sitio = sesion.get("tipo") or "aplicar", sesion.get("sitio") or "local"
            inicio, fin, tests = sesion["inicio"], sesion.get("fin"), sesion.get("tests")
            if not isinstance(tipo, str) or not isinstance(sitio, str):
                continue
            leidas.append({"tipo": tipo, "sitio": sitio, "inicio": fecha_de(inicio),
                           "fin": fecha_de(fin) if fin else None,
                           "tests": tests if tests and isinstance(tests, str) else None})
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
    return leidas


def sesiones(plan):
    """Todas las sesiones del plan, de la más antigua a la más nueva.

    Cada una es {"tipo", "sitio", "inicio", "fin", "tests"}, con las fechas en ISO;
    fin es None si no se ha cerrado y tests, si no se sabe cómo quedaron.
    """
    temporal, definitivo = ficheros(plan)
    unicas = {}
    # planes.py escribe el definitivo antes de borrar el temporal: una sesión
    # puede estar en los dos, y vale la que tenga fin
    for sesion in leer(definitivo) + leer(temporal):
        clave = sesion["inicio"], sesion["tipo"]
        if clave not in unicas or (sesion["fin"] and not unicas[clave]["fin"]):
            unicas[clave] = sesion
    return [{**sesion, "inicio": sesion["inicio"].isoformat(),
             "fin": sesion["fin"].isoformat() if sesion["fin"] else None}
            for sesion in sorted(unicas.values(), key=lambda sesion: sesion["inicio"])]


def fecha(iso):
    return fecha_de(iso).strftime("%d/%m/%Y %H:%M:%S")


def duracion(segundos):
    """1 h 02 min 05 s, 3 min 07 s o 42 s."""
    segundos = max(0, int(segundos))
    horas, resto = divmod(segundos, 3600)
    minutos, segundos = divmod(resto, 60)
    if horas:
        return f"{horas} h {minutos:02d} min {segundos:02d} s"
    if minutos:
        return f"{minutos} min {segundos:02d} s"
    return f"{segundos} s"


def filas(lista, pendientes, ahora):
    """Lo que dice cada fila de la tabla de ejecuciones, en el orden de la lista.

    lista es lo que devuelve sesiones(); pendientes, si quedan tareas sin hacer;
    ahora, la hora actual (datetime con zona). Cada fila es {"tipo", "sitio",
    "inicio", "duracion", "resultado"}: los tres primeros son textos, duracion es
    un par (texto, estado) y resultado, una lista de esos pares, quizá vacía.
    """
    resultado = []
    for numero, sesion in enumerate(lista, 1):
        es_ultima = numero == len(lista)
        inicio = fecha_de(sesion["inicio"])
        if sesion["fin"]:
            tiempo = duracion((fecha_de(sesion["fin"]) - inicio).total_seconds()), None
        elif es_ultima:
            tiempo = f"lleva {duracion((ahora - inicio).total_seconds())}", AVISO
        else:
            tiempo = "cortada", None
        notas = []
        if sesion["tests"]:
            notas.append((f"tests: {sesion['tests']}", ESTADO_TESTS.get(sesion["tests"])))
        if es_ultima and sesion["fin"] and pendientes:
            notas.append(("parado", MAL))
        resultado.append({"tipo": sesion["tipo"].capitalize(), "sitio": sesion["sitio"],
                          "inicio": fecha(sesion["inicio"]), "duracion": tiempo,
                          "resultado": notas})
    return resultado
