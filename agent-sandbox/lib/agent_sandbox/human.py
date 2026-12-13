"""Contestar una pregunta en la terminal: enseñarla, leer la respuesta y traducirla al contrato.

Lo usa el vigilante (`asking.py`) mientras espera y lo usará `answer <dir>`: los dos enseñan la pregunta igual y
leen igual. Este módulo no escribe ficheros de `questions/` (eso es `questions.publish_answer`).

    lineas = human.render_header(pregunta)                       # «Pregunta 001 (main)...»
    respuestas = human.ask(pregunta, lector.read_line, escribir, cancel)   # [{question, selected, text}] o None

- `read_line(cancel)`: devuelve una línea de texto (sin el salto), `None` si se pidió cancelar (`cancel` es un
  `threading.Event`) o lanza `EOFError` si la entrada se cerró. `StdinReader` es el de la terminal de verdad: lee
  del descriptor con `select` cada 0,2 s, así que se puede cancelar y no deja un hilo bloqueado al acabar.
- `escribir(texto)`: escribe tal cual, sin añadir saltos de línea (el prompt va sin salto al final).

**Qué se admite como respuesta a cada pregunta**

- Un número de la lista (`2`): esa opción. En las de selección múltiple, varios (`1 3` o `1,3`).
- Un texto libre (cualquier cosa que no sea una lista de números): queda como `text`, sin opciones.
  Escribir exactamente la etiqueta de una opción (sin distinguir mayúsculas) equivale a elegirla.
- Una lista de números que no vale (un número que no existe, o varios en una pregunta de una sola opción) no
  se toma como texto: se dice qué pasa y se vuelve a preguntar. Una línea vacía también.
"""

import codecs
import os
import re
import select
import sys

POLL_S = 0.2

_NUMBERS_RE = re.compile(r"^\d+(?:[\s,;]+\d+)*$")


# --- enseñar -------------------------------------------------------------------------------------


def render_header(question):
    """Las líneas que presentan una pregunta pendiente (el id y quién la hace)."""
    source = question.get("source") or "main"
    return ["", "Pregunta %s (%s) del agente:" % (question["id"], source)]


def render_question(entry, index=1, total=1):
    """Las líneas de una de las preguntas de `AskUserQuestion` (`entry`, del contrato) con sus opciones numeradas."""
    cabecera = "[%s] " % entry["header"] if entry.get("header") else ""
    contador = " (%d de %d)" % (index, total) if total > 1 else ""
    lineas = ["%s%s%s" % (cabecera, entry["question"], contador)]
    for n, opcion in enumerate(entry.get("options") or [], start=1):
        descripcion = " - %s" % opcion["description"] if opcion.get("description") else ""
        lineas.append("  %d) %s%s" % (n, opcion["label"], descripcion))
    return lineas


def prompt_text(entry):
    """Lo que se escribe (sin salto de línea) antes de leer la respuesta a una pregunta."""
    if not entry.get("options"):
        return "Escribe tu respuesta: "
    if entry.get("multiSelect"):
        return "Elige uno o varios números (separados por espacios) o escribe tu respuesta: "
    return "Elige un número o escribe tu respuesta: "


# --- traducir ------------------------------------------------------------------------------------


def parse_reply(text, entry):
    """`(respuesta, None)` o `(None, motivo)`: lo que escribió la persona para una pregunta (`entry`).

    `respuesta` es la entrada del contrato `{"question", "selected", "text"}`. El motivo es un texto para
    enseñar a la persona antes de volver a preguntar.
    """
    text = (text or "").strip()
    if not text:
        return None, "Escribe un número de la lista o tu respuesta."
    etiquetas = [o["label"] for o in entry.get("options") or []]
    if etiquetas and _NUMBERS_RE.match(text):
        numeros = []
        for token in re.split(r"[\s,;]+", text):
            n = int(token)
            if not 1 <= n <= len(etiquetas):
                return None, "No existe la opción %d (hay de 1 a %d)." % (n, len(etiquetas))
            if n not in numeros:
                numeros.append(n)
        if len(numeros) > 1 and not entry.get("multiSelect"):
            return None, "Esta pregunta solo admite una opción."
        return {"question": entry["question"], "selected": [etiquetas[n - 1] for n in numeros], "text": None}, None
    for etiqueta in etiquetas:
        if etiqueta.casefold() == text.casefold():
            return {"question": entry["question"], "selected": [etiqueta], "text": None}, None
    return {"question": entry["question"], "selected": [], "text": text}, None


def ask(question, read_line, write, cancel=None):
    """Enseña las preguntas de `question` (el contenido de `NNN.question.json`) y recoge la respuesta a cada una.

    Devuelve la lista `answers` del contrato, o `None` si se canceló (`cancel` se activó) mientras se esperaba.
    Si la entrada se cierra, lanza `EOFError`. Escribe con `write` y lee con `read_line` (ver el docstring del módulo).
    """
    write("\n".join(render_header(question)) + "\n")
    preguntas = question["questions"]
    respuestas = []
    for n, entry in enumerate(preguntas, start=1):
        write("\n".join(render_question(entry, n, len(preguntas))) + "\n")
        while True:
            write(prompt_text(entry))
            linea = read_line(cancel)
            if linea is None:
                return None
            respuesta, motivo = parse_reply(linea, entry)
            if respuesta is not None:
                respuestas.append(respuesta)
                break
            write(motivo + "\n")
    return respuestas


# --- leer ----------------------------------------------------------------------------------------


class StdinReader:
    """Lee líneas de la entrada de la terminal sin bloquearse para siempre: se puede cancelar.

    Usa `select` sobre el descriptor y `os.read` con su propio búfer (no mezcla con el búfer de `sys.stdin`).
    """

    def __init__(self, stream):
        self.stream = stream
        self._buffer = ""
        self._decoder = codecs.getincrementaldecoder("utf-8")("replace")

    def read_line(self, cancel=None):
        fd = self.stream.fileno()
        while True:
            if "\n" in self._buffer:
                linea, self._buffer = self._buffer.split("\n", 1)
                return linea.rstrip("\r")
            if cancel is not None and cancel.is_set():
                return None
            listos, _, _ = select.select([fd], [], [], POLL_S)
            if listos:
                datos = os.read(fd, 4096)
                if not datos:
                    raise EOFError("la entrada se ha cerrado")
                self._buffer += self._decoder.decode(datos)


def default_reader(stream=None):
    """Un `StdinReader` de `sys.stdin` si es una terminal, o `None` si no lo es (o no hay entrada)."""
    stream = sys.stdin if stream is None else stream
    try:
        if stream is not None and stream.isatty():
            return StdinReader(stream)
    except (AttributeError, ValueError, OSError):
        pass
    return None
