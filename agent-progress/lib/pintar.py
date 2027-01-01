#!/usr/bin/env python3
"""Dibuja con Rich las barras de progreso descritas en un JSON.

Uso: python3 pintar.py datos.json
     python3 extraer.py fichero.md | python3 pintar.py
"""

import json
import sys
from datetime import datetime
from pathlib import Path

from rich.console import Console, Group
from rich.progress_bar import ProgressBar
from rich.table import Table
from rich.text import Text

from sesion import AVISO, BIEN, MAL, filas

# El color de cada estado de sesion.py
COLORES = {BIEN: "green", MAL: "red", AVISO: "yellow", None: ""}


def ruta_corta(fichero):
    """La ruta absoluta, o a partir de ~ si está dentro del home."""
    try:
        return f"~/{Path(fichero).relative_to(Path.home().resolve())}"
    except ValueError:
        return fichero


def pintar(datos, ahora=None):
    """Convierte el diccionario del JSON en algo que Rich puede mostrar.

    ahora (datetime con zona) es la hora con la que se calcula lo que lleva la
    ejecución en marcha; si no se da, la actual.
    """
    tabla = Table.grid(padding=(0, 2))
    tabla.add_column(no_wrap=True, overflow="ellipsis")
    tabla.add_column()
    tabla.add_column(justify="right", no_wrap=True)
    tabla.add_column(justify="right", no_wrap=True)
    tabla.add_column(no_wrap=True)

    def fila(nodo, nivel):
        hechos, fallidos, total = nodo["hechos"], nodo["fallidos"], nodo["total"]
        color = "red" if fallidos else "green" if hechos == total else "yellow"
        tabla.add_row(
            Text("  " * nivel + nodo["titulo"], style="bold" if nivel == 0 else ""),
            ProgressBar(total=total, completed=hechos, width=30,
                        complete_style=color, finished_style=color),
            f"{hechos}/{total}",
            f"{hechos * 100 // total}%",
            Text(f"❌ {fallidos}" if fallidos else "", style="red"),
        )
        for hijo in nodo["hijos"]:
            fila(hijo, nivel + 1)

    raiz = datos["raiz"]
    if raiz["total"]:
        fila(raiz, 0)
    cuerpo = tabla if raiz["total"] else Text("No hay ningún check todavía.")
    hora = datos["generado"].split("T")[1]
    ruta = Text(ruta_corta(raiz["fichero"]), style="cyan")
    avisos = [aviso_agente(datos)] if datos.get("agente") else []
    # El JSON de extraer.py no lleva las ejecuciones: las añade progreso.py
    tabla_ejecuciones = ([Text(""), ejecuciones(datos, ahora or datetime.now().astimezone())]
                         if datos.get("sesiones") else [])
    return Group(ruta, *avisos, cuerpo, tarea_actual(datos), *tabla_ejecuciones,
                 Text(f"\nDatos de las {hora}", style="dim"))


def ejecuciones(datos, ahora):
    """Una fila por cada ejecución del plan, de la más antigua a la más nueva."""
    tabla = Table.grid(padding=(0, 2))
    for _ in range(4):
        tabla.add_column(no_wrap=True)
    tabla.add_column()  # el resultado es lo único que se parte si no cabe
    for fila in filas(datos["sesiones"], bool(datos["actual"]), ahora):
        texto, estado = fila["duracion"]
        resultado = Text("  ").join(Text(nota, style=COLORES[color])
                                    for nota, color in fila["resultado"])
        tabla.add_row(fila["tipo"], fila["sitio"], fila["inicio"],
                      Text(texto, style=COLORES[estado]), resultado)
    return tabla


def aviso_agente(datos):
    """Franja roja o amarilla si el agente necesita atención."""
    panel, estado = datos["agente"]["panel"], datos["agente"]["estado"]
    titulo = datos["agente"].get("titulo") or panel
    if estado == "blocked":
        return Text(f" ⚠  EL AGENTE NECESITA TU ATENCIÓN  ({titulo}) ", style="bold white on red")
    if estado in ("idle", "done"):
        if datos["actual"]:
            return Text(f" ⏸  El agente está parado y quedan tareas  ({titulo}) ",
                        style="bold black on yellow")
        return Text(f"● {titulo}: parado", style="dim")
    if estado == "working":
        return Text(f"● {titulo}: trabajando", style="green")
    if estado is None:
        return Text(f"? No encuentro ningún agente en el panel {panel}", style="magenta")
    return Text(f"? {titulo}: estado desconocido", style="magenta")


def tarea_actual(datos):
    actual = datos["actual"]
    if not actual:
        return Text("\n✔ Todo terminado" if datos["raiz"]["total"] else "", style="green")
    rotulo, color = ("❌ Fallida: ", "red") if actual["fallida"] else ("▶ Haciendo: ", "yellow")
    return Text.assemble((f"\n  {actual['titulo']}\n", "dim"),
                         (rotulo, f"bold {color}"), actual["tarea"])


def main():
    if len(sys.argv) > 2:
        sys.exit("Uso: python3 pintar.py [datos.json]")
    if len(sys.argv) == 2:
        with open(sys.argv[1], encoding="utf-8") as fichero:
            datos = json.load(fichero)
    else:
        datos = json.load(sys.stdin)
    Console().print(pintar(datos))


if __name__ == "__main__":
    main()
