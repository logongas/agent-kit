"""Escribir para la persona sin depender de que su terminal siga abierta.

    say("Aviso: ...")               # por stderr
    say(resumen, sys.stdout)

Al cerrar la ventana, escribir en ella falla (`EIO`), y eso no puede cortar el borrado de la VM ni dejar sin
`result.json`: lo que no se puede escribir se pierde.
"""

import os
import sys


def say(text="", stream=None):
    """Escribe `text` y un salto de línea en `stream` (por defecto, stderr). No lanza si ya no se puede escribir."""
    stream = sys.stderr if stream is None else stream
    try:
        print(text, file=stream, flush=True)
    except (OSError, ValueError):
        discard(stream)


def discard(stream):
    """Manda a /dev/null lo que se escriba desde ahora en `stream`, que ya no se puede escribir. También lo que se quedó
    en su búfer: si no, Python volvería a intentarlo al salir y cambiaría el código de salida por 120. No lanza."""
    try:
        fd = stream.fileno()
        nulo = os.open(os.devnull, os.O_WRONLY)
        try:
            os.dup2(nulo, fd)
        finally:
            os.close(nulo)
    except (AttributeError, OSError, ValueError):  # no es un fichero de verdad (tests) o ya está cerrado
        pass
