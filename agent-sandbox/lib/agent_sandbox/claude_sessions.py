"""Las sesiones de Claude recogidas de la VM (`collect.py`): cuáles hay, cuál es la última y qué respondió al final.

    conversaciones = read_conversations(carpeta)   # las `Conversation`, la última al final; no lanza
    conversaciones[-1].session_id, conversaciones[-1].final_message

Lo usa `run --terminal`, donde no hay evento `result` y la persona puede abrir varias sesiones con `/clear` o `/resume`.
Las métricas de esas conversaciones las saca `claude_metrics.py`.

`carpeta` es la copia de `~/.claude/projects` (medido con Claude Code 2.1.346):

- `<proyecto con guiones>/<session_id>.jsonl`: una sesión. Cada línea es un objeto con `type`; aquí solo cuentan las
  `user` y `assistant`. Lo que no se entiende se salta.
- `<proyecto con guiones>/<session_id>/subagents/agent-<id>.jsonl`: un subagente de esa sesión.

La última sesión es la del `assistant` más reciente: no vale el `mtime` ni cuál empezó más tarde, porque `/resume` sigue en
el fichero reanudado.
"""

import glob
import json
import os
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Optional

SYNTHETIC_MODEL = "<synthetic>"  # los mensajes que Claude escribe sin pedir nada a la API

_TS_RE = re.compile(
    r"^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d):(\d\d)(?:\.(\d+))?\s*(Z|[+-]\d\d:?\d\d)?$"
)
_NEVER = datetime.min.replace(tzinfo=timezone.utc)


@dataclass
class Conversation:
    """Una conversación de Claude: su fichero y los de sus subagentes."""

    session_id: str
    path: str  # su .jsonl
    subagent_paths: list = field(default_factory=list)  # sus `agent-*.jsonl`
    readable: bool = True  # `False` si no se pudo abrir su .jsonl: lo suyo falta
    last_assistant: Optional[datetime] = None  # la fecha de su `assistant` más reciente (sin contar subagentes)
    final_message: Optional[str] = None  # el último texto del agente (sin contar subagentes)


def parse_ts(value):
    """Un `datetime` con zona de una fecha ISO 8601 (`2026-12-12T16:49:57.559Z`), o `None` si no se entiende."""
    if not isinstance(value, str):
        return None
    m = _TS_RE.match(value.strip())
    if not m:
        return None
    y, mo, d, h, mi, s, frac, zone = m.groups()
    try:
        moment = datetime(int(y), int(mo), int(d), int(h), int(mi), int(s), int(((frac or "0") + "000000")[:6]),
                          tzinfo=timezone.utc)
    except ValueError:
        return None
    if zone and zone != "Z":
        sign = 1 if zone[0] == "+" else -1
        digits = zone[1:].replace(":", "")
        moment -= sign * timedelta(hours=int(digits[:2]), minutes=int(digits[2:]))
    return moment


def session_files(directory):
    """Los `.jsonl` de primer nivel de `directory` (una conversación cada uno), por ruta."""
    if not directory or not os.path.isdir(directory):
        return []
    candidatos = sorted(glob.glob(os.path.join(glob.escape(directory), "*", "*.jsonl")))
    return [c for c in candidatos if os.path.isfile(c)]


def subagent_files(main_path):
    """Los `agent-<id>.jsonl` de la sesión: lista de `(id, ruta)` ordenada por id."""
    sesion = os.path.splitext(main_path)[0]
    encontrados = {}
    for ruta in glob.glob(os.path.join(glob.escape(sesion), "subagents", "**", "agent-*.jsonl"), recursive=True):
        if os.path.isfile(ruta):
            nombre = os.path.basename(ruta)
            encontrados[nombre[len("agent-"):-len(".jsonl")]] = ruta
    return sorted(encontrados.items())


def mtime(path):
    try:
        return os.path.getmtime(path)
    except OSError:
        return 0.0


def read_conversations(directory):
    """Las `Conversation` de `directory`, la última al final (lista vacía si no hay). Una que no se puede abrir va al
    principio, con `readable` a `False`."""
    leidas = []
    for ruta in session_files(directory):
        conv = Conversation(os.path.splitext(os.path.basename(ruta))[0], ruta, [r for _, r in subagent_files(ruta)])
        ultimo = _read(conv)
        # Sin ningún `assistant`, la de la última línea de la conversación.
        leidas.append(((conv.readable, conv.last_assistant or _NEVER, ultimo or _NEVER, mtime(ruta), ruta), conv))
    return [conv for _, conv in sorted(leidas, key=lambda t: t[0])]


def _read(conv):
    """Apunta en `conv` lo que dice su `.jsonl` y devuelve la fecha más reciente de sus mensajes, o `None`."""
    vistos, ultimo = set(), None
    try:
        with open(conv.path, encoding="utf-8", errors="replace") as f:
            for texto in f:
                try:
                    linea = json.loads(texto)
                except ValueError:
                    continue
                if not isinstance(linea, dict) or linea.get("type") not in ("user", "assistant") or linea.get("isMeta"):
                    continue
                uuid = linea.get("uuid")
                if isinstance(uuid, str):
                    if uuid in vistos:  # la misma línea escrita dos veces
                        continue
                    vistos.add(uuid)
                fecha = parse_ts(linea.get("timestamp"))
                if fecha is not None:
                    ultimo = max(ultimo or fecha, fecha)
                if linea["type"] == "assistant":
                    if fecha is not None:
                        conv.last_assistant = max(conv.last_assistant or fecha, fecha)
                    conv.final_message = _last_text(linea) or conv.final_message
    except OSError:
        conv.readable = False
    return ultimo


def _last_text(line):
    """El último texto de una línea `assistant`, o `None` si no tiene o no lo escribió el modelo."""
    mensaje = line.get("message")
    if not isinstance(mensaje, dict) or mensaje.get("model") == SYNTHETIC_MODEL or line.get("isApiErrorMessage"):
        return None
    contenido = mensaje.get("content")
    if isinstance(contenido, str):
        contenido = [{"type": "text", "text": contenido}]
    if not isinstance(contenido, list):
        return None
    textos = [b["text"] for b in contenido if isinstance(b, dict) and b.get("type") == "text"
              and isinstance(b.get("text"), str) and b["text"].strip()]
    return textos[-1] if textos else None
