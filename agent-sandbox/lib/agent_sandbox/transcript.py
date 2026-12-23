"""`transcript.jsonl`: la conversación de Claude, normalizada (formato en el contrato).

    res = write_transcript(ctx.output, session_id)   # lee native/claude-projects/ y escribe transcript.jsonl
    res.events_written, res.tool_calls, res.subagents, res.skipped_lines, res.warnings

    res = build_transcript(native_dir, session_id)   # lo mismo sin escribir: `res.events` son los eventos

    res = write_transcript(ctx.output, every_session=True)   # `--terminal`: todas las conversaciones
    res.conversations                                        # sus ficheros, para sumar lo de cada una

`session_id` es el de `result`/`init` de Claude; sin él (`None`) se usa el `.jsonl` más reciente de
`claude-projects`. No lanza por una conversación rara: lo que no se entiende se salta y se cuenta
(`skipped_lines`, y un aviso en `warnings` para el progreso); sin sesión (el agente no llegó a arrancar,
no se recogió nada) el transcript queda vacío y no es un error.

Con `every_session` (`run --terminal`, donde la persona puede abrir varias con `/clear` o `/resume`) no se elige una: van
todos los `.jsonl` de primer nivel, cada uno con sus subagentes, mezclados por fecha, y cada evento lleva además
`session_id`, el de su conversación. `res.session_id` es el de la última: la del `assistant` más reciente (no vale el
`mtime` ni cuál empezó más tarde: `/resume` sigue en el fichero reanudado).

Qué se lee (medido con Claude Code 2.1.346, ver `agents_wiki/agent-sandbox/comportamiento.md`):

- `native/claude-projects/<proyecto con guiones>/<session_id>.jsonl`: la sesión principal. Cada línea es un
  objeto con `type`. Las que cuentan son `user` y `assistant`; el resto (`attachment`, `queue-operation`,
  `api-request*`, `session-owner`, `last-prompt`, `cost-state`, `system`...) es contabilidad de Claude y se
  ignora sin avisar, igual que cualquier `type` que no se conozca.
- `<session_id>/subagents/agent-<id>.jsonl` y `agent-<id>.meta.json` (`agentType`, `description`,
  `toolUseId`): un subagente. Sus líneas son como las de la sesión; el `<id>` es el `agentId`.
- `assistant`: un bloque por línea (varias líneas con el mismo `message.id`), pero también se lee una línea
  con varios bloques: `text` -> `assistant_message`, `thinking` -> `reasoning`, `tool_use` -> `tool_call`.
  Un `thinking` sin texto (llega vacío, solo con `signature`) no da evento. Con `isApiErrorMessage` (un
  mensaje sintético con `model: "<synthetic>"` y el texto del error de la API) da un `error`.
- `user`: el `content` es un texto (la persona, o el prompt de un subagente) o una lista de bloques: los
  `tool_result` (el `content` puede ser un texto o una lista de bloques, se aplana) van a `tool_result` y se
  casan por `id` con su `tool_call`; el texto, a `user_message`. Lo que mete Claude (`isMeta`,
  `isCompactSummary`, o con `origin` que no es de la persona: los `<task-notification>` de los subagentes en
  segundo plano) no es de la persona y se ignora.

Los eventos de todos los ficheros se ordenan por fecha (se respeta el orden de cada fichero aunque una fecha
vaya hacia atrás) y se numeran con `seq` desde 1. `ts` es la del evento nativo (sin milésimas, en UTC); si
no la trae, la de la línea anterior de su fichero o, si no hay, la del momento de la lectura. Un subagente
tiene un `subagent_start` justo antes de su primer evento y un `subagent_end` justo después del último, los dos
con `source: "subagent:<id>"`. El fichero se escribe de forma atómica.
"""

import glob
import json
import os
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Optional

from . import collect, opencode, opencode_native, output as out

SOURCE_MAIN = "main"

# `type` de las líneas de la conversación que no son de ningún evento: contabilidad de Claude.
NOISE_TYPES = frozenset({
    "attachment", "queue-operation", "session-owner", "api-request", "api-request-blob", "api-request-route",
    "api-request-shape", "data-flow-records", "atis-latch", "last-prompt", "tools-used", "cost-state",
    "system", "summary", "file-history-snapshot", "progress",
})
# Qué dice `origin.kind` de un mensaje `user` escrito por la persona (los demás los mete Claude).
HUMAN_ORIGINS = frozenset({"human", "user"})

_TS_RE = re.compile(
    r"^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d):(\d\d)(?:\.(\d+))?\s*(Z|[+-]\d\d:?\d\d)?$"
)
_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


class _Skip(Exception):
    """Una línea que no se entiende (se cuenta en `skipped_lines`)."""


@dataclass
class TranscriptResult:
    """Lo que deja `build_transcript` / `write_transcript`."""

    events_written: int = 0  # eventos del transcript (en `build_transcript`, los de `events`)
    skipped_lines: int = 0  # líneas de la conversación nativa que no se entendieron (y se saltaron)
    tool_calls: dict = field(default_factory=dict)  # nombre de herramienta -> llamadas (subagentes incluidos)
    subagents: int = 0  # subagentes de la sesión (con `every_session`, de todas)
    session_id: Optional[str] = None  # la sesión que se leyó (con `every_session`, la última), o `None` si no había
    session_file: Optional[str] = None  # su .jsonl
    path: Optional[str] = None  # el transcript.jsonl escrito (solo `write_transcript`)
    warnings: list = field(default_factory=list)  # avisos para el progreso (textos en español)
    ignored_types: dict = field(default_factory=dict)  # `type` -> líneas ignoradas por ser contabilidad de Claude
    events: list = field(default_factory=list, repr=False)  # los eventos (`write_transcript` los suelta al escribir)
    conversations: list = field(default_factory=list)  # las `Conversation` leídas; con `every_session`, la última al final
    final_message: Optional[str] = None  # con `every_session`, el último texto del agente en la última conversación


@dataclass
class Conversation:
    """Una conversación de Claude leída: su fichero y los de sus subagentes."""

    session_id: str
    path: str  # su .jsonl
    subagent_paths: list = field(default_factory=list)  # sus `agent-*.jsonl`
    readable: bool = True  # `False` si no se pudo abrir su .jsonl (hay un aviso): lo suyo falta
    last_assistant: Optional[datetime] = None  # la fecha de su `assistant` más reciente (sin contar subagentes)


# --- fechas -----------------------------------------------------------------------------------------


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


# --- encontrar la sesión ------------------------------------------------------------------------------


def find_session(native_dir, session_id=None):
    """`(ruta del .jsonl principal, [avisos])` de la sesión en `native_dir` (`native/claude-projects`), o
    `(None, [avisos])` si no hay.

    Con `session_id`, `<proyecto>/<session_id>.jsonl`. Sin él, el `.jsonl` (de primer nivel) más reciente.
    """
    avisos = []
    candidatos = _session_files(native_dir)
    if session_id:
        # el id va dentro de un nombre de fichero: nada de rutas
        if os.sep in session_id or (os.altsep and os.altsep in session_id) or session_id in (".", ".."):
            return None, avisos
        exactos = [c for c in candidatos if os.path.basename(c) == session_id + ".jsonl"]
        if exactos:
            return max(exactos, key=_mtime), avisos
        if candidatos:
            avisos.append("No se encontró la conversación de la sesión %s en la recogida de Claude." % session_id)
        return None, avisos
    if not candidatos:
        return None, avisos
    if len(candidatos) > 1:
        avisos.append("La recogida de Claude tiene %d conversaciones y no se sabe cuál es la sesión: se usa la más reciente."
                      % len(candidatos))
    return max(candidatos, key=lambda c: (_mtime(c), c)), avisos


def _session_files(native_dir):
    """Los `.jsonl` de primer nivel de `native_dir` (una conversación cada uno), por ruta."""
    if not native_dir or not os.path.isdir(native_dir):
        return []
    candidatos = sorted(glob.glob(os.path.join(glob.escape(native_dir), "*", "*.jsonl")))
    return [c for c in candidatos if os.path.isfile(c)]


def _mtime(path):
    try:
        return os.path.getmtime(path)
    except OSError:
        return 0.0


def _subagent_files(main_path):
    """Los `agent-<id>.jsonl` de la sesión: lista de `(id, ruta)` ordenada por id."""
    sesion = os.path.splitext(main_path)[0]
    encontrados = {}
    for ruta in glob.glob(os.path.join(glob.escape(sesion), "subagents", "**", "agent-*.jsonl"), recursive=True):
        if os.path.isfile(ruta):
            nombre = os.path.basename(ruta)
            encontrados[nombre[len("agent-"):-len(".jsonl")]] = ruta
    return sorted(encontrados.items())


def _read_meta(jsonl_path):
    """El `agent-<id>.meta.json` de un subagente (`{}` si no está o no se lee)."""
    ruta = os.path.splitext(jsonl_path)[0] + ".meta.json"
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
    except (OSError, ValueError):
        return {}
    return datos if isinstance(datos, dict) else {}


# --- una línea nativa -> eventos ---------------------------------------------------------------------


def _flatten(content):
    """El texto completo del `content` de un `tool_result`: un texto, o una lista de bloques aplanada."""
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        partes = []
        for bloque in content:
            if isinstance(bloque, str):
                partes.append(bloque)
            elif isinstance(bloque, dict):
                if bloque.get("type") == "text" and isinstance(bloque.get("text"), str):
                    partes.append(bloque["text"])
                elif bloque.get("type") == "image":
                    partes.append("[imagen]")
                else:
                    partes.append(json.dumps(bloque, ensure_ascii=False))
            else:
                partes.append(json.dumps(bloque, ensure_ascii=False))
        return "\n".join(partes)
    return json.dumps(content, ensure_ascii=False)


def _text_of(blocks):
    """Los textos (bloques `text` y textos sueltos) de una lista de bloques, unidos por saltos de línea."""
    partes = []
    for bloque in blocks:
        if isinstance(bloque, str):
            partes.append(bloque)
        elif isinstance(bloque, dict) and bloque.get("type") == "text" and isinstance(bloque.get("text"), str):
            partes.append(bloque["text"])
    return "\n".join(p for p in partes if p.strip())


def _events_of_user(message):
    content = message.get("content")
    if isinstance(content, str):
        return [("user_message", {"text": content})] if content.strip() else []
    if not isinstance(content, list):
        raise _Skip("el contenido de un mensaje de usuario no es ni texto ni lista")
    eventos, texto = [], []
    for bloque in content:
        if isinstance(bloque, dict) and str(bloque.get("type", "")).endswith("tool_result"):
            identificador = bloque.get("tool_use_id")
            if not isinstance(identificador, str):
                raise _Skip("un tool_result sin tool_use_id")
            eventos.append(("tool_result", {
                "id": identificador, "is_error": bool(bloque.get("is_error")), "output": _flatten(bloque.get("content")),
            }))
        else:
            texto.append(bloque)
    escrito = _text_of(texto)
    if escrito:
        eventos.append(("user_message", {"text": escrito}))
    return eventos


def _events_of_assistant(line, message):
    modelo = message.get("model") if isinstance(message.get("model"), str) else None
    content = message.get("content")
    if isinstance(content, str):
        content = [{"type": "text", "text": content}]
    if not isinstance(content, list):
        raise _Skip("el contenido de un mensaje del agente no es ni texto ni lista")
    if line.get("isApiErrorMessage"):
        texto = _text_of(content) or str(line.get("error") or "Error de la API")
        return [("error", {"message": texto})]
    eventos = []
    for bloque in content:
        if not isinstance(bloque, dict):
            raise _Skip("un bloque del agente que no es un objeto")
        clase = str(bloque.get("type", ""))
        if clase == "text":
            texto = bloque.get("text")
            if isinstance(texto, str) and texto.strip():
                eventos.append(("assistant_message", {"text": texto, "model": modelo}))
        elif clase == "thinking":
            texto = bloque.get("thinking")
            if isinstance(texto, str) and texto.strip():  # vacío (solo `signature`): sin evento
                eventos.append(("reasoning", {"text": texto}))
        elif clase.endswith("tool_use"):  # tool_use, server_tool_use, mcp_tool_use
            identificador, nombre = bloque.get("id"), bloque.get("name")
            if not isinstance(identificador, str) or not isinstance(nombre, str):
                raise _Skip("un tool_use sin id o sin nombre")
            entrada = bloque.get("input")
            eventos.append(("tool_call", {"id": identificador, "name": nombre, "input": entrada if entrada is not None else {}}))
        elif clase.endswith("tool_result"):  # los de las herramientas del servidor (web_search_tool_result...)
            identificador = bloque.get("tool_use_id")
            if isinstance(identificador, str):
                eventos.append(("tool_result", {
                    "id": identificador, "is_error": bool(bloque.get("is_error")), "output": _flatten(bloque.get("content")),
                }))
        # redacted_thinking y lo que no se conozca: sin evento
    return eventos


def _events_of_line(line):
    """Los eventos `(type, content)` de una línea ya leída (un `dict`). Lanza `_Skip` si no se entiende.
    Devuelve `None` si es contabilidad de Claude (se ignora sin contarla)."""
    tipo = line.get("type")
    if not isinstance(tipo, str):
        raise _Skip("una línea sin type")
    if tipo not in ("user", "assistant"):
        return None
    if tipo == "user":
        if line.get("isMeta") or line.get("isCompactSummary"):
            return []
        origen = line.get("origin")
        if isinstance(origen, dict) and origen.get("kind") not in HUMAN_ORIGINS:
            return []
    message = line.get("message")
    if not isinstance(message, dict):
        raise _Skip("un mensaje que no es un objeto")
    return _events_of_assistant(line, message) if tipo == "assistant" else _events_of_user(message)


# --- un fichero ---------------------------------------------------------------------------------------


@dataclass
class _Item:
    """Un evento a medio hacer: con su fecha y lo que hace falta para ordenarlo."""

    moment: datetime  # para ordenar: la fecha del evento, sin dejar que vaya hacia atrás dentro de su fichero
    rank: int  # el fichero (0 la sesión principal, 1... los subagentes)
    index: float  # la posición dentro del fichero
    sub: int  # el evento dentro de su línea
    ts: str
    source: str
    type: str
    content: dict
    session: Optional[str] = None  # la conversación del evento; solo con `every_session`


def _read_file(path, source, rank, res, fallback_moment, conversation=None):
    """Lee un `.jsonl` y devuelve su lista de `_Item`. Cuenta lo que salta y lo que ignora en `res`. Si es el principal
    de una `conversation`, le apunta `last_assistant` y, si no se puede abrir, `readable`."""
    items = []
    visto = set()
    ultimo = None  # la última fecha real del fichero
    maximo = None  # la mayor hasta ahora: el orden de un fichero es el suyo, aunque una fecha vaya hacia atrás
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            lineas = f.read().splitlines()
    except OSError as e:
        res.warnings.append("No se pudo leer %s: %s." % (os.path.basename(path), e.strerror or e))
        if conversation is not None:
            conversation.readable = False
        return items
    for numero, texto in enumerate(lineas):
        if not texto.strip():
            continue
        try:
            linea = json.loads(texto)
        except ValueError:
            res.skipped_lines += 1
            continue
        try:
            if not isinstance(linea, dict):
                raise _Skip("una línea que no es un objeto")
            uuid = linea.get("uuid")
            if isinstance(uuid, str):
                if uuid in visto:  # la misma línea escrita dos veces
                    continue
                visto.add(uuid)
            if conversation is not None and linea.get("type") == "assistant":
                fecha = parse_ts(linea.get("timestamp"))
                if fecha is not None and (conversation.last_assistant is None or fecha > conversation.last_assistant):
                    conversation.last_assistant = fecha
            eventos = _events_of_line(linea)
        except _Skip:
            res.skipped_lines += 1
            continue
        if eventos is None:
            tipo = linea.get("type")
            res.ignored_types[tipo] = res.ignored_types.get(tipo, 0) + 1
            continue
        if not eventos:
            continue
        propia = parse_ts(linea.get("timestamp"))
        if propia is not None:
            ultimo = propia
        momento = ultimo if ultimo is not None else fallback_moment  # sin fecha: la de la línea anterior
        maximo = momento if maximo is None or momento > maximo else maximo
        for sub, (tipo, contenido) in enumerate(eventos):
            items.append(_Item(maximo, rank, numero, sub, out.iso_utc(momento), source, tipo, contenido))
    return items


# --- construir ----------------------------------------------------------------------------------------


def build_transcript(native_dir, session_id=None, *, now=None, extra_events=None, every_session=False):
    """Lee la conversación de `native_dir` (`native/claude-projects`) y devuelve un `TranscriptResult`
    con los eventos (`events`, ya con `seq`) y los contadores. No escribe nada ni lanza por una
    conversación rara (ver el docstring del módulo).

    - `session_id`: la sesión principal, o `None` para la más reciente.
    - `every_session`: todas las conversaciones, con `session_id` en cada evento (no se mira el `session_id` dado).
    - `now`: la fecha (`datetime`) para lo que no trae la suya; por defecto la actual.
    - `extra_events`: eventos que no están en la conversación nativa (preguntas y respuestas), una lista
      de dicts `{"ts": "2026-12-12T14:41:02Z", "source": "main", "type": "question", "content": {...}}`
      que se mezclan por fecha.
    """
    res = TranscriptResult()
    ahora = now if now is not None else datetime.now(timezone.utc)
    if every_session:
        principales = _session_files(native_dir)
    else:
        principal, avisos = find_session(native_dir, session_id)
        res.warnings.extend(avisos)
        principales = [principal] if principal is not None else []
    items, rango, ultimas = [], 0, []
    for principal in principales:
        conversacion = Conversation(os.path.splitext(os.path.basename(principal))[0], principal)
        propios = _read_file(principal, SOURCE_MAIN, rango, res, ahora, conversacion)
        hijos = _subagent_items(conversacion, propios, res, ahora, rango + 1)
        rango += 1 + len(conversacion.subagent_paths)
        if every_session:
            for item in propios + hijos:
                item.session = conversacion.session_id
        items.extend(propios + hijos)
        # Para saber cuál es la última: la del `assistant` más reciente; sin ninguno, la del último evento.
        antes = datetime.min.replace(tzinfo=timezone.utc)
        ultimas.append(((conversacion.readable, conversacion.last_assistant or antes,
                         max((i.moment for i in propios), default=antes), _mtime(principal), principal), conversacion))
    res.conversations = [conversacion for _, conversacion in sorted(ultimas, key=lambda t: t[0])]
    if res.conversations:
        res.session_id = res.conversations[-1].session_id
        res.session_file = res.conversations[-1].path
    _add_extra_events(items, extra_events, ahora)
    _number_events(res, items, "Claude")
    if every_session:
        res.final_message = next((
            e["content"]["text"] for e in reversed(res.events)
            if e["type"] == "assistant_message" and e["source"] == SOURCE_MAIN
            and e.get("session_id") == res.session_id and e["content"].get("model") != "<synthetic>"), None)
    return res


def _add_extra_events(items, extra_events, ahora):
    """Mezcla los `extra_events` (preguntas y respuestas) con los eventos de la conversación, por fecha."""
    for extra in extra_events or ():
        momento = parse_ts(extra.get("ts")) or ahora
        items.append(_Item(momento, 0, float("inf"), len(items), out.iso_utc(momento), extra.get("source") or SOURCE_MAIN,
                           extra["type"], extra.get("content") or {}))


def _number_events(res, items, agent):
    """Ordena los `_Item` por fecha, los numera (`seq` desde 1) y los deja en `res.events` con las cuentas de `res`."""
    items.sort(key=lambda i: (i.moment, i.rank, i.index, i.sub))
    for n, item in enumerate(items, start=1):
        if item.type == "tool_call":
            nombre = item.content["name"]
            res.tool_calls[nombre] = res.tool_calls.get(nombre, 0) + 1
        evento = {
            "schema_version": out.SCHEMA_VERSION, "seq": n, "ts": item.ts, "source": item.source,
            "type": item.type, "content": item.content,
        }
        if item.session is not None:
            evento["session_id"] = item.session
        res.events.append(evento)
    res.events_written = len(res.events)
    if res.skipped_lines:
        res.warnings.append("Conversación de %s: se saltaron %d %s que no se entienden." % (
            agent, res.skipped_lines, "líneas" if agent == "Claude" else "mensajes o partes"))


def _subagent_items(conversation, main_items, res, ahora, first_rank):
    """Los `_Item` de todos los subagentes de la `conversation`, con su `subagent_start` y su `subagent_end`. Sus rangos
    van desde `first_rank`."""
    items = []
    lanzadas = {i.content["id"]: i for i in main_items if i.type == "tool_call"}  # para fechar los subagentes sin eventos
    ficheros = _subagent_files(conversation.path)
    conversation.subagent_paths = [ruta for _, ruta in ficheros]
    res.subagents += len(ficheros)
    lectura = []
    for identificador, ruta in ficheros:
        fuente = "subagent:%s" % identificador
        propios = _read_file(ruta, fuente, 0, res, ahora)
        lectura.append((identificador, ruta, fuente, propios))
    lectura.sort(key=lambda t: (t[3][0].moment if t[3] else ahora, t[0]))
    for rango, (identificador, ruta, fuente, propios) in enumerate(lectura, start=first_rank):
        meta = _read_meta(ruta)
        tipo = meta.get("agentType") if isinstance(meta.get("agentType"), str) else None
        descripcion = meta.get("description") if isinstance(meta.get("description"), str) else None
        lanzo = lanzadas.get(meta.get("toolUseId"))
        items.extend(_subagent_group(rango, identificador, fuente, propios, tipo, descripcion, lanzo.moment if lanzo else ahora))
    return items


def _subagent_group(rango, identificador, fuente, propios, tipo, descripcion, lanzado, fin=None):
    """Los `_Item` de un subagente: sus eventos (`propios`, con el rango `rango`) entre su `subagent_start` y su
    `subagent_end`. Sin eventos se fecha con el momento `lanzado`; `fin` (un `datetime`) es la fecha de su `subagent_end` si es
    posterior a la del último evento."""
    for propio in propios:
        propio.rank = rango
    if propios:
        primero, ultimo = propios[0], propios[-1]
    else:  # un subagente sin eventos: se fecha con el momento en que lo lanzó la sesión
        primero = ultimo = _Item(lanzado, rango, 0, 0, out.iso_utc(lanzado), fuente, "", {})
    final = fin if fin is not None and fin > ultimo.moment else None
    return list(propios) + [
        _Item(primero.moment, rango, -1, 0, primero.ts, fuente, "subagent_start",
              {"id": identificador, "subagent_type": tipo, "description": descripcion}),
        _Item(final or ultimo.moment, rango, float("inf"), 0, out.iso_utc(final) if final else ultimo.ts, fuente,
              "subagent_end", {"id": identificador}),
    ]


# --- OpenCode -----------------------------------------------------------------------------------------

_CHILD_IN_TEXT = re.compile(r"sessionID:\s*([A-Za-z0-9][A-Za-z0-9_-]*)")
TOOL_SUBAGENT = "subagent"


def _ms_moment(value):
    """Un `datetime` UTC de una fecha de OpenCode (milisegundos desde 1970), o `None`."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    try:
        return datetime.fromtimestamp(value / 1000.0, tz=timezone.utc)
    except (OverflowError, OSError, ValueError):
        return None


def _time_of(item, key):
    tiempos = item.get("time") if isinstance(item, dict) else None
    return _ms_moment(tiempos.get(key)) if isinstance(tiempos, dict) else None


def _oc_flatten(content):
    """El texto de un `content` de una herramienta de OpenCode: partes `text` (su texto) y `file` (su `uri`), unidas por
    saltos de línea; otra cosa, en JSON."""
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return json.dumps(content, ensure_ascii=False)
    partes = []
    for parte in content:
        if isinstance(parte, str):
            partes.append(parte)
        elif isinstance(parte, dict) and parte.get("type") == "text" and isinstance(parte.get("text"), str):
            partes.append(parte["text"])
        elif isinstance(parte, dict) and parte.get("type") == "file" and isinstance(parte.get("uri") or parte.get("name"), str):
            partes.append(parte.get("uri") or parte["name"])
        else:
            partes.append(json.dumps(parte, ensure_ascii=False))
    return "\n".join(partes)


def _oc_input(value):
    """La entrada de una herramienta como objeto: la de OpenCode es un objeto, o el texto que se lleva recibido mientras
    el modelo la escribe (`streaming`), que se lee como JSON si se puede."""
    if isinstance(value, dict):
        return value
    if isinstance(value, str) and value.strip():
        try:
            leido = json.loads(value)
        except ValueError:
            return {"input": value}
        return leido if isinstance(leido, dict) else {"input": value}
    return {}


class _OpenCodeReader:
    """Lee los mensajes de una sesión de OpenCode y da los eventos del transcript (ver `build_opencode_transcript`).

    `launched` (compartido entre las sesiones de una conversación) guarda lo que se sabe de cada subagente por la sesión
    principal: `{id de la hija: {"type", "description", "moment"}}`, de su llamada a la herramienta `subagent` y del mensaje
    `synthetic` con que avisa de que acabó."""

    def __init__(self, res, ahora, launched):
        self.res = res
        self.ahora = ahora
        self.launched = launched
        self.errors = set()  # los textos de error ya dados: el `idle` de un fallo repite el del mensaje del asistente
        self.last_moment = None  # la fecha del último mensaje de la sesión (incluido el `idle`)

    def items(self, session, source, rank):
        """Los `_Item` de la sesión: cada mensaje da sus eventos, en su orden (la fecha de un evento no va hacia atrás
        al ordenar, como en un `.jsonl` de Claude)."""
        items, visto, ultimo, maximo = [], set(), None, None
        for numero, mensaje in enumerate(session.messages):
            try:
                if not isinstance(mensaje, dict) or not isinstance(mensaje.get("type"), str):
                    raise _Skip("un mensaje que no es un objeto o no tiene type")
                identificador = mensaje.get("id")
                if isinstance(identificador, str):
                    if identificador in visto:  # el mismo mensaje dos veces
                        continue
                    visto.add(identificador)
                creado = _time_of(mensaje, "created") or ultimo or self.ahora
                if self.last_moment is None or creado > self.last_moment:
                    self.last_moment = creado
                eventos = self._events(mensaje, creado)
            except _Skip:
                self.res.skipped_lines += 1
                continue
            for sub, (momento, tipo, contenido) in enumerate(eventos):
                ultimo = momento
                maximo = momento if maximo is None or momento > maximo else maximo
                items.append(_Item(maximo, rank, numero, sub, out.iso_utc(momento), source, tipo, contenido))
            ultimo = ultimo or creado
        return items

    def _events(self, mensaje, creado):
        tipo = mensaje["type"]
        if tipo == opencode_native.TYPE_USER:
            texto = mensaje.get("text")
            if not isinstance(texto, str) and isinstance(mensaje.get("payload"), dict):
                texto = mensaje["payload"].get("text")
            return [(creado, "user_message", {"text": texto})] if isinstance(texto, str) and texto.strip() else []
        if tipo == opencode_native.TYPE_ASSISTANT:
            return self._assistant(mensaje, creado)
        if tipo == opencode_native.TYPE_IDLE:
            return self._error_events(mensaje.get("error"), creado)
        if tipo == opencode_native.TYPE_SYNTHETIC:
            self._synthetic(mensaje)
        return []  # system, skill, shell, compaction, agent-switched... y lo que no se conozca: sin evento

    def _assistant(self, mensaje, creado):
        contenido = mensaje.get("content")
        if contenido is None:
            contenido = []
        if not isinstance(contenido, list):
            raise _Skip("el contenido de un mensaje del agente no es una lista")
        modelo = opencode.model_name(mensaje.get("model"))
        eventos, cursor = [], creado
        for parte in contenido:
            if not isinstance(parte, dict):
                self.res.skipped_lines += 1
                continue
            clase = parte.get("type")
            if clase == "text":
                texto = parte.get("text")
                if isinstance(texto, str) and texto.strip():
                    eventos.append((cursor, "assistant_message", {"text": texto, "model": modelo}))
            elif clase == "reasoning":
                texto = parte.get("text")  # a veces vacío (solo el blob cifrado `native`): sin evento
                if isinstance(texto, str) and texto.strip():
                    eventos.append((_time_of(parte, "created") or cursor, "reasoning", {"text": texto}))
                cursor = _time_of(parte, "completed") or cursor
            elif clase == "tool":
                nuevos = self._tool(parte, cursor)
                if nuevos is None:
                    self.res.skipped_lines += 1
                    continue
                eventos.extend(nuevos)
                cursor = max(cursor, nuevos[-1][0])
        eventos.sort(key=lambda e: e[0])  # herramientas en paralelo: las dos llamadas y luego sus resultados, como en Claude
        eventos.extend(self._error_events(mensaje.get("error"), max(cursor, eventos[-1][0]) if eventos else cursor))
        return eventos

    def _tool(self, parte, cursor):
        """Los eventos de una parte `tool`: su `tool_call` y, si acabó, su `tool_result`. `None` si no se entiende."""
        identificador, nombre = parte.get("id"), parte.get("name")
        if not isinstance(identificador, str) or not identificador or not isinstance(nombre, str) or not nombre:
            return None
        estado = parte.get("state") if isinstance(parte.get("state"), dict) else {}
        llamada = _time_of(parte, "created") or cursor
        eventos = [(llamada, "tool_call", {"id": identificador, "name": nombre, "input": _oc_input(estado.get("input"))})]
        situacion = estado.get("status")
        if situacion not in ("completed", "error"):
            return eventos  # `streaming` o `running`: no llegó a dar resultado
        resultado = max(_time_of(parte, "completed") or _time_of(parte, "ran") or llamada, llamada)
        if situacion == "completed":
            salida, fallo = _oc_flatten(estado.get("content")), False
        else:
            error = estado.get("error")
            salida = error.get("message") if isinstance(error, dict) else error
            if not isinstance(salida, str) or not salida:
                salida = _oc_flatten(estado.get("content")) or (error.get("type") if isinstance(error, dict) else "") or ""
            fallo = True
        eventos.append((resultado, "tool_result", {"id": identificador, "is_error": fallo, "output": salida}))
        if nombre == TOOL_SUBAGENT:
            self._launched(estado, eventos[0][2]["input"], salida, llamada)
        return eventos

    def _launched(self, estado, entrada, salida, momento):
        """La llamada a la herramienta `subagent`: de ella salen el tipo y la descripción de la sesión hija (su id va en
        `state.metadata.sessionID` o en el texto del resultado)."""
        metadatos = estado.get("metadata") if isinstance(estado.get("metadata"), dict) else {}
        hijo = metadatos.get("sessionID")
        if not opencode_native.valid_session_id(hijo):
            encontrado = _CHILD_IN_TEXT.search(salida or "")
            hijo = encontrado.group(1) if encontrado else None
        if hijo:
            agente, descripcion = entrada.get("agent"), entrada.get("description")
            self.launched.setdefault(hijo, {}).update(
                type=agente if isinstance(agente, str) else None,
                description=descripcion if isinstance(descripcion, str) else None, moment=momento,
            )

    def _synthetic(self, mensaje):
        """El aviso a la principal de que un subagente acabó: da el tipo y la descripción si la llamada no los dio."""
        metadatos = mensaje.get("metadata") if isinstance(mensaje.get("metadata"), dict) else {}
        hijo = metadatos.get("childID")
        if metadatos.get("source") != "subagent" or not opencode_native.valid_session_id(hijo):
            return
        datos = self.launched.setdefault(hijo, {})
        if isinstance(metadatos.get("agent"), str):
            datos.setdefault("synthetic_type", metadatos["agent"])
        if isinstance(mensaje.get("description"), str):
            datos.setdefault("synthetic_description", mensaje["description"])

    def _error_events(self, error, momento):
        """El evento `error` del `error` de un mensaje del asistente o de un `idle` (sin repetir un texto ya dado)."""
        if isinstance(error, dict):
            texto = opencode.error_text(error)
        else:
            texto = error if isinstance(error, str) and error else None
        if not texto or texto in self.errors:
            return []
        self.errors.add(texto)
        return [(momento, "error", {"message": texto})]


def _root_session(session, by_id):
    """El id de la sesión principal de la que cuelga `session` (una hija)."""
    vistas = set()
    while session.parent and session.id not in vistas:
        vistas.add(session.id)
        if session.parent not in by_id:
            return session.parent
        session = by_id[session.parent]
    return session.id


def build_opencode_transcript(conv, *, now=None, extra_events=None):
    """Como `build_transcript`, pero con la conversación de OpenCode: `conv` es una `opencode_native.Conversation` (o `None`).

    Qué sale de cada mensaje (formas medidas con OpenCode 2.5.1, en la wiki):

    - `user` -> `user_message`; `assistant`: parte `text` -> `assistant_message` (con el `model` como `proveedor/modelo`),
      `reasoning` con texto -> `reasoning` (el blob cifrado `native` solo queda en `native/`), `tool` -> `tool_call` y, si
      acabó (`completed` o `error`), `tool_result` (`is_error` si fue `error`; `output` es su texto, o el mensaje del error),
      y su `error` (también el de un `idle`, sin repetirlo) -> `error`. La herramienta `question` es una llamada normal,
      además de los `question` y `answer` de `extra_events` (como `AskUserQuestion` con Claude).
    - `idle`, `synthetic`, `system`, `skill`, `shell`, `compaction`, `*-switched` y los tipos que no se conozcan: sin evento.
    - Una sesión hija (un subagente) lleva `source: "subagent:<id de la sesión>"` en todos sus eventos, con un
      `subagent_start` justo antes de su primer evento y un `subagent_end` justo después del último mensaje (el `idle`),
      como los subagentes de Claude. El tipo y la descripción salen de la llamada `subagent` de la principal.
    - Las herramientas que OpenCode ejecuta en paralelo (una parte `tool` tarda en acabar mientras empieza la siguiente) dan primero
      sus `tool_call` y luego sus `tool_result`, por fecha dentro de cada mensaje.
    - Se salta y se cuenta (`skipped_lines`, con un aviso): un mensaje que no es un objeto o no tiene `type`, un `assistant`
      cuyo `content` no es una lista, una parte que no es un objeto y una herramienta sin `id` o sin nombre.

    Con `conv.every_session` (`--terminal`) van todas las sesiones principales, mezcladas por fecha, cada evento lleva
    `session_id` (el de su conversación; en un subagente, el de la que lo lanzó) y `res.session_id` es el de la última.

    `tool_calls` y `subagents` cuentan también lo de los subagentes. Los eventos se ordenan por fecha y se numeran como los
    de Claude.
    """
    res = TranscriptResult()
    ahora = now if now is not None else datetime.now(timezone.utc)
    items = []
    if conv is not None:
        res.warnings.extend(conv.warnings)
    if conv is not None and conv.main is not None:
        res.session_id = conv.main.id
        launched = {}
        principales = conv.mains()
        for rango, principal in enumerate(principales):
            propios = _OpenCodeReader(res, ahora, launched).items(principal, SOURCE_MAIN, rango)
            if conv.every_session:
                for item in propios:
                    item.session = principal.id
            items.extend(propios)
        res.subagents = len(conv.children)
        por_id = {s.id: s for s in conv.sessions()}
        hijas = []
        for hija in conv.children:
            lector = _OpenCodeReader(res, ahora, launched)
            fuente = "subagent:%s" % hija.id
            hijas.append((hija, fuente, lector, lector.items(hija, fuente, 0)))
        hijas.sort(key=lambda t: (t[3][0].moment if t[3] else ahora, t[0].id))
        for rango, (hija, fuente, lector, hijos) in enumerate(hijas, start=len(principales)):
            datos = launched.get(hija.id, {})
            titulo = hija.info.get("title") if hija.info and isinstance(hija.info.get("title"), str) else None
            tipo = datos.get("type") or datos.get("synthetic_type")
            descripcion = datos.get("description") or datos.get("synthetic_description") or titulo
            grupo = _subagent_group(
                rango, hija.id, fuente, hijos, tipo, descripcion, datos.get("moment") or ahora, lector.last_moment,
            )
            if conv.every_session:  # la de la sesión principal que lo lanzó (o lanzó a quien lo lanzó)
                raiz = _root_session(hija, por_id)
                for item in grupo:
                    item.session = raiz
            items.extend(grupo)
    _add_extra_events(items, extra_events, ahora)
    _number_events(res, items, "OpenCode")
    return res


# --- escribir -----------------------------------------------------------------------------------------


def dump_events(events):
    """Los eventos como el texto del `transcript.jsonl`: una línea JSON por evento, sin escapar Unicode (salvo
    una línea con caracteres que no se pueden codificar en UTF-8, como un sustituto suelto, que va escapada)."""
    lineas = []
    for evento in events:
        linea = json.dumps(evento, ensure_ascii=False)
        try:
            linea.encode("utf-8")
        except UnicodeEncodeError:
            linea = json.dumps(evento, ensure_ascii=True)
        lineas.append(linea + "\n")
    return "".join(lineas)


def native_path(output):
    """`<output>/native/claude-projects`, donde recoge la conversación `collect.py`."""
    return os.path.join(output, out.NATIVE_DIR, collect.DEST_DIR)


def write_transcript(output, session_id=None, *, now=None, extra_events=None, every_session=False):
    """Lee `<output>/native/claude-projects/`, escribe `<output>/transcript.jsonl` (de forma atómica, vacío si
    no hay sesión) y devuelve el `TranscriptResult` (con `path`, y sin `events`: ya están en el fichero).

    Si no se puede escribir el fichero lanza `OSError`; lo demás, no.
    """
    res = build_transcript(native_path(output), session_id, now=now, extra_events=extra_events, every_session=every_session)
    path = os.path.join(output, out.TRANSCRIPT)
    out.write_text_atomic(path, dump_events(res.events))
    res.path = path
    res.events = []
    return res


def write_opencode_transcript(output, conv, *, now=None, extra_events=None):
    """Escribe `<output>/transcript.jsonl` (de forma atómica, vacío si no hay sesión) con `build_opencode_transcript(conv)` y
    devuelve el `TranscriptResult` (con `path`, y sin `events`). Si no se puede escribir el fichero lanza `OSError`."""
    res = build_opencode_transcript(conv, now=now, extra_events=extra_events)
    path = os.path.join(output, out.TRANSCRIPT)
    out.write_text_atomic(path, dump_events(res.events))
    res.path = path
    res.events = []
    return res
