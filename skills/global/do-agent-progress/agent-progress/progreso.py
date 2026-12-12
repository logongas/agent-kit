#!/usr/bin/env python3
"""Muestra el progreso de un fichero markdown y lo refresca periódicamente.

Uso: python3 progreso.py [--refresco SEGUNDOS] [--panel ID] fichero.md
"""

import argparse
import os
import sys
import time
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from rich.console import Console, Group
from rich.live import Live
from rich.text import Text

from agente import consultar
from extraer import extraer
from pintar import pintar

if os.name == "nt":
    # El teclado de la consola de Windows no usa termios ni select (solo sirven
    # para sockets ahí); msvcrt lee teclas sueltas y sin eco por sí solo.
    import msvcrt
else:
    import select
    import termios
    import tty

SEGUNDOS = 10  # refresco por defecto


def segundos_validos(texto):
    try:
        valor = float(texto.replace(",", "."))
    except ValueError:
        valor = 0
    if not 0 < valor < float("inf"):
        raise argparse.ArgumentTypeError(f"debe ser un número mayor que 0: {texto}")
    return valor


def argumentos():
    parser = argparse.ArgumentParser(
        description="Barras de progreso de los checks de un fichero markdown.")
    parser.add_argument("fichero", help="fichero markdown raíz")
    parser.add_argument("--refresco", type=segundos_validos,
                        metavar="SEGUNDOS", help=f"cada cuánto se actualiza (por defecto {SEGUNDOS})")
    parser.add_argument("--panel", metavar="ID",
                        help="panel de herdr del agente, para avisar si necesita atención")
    return parser.parse_args()


def ahora():
    return datetime.now().isoformat(timespec="seconds")


def terminado(datos):
    """Todo hecho, o parado en una tarea fallida."""
    return datos["raiz"]["total"] > 0 and (not datos["actual"] or datos["actual"]["fallida"])


def leer(fichero, panel, inicio, fin):
    """Lee los markdown y el agente. Devuelve los datos (o el error) y el fin.

    El fin es la hora a la que se vio por primera vez el plan terminado; se
    borra si vuelve a quedar algo pendiente.
    """
    try:
        datos = extraer(fichero)
    except OSError as error:
        return Text(f"No se puede leer {fichero}: {error.strerror}", style="red"), fin
    if panel:
        datos["agente"] = consultar(panel)
    fin = (fin or ahora()) if terminado(datos) else None
    datos["inicio"], datos["fin"] = inicio, fin
    return datos, fin


def vista(datos):
    """Lo que hay que dibujar: las barras o el mensaje de error."""
    return datos if isinstance(datos, Text) else pintar(datos)


def con_pie(contenido, segundos):
    pie = f"Se actualiza cada {segundos:g} s · q para salir"
    return Group(contenido, Text(pie, style="dim"))


@contextmanager
def tecla_a_tecla():
    """Las teclas llegan sin esperar a Intro y sin escribirse en pantalla."""
    if not sys.stdin.isatty():
        yield
    elif os.name == "nt":
        # En Windows no hay que cambiar nada de modo: getwch ya lee tecla a
        # tecla y sin eco.
        yield
    else:
        fd = sys.stdin.fileno()
        antes = termios.tcgetattr(fd)
        try:
            tty.setcbreak(fd)
            yield
        finally:
            termios.tcsetattr(fd, termios.TCSADRAIN, antes)


def pulsada_q(espera):
    """Espera como mucho esos segundos y dice si se ha pulsado la q."""
    if not sys.stdin.isatty():
        time.sleep(espera)
        return False
    if os.name == "nt":
        limite = time.monotonic() + espera
        while time.monotonic() < limite:
            if msvcrt.kbhit():
                teclas = ""
                while msvcrt.kbhit():
                    teclas += msvcrt.getwch()
                return "q" in teclas.lower()
            time.sleep(min(0.05, espera))
        return False
    if not select.select([sys.stdin], [], [], espera)[0]:
        return False
    return b"q" in os.read(sys.stdin.fileno(), 1024).lower()


def main():
    # La consola clásica de Windows no sabe codificar símbolos como ▶ o █: mejor
    # que los sustituya por ? a que pete al pintar.
    for flujo in (sys.stdout, sys.stderr):
        if hasattr(flujo, "reconfigure"):
            flujo.reconfigure(errors="replace")
    consola = Console()
    opciones = argumentos()
    segundos = opciones.refresco or SEGUNDOS
    fichero = Path(opciones.fichero).expanduser().resolve()
    if not fichero.is_file():
        consola.print(f"No existe el fichero: {fichero}", style="red",
                      markup=False, soft_wrap=True)
        sys.exit(1)

    # La app se lanza al empezar el plan: esa es la hora de inicio
    inicio = ahora()
    datos, fin = leer(fichero, opciones.panel, inicio, None)
    contenido = vista(datos)
    try:
        # screen=True: usa la pantalla completa y redibuja siempre desde arriba
        with tecla_a_tecla(), Live(con_pie(contenido, segundos), console=consola,
                                   screen=True, auto_refresh=False) as live:
            live.refresh()
            tamano = consola.size
            proxima = time.monotonic() + segundos
            segundo = int(time.monotonic())
            while not pulsada_q(min(0.2, segundos)):
                toca_leer = time.monotonic() >= proxima
                if toca_leer:
                    datos, fin = leer(fichero, opciones.panel, inicio, fin)
                    proxima = time.monotonic() + segundos
                # Cada segundo, para que avance el tiempo que lleva
                toca_reloj = int(time.monotonic()) != segundo and not fin
                if toca_leer or toca_reloj:
                    segundo = int(time.monotonic())
                    contenido = vista(datos)
                    live.update(con_pie(contenido, segundos))
                # Se redibuja con datos nuevos, cada segundo o si cambia el
                # tamaño de la ventana
                if toca_leer or toca_reloj or consola.size != tamano:
                    tamano = consola.size
                    live.refresh()
    except KeyboardInterrupt:
        pass
    # Al cerrar la pantalla completa se deja escrito lo último que se veía
    consola.print(vista(datos))


if __name__ == "__main__":
    main()
