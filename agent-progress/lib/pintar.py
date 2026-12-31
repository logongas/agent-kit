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


def ruta_corta(fichero):
    """La ruta absoluta, o a partir de ~ si está dentro del home."""
    try:
        return f"~/{Path(fichero).relative_to(Path.home().resolve())}"
    except ValueError:
        return fichero


def pintar(datos):
    """Convierte el diccionario del JSON en algo que Rich puede mostrar."""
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
    reloj = [tiempos(datos)] if datos.get("inicio") else []
    return Group(ruta, *avisos, cuerpo, tarea_actual(datos), *reloj,
                 Text(f"\nDatos de las {hora}", style="dim"))


def fecha(iso):
    return datetime.fromisoformat(iso).astimezone().strftime("%d/%m/%Y %H:%M:%S")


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


def tiempos(datos):
    """Cuándo empezó, cuándo acabó y cuánto ha durado (o lleva, si sigue)."""
    inicio = datetime.fromisoformat(datos["inicio"]).astimezone()
    partes = [("\nInicio: ", "dim"), (fecha(datos["inicio"]), "bold")]
    if datos.get("fin"):
        fallido = bool(datos["actual"])
        partes += [("  ·  ", "dim"), ("Parado: " if fallido else "Fin: ", "dim"),
                   (fecha(datos["fin"]), "bold red" if fallido else "bold green"),
                   ("  ·  Duración: ", "dim"),
                   (duracion((datetime.fromisoformat(datos["fin"]).astimezone() - inicio).total_seconds()),
                    "bold red" if fallido else "bold green")]
    else:
        partes += [("  ·  Lleva: ", "dim"),
                   (duracion((datetime.now().astimezone() - inicio).total_seconds()), "bold yellow")]
    return Text.assemble(*partes)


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
