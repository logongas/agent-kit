"""La conversación nativa de OpenCode: recogerla de la VM (por su API) y leerla después de `native/`.

    info = collect_native(api, ctx, session_id, hint_children=())   # con la VM y el servidor vivos; nunca lanza
    conv = load_conversation(native_dir, session_id)                # de los ficheros de native/; nunca lanza
    conv.main, conv.children, conv.warnings

    info = collect_native(api, ctx, session_id, every_session=True)  # `--terminal`: todas las sesiones de la VM
    conv = load_every_session(native_dir, session_id, info)
    conv.main, conv.others, conv.children, conv.complete             # `main` es la última conversación

Es lo que `collect.py` hace con Claude (`tar` de `~/.claude/projects`), pero con la API de `opencode serve`. Se guarda en
`<output>/native/` (el JSON tal como lo da la API, con sangría):

- `opencode-export.json`: `GET /api/experimental/session/<id>/export` de la sesión principal, `{"data": {"info": {la sesión},
  "messages": [...]}}`, en orden cronológico y con el `idle` final. Es la fuente del transcript.
- `opencode-messages.json`: `GET /api/session/<id>/message?order=asc` (todas las páginas): los mismos mensajes. Solo vale
  para el transcript si falta el export.
- Por cada sesión hija (un subagente): `opencode-export-<id>.json` y `opencode-messages-<id>.json`. **Ni el export ni los
  mensajes de la principal incluyen a los subagentes**, así que se buscan las hijas (`GET /api/session` con su `parentID`, y
  las que se vieron crear en los eventos: `hint_children`) y se recoge cada una.

Un fallo de la API (un código de error, un JSON raro) se anota en `CollectInfo.error` y se sigue con lo demás; si la API no
responde (curl no conecta, sbx falla) se deja de intentar todo (cada intento puede tardar), con un solo aviso. La recogida
**no puede tapar el estado real** de la ejecución: `Execution` anota el error junto al estado, sin cambiarlo.

Con `every_session` (`run --terminal`, donde la persona puede abrir varias con `/new` o `/fork`) no hay una sola principal:
la VM es de una sola ejecución, así que se recogen **todas** las sesiones de `GET /api/session` (principales, las que no tienen
`parentID`, e hijas). La sesión creada antes de abrir el TUI va en `opencode-export.json` y todas las demás, en
`opencode-export-<id>.json`. `load_every_session` las lee: de una copia (`/fork`) descarta los mensajes anteriores a ella,
que repiten los del original, y pone como `main` la del mensaje del asistente más reciente.

`load_conversation` lee esos ficheros: `Conversation.main` es la sesión principal (`Session` con `id`, `info`, `messages`),
`children` las hijas. Si no hay export ni mensajes de la principal, `main` es `None`. Lo que no se lee se cuenta en `warnings`.
Los id de las sesiones hijas salen de la VM, así que se comprueban (`valid_session_id`) antes de usarlos en un nombre de
fichero o en una ruta de la API.

Los números (`session_totals`, `message_tokens`, `assistant_messages`...) y la última respuesta (`final_message`) salen de aquí
para `result.json`: ver `result.opencode_metrics` y `result.build_result`.
"""

import glob
import json
import os
import re
import urllib.parse
from dataclasses import dataclass, field

from . import collect as collect_mod, opencode, output as out

# Un id de sesión de OpenCode (`ses_...`): sin separadores de ruta ni nada raro (va en nombres de fichero y en rutas de la API).
_SESSION_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$")
# Tope de páginas de mensajes o de sesiones que se piden (por si la API repitiera el cursor).
MAX_PAGES = 500

TYPE_USER, TYPE_ASSISTANT, TYPE_IDLE, TYPE_SYNTHETIC = "user", "assistant", "idle", "synthetic"
TYPE_COMPACTION = "compaction"


@dataclass
class OpenCodeCollectInfo(collect_mod.CollectInfo):
    """El `CollectInfo` de una recogida con `every_session`: lo que la API dijo de las sesiones, que los ficheros no dicen."""

    sessions: dict = field(default_factory=dict)  # id -> la sesión tal como la da `GET /api/session`
    listed: bool = False  # la lista de sesiones llegó entera: se sabe cuántas hay
    incomplete: set = field(default_factory=set)  # ids cuyos mensajes no se han podido traer enteros


def valid_session_id(value):
    return isinstance(value, str) and bool(_SESSION_ID.match(value))


def native_dir(output):
    return os.path.join(output, out.NATIVE_DIR)


def export_name(session_id=None):
    """`opencode-export.json` (la principal) o `opencode-export-<id>.json` (una hija)."""
    return out.OPENCODE_EXPORT if session_id is None else "opencode-export-%s.json" % session_id


def messages_name(session_id=None):
    return out.OPENCODE_MESSAGES if session_id is None else "opencode-messages-%s.json" % session_id


# --- recoger -----------------------------------------------------------------------------------------


class _ApiDown(Exception):
    """La API no responde (no es un código HTTP de error): no se intenta nada más."""


def _dump(data):
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def _get(call, what, problemas):
    """La `Response` de `call()` si es 2xx; si no, `None` y el motivo en `problemas`. Lanza `_ApiDown` si la API no responde."""
    try:
        resp = call()
    except opencode.OpenCodeError as e:
        raise _ApiDown(str(e)) from None
    if not resp.ok:
        problemas.append("%s: OpenCode respondió %s (%s)" % (what, resp.status, resp.error_text()))
        return None
    if resp.json is None:
        problemas.append("%s: OpenCode no dio un JSON" % what)
        return None
    return resp


def _next_cursor(resp):
    cursor = resp.json.get("cursor") if isinstance(resp.json, dict) else None
    siguiente = cursor.get("next") if isinstance(cursor, dict) else None
    return siguiente if isinstance(siguiente, (str, int)) and siguiente != "" else None


def _paged(first_call, next_call, what, problemas):
    """Todas las páginas de una lista de la API: `(elementos, ok)`. `first_call()` pide la primera y `next_call(cursor)` las
    siguientes (las sigue mientras la respuesta traiga `cursor.next`). Un fallo a mitad deja lo recogido (`ok` falso)."""
    elementos, vistos, cursor, ok = [], set(), None, True
    for _ in range(MAX_PAGES):
        resp = _get(first_call if cursor is None else (lambda: next_call(cursor)), what, problemas)
        if resp is None:
            ok = False
            break
        pagina = resp.data
        if not isinstance(pagina, list):
            problemas.append("%s: OpenCode no dio una lista" % what)
            ok = False
            break
        elementos.extend(pagina)
        cursor = _next_cursor(resp)
        if not pagina or cursor is None or cursor in vistos:  # la API da `cursor.next` también en la última página
            break
        vistos.add(cursor)
    return elementos, ok


def _dedupe_by_id(items):
    vistos, resultado = set(), []
    for item in items:
        identificador = item.get("id") if isinstance(item, dict) else None
        if isinstance(identificador, str):
            if identificador in vistos:
                continue
            vistos.add(identificador)
        resultado.append(item)
    return resultado


def _collect_session(api, dest, session_id, suffix_id, problemas, info, nombre=None):
    """Recoge el export y los mensajes de una sesión a `dest`. `suffix_id` es `None` para la principal. Devuelve si
    tiene todos sus mensajes (por el export o por los mensajes). Lanza `_ApiDown`."""
    nombre = nombre or ("la sesión principal" if suffix_id is None else "la sesión hija %s" % session_id)
    entera = False
    resp = _get(lambda: api.export(session_id), "No se recogió el export de %s" % nombre, problemas)
    if resp is not None:
        datos = resp.data
        if isinstance(datos, dict) and isinstance(datos.get("messages"), list):
            out.write_text_atomic(os.path.join(dest, export_name(suffix_id)), _dump(resp.json))
            info.files += 1
            entera = True
        else:
            problemas.append("El export de %s no tiene mensajes" % nombre)
    mensajes, ok = _paged(
        lambda: api.messages(session_id), lambda cursor: api.messages(session_id, cursor),
        "No se recogieron los mensajes de %s" % nombre, problemas,
    )
    if mensajes or ok:
        out.write_text_atomic(os.path.join(dest, messages_name(suffix_id)), _dump({"data": _dedupe_by_id(mensajes)}))
        info.files += 1
    return entera or ok


def find_children(api, session_id, hint_children, problemas):
    """Los id de las sesiones hijas de `session_id` (en cualquier nivel): las de `GET /api/session` con `parentID` y las que
    se vieron crear (`hint_children`). Sin duplicados y sin los id raros. Lanza `_ApiDown`."""
    hijas = {}
    sesiones, _ = _paged(api.sessions, api.sessions, "No se pudo listar las sesiones de OpenCode", problemas)
    padres = {}
    for s in sesiones:
        if isinstance(s, dict) and valid_session_id(s.get("id")) and valid_session_id(s.get("parentID")):
            padres[s["id"]] = s["parentID"]
    crecido = True
    conocidos = {session_id}
    while crecido:
        crecido = False
        for hijo, padre in padres.items():
            if padre in conocidos and hijo not in conocidos:
                conocidos.add(hijo)
                hijas[hijo] = None
                crecido = True
    for identificador in hint_children or ():
        if valid_session_id(identificador) and identificador != session_id:
            hijas.setdefault(identificador, None)
    return sorted(hijas)


def _collect_every_session(api, dest, session_id, problemas, info):
    """Recoge todas las sesiones de `GET /api/session` y la `session_id` (la creada antes de abrir el TUI), que va en
    `opencode-export.json`. Lanza `_ApiDown`."""
    info.incomplete.add(session_id)
    sesiones, info.listed = _paged(api.sessions, api.sessions, "No se pudo listar las sesiones de OpenCode", problemas)
    for s in sesiones:
        if isinstance(s, dict) and valid_session_id(s.get("id")):
            info.sessions[s["id"]] = s
        else:
            info.listed = False
            problemas.append("Una sesión de OpenCode no tiene un id que valga")
    info.incomplete.update(info.sessions)
    for identificador in [session_id] + sorted(i for i in info.sessions if i != session_id):
        padre = info.sessions.get(identificador, {}).get("parentID")
        nombre = "la sesión %s%s" % ("hija " if padre else "", identificador)
        sufijo = None if identificador == session_id else identificador
        if _collect_session(api, dest, identificador, sufijo, problemas, info, nombre):
            info.incomplete.discard(identificador)


def collect_native(api, ctx, session_id, *, hint_children=(), every_session=False):
    """Trae a `native/` el export y los mensajes de la sesión principal y de sus hijas. **Nunca lanza**: devuelve un
    `collect.CollectInfo` con `error` (texto para `result.json`) si algo falla. Hay que llamarlo con el servidor vivo.

    `api`: el `opencode.Api` del runner; `session_id`: la sesión principal; `hint_children`: los id de hijas que se vieron
    crear en los eventos (por si `GET /api/session` no las listara). Con `every_session` se recogen todas las sesiones
    del servidor (ver el docstring del módulo) y devuelve un `OpenCodeCollectInfo`."""
    dest = native_dir(ctx.output)
    info = (OpenCodeCollectInfo if every_session else collect_mod.CollectInfo)(dest=dest)
    problemas = []
    try:
        os.makedirs(dest, exist_ok=True)
        if not valid_session_id(session_id):
            problemas.append("La sesión principal tiene un id que no vale: %r" % (session_id,))
        elif every_session:
            _collect_every_session(api, dest, session_id, problemas, info)
        else:
            _collect_session(api, dest, session_id, None, problemas, info)
            for hija in find_children(api, session_id, hint_children, problemas):
                _collect_session(api, dest, hija, hija, problemas, info)
    except _ApiDown as e:
        problemas.append("OpenCode no responde: %s" % e)
    except Exception as e:  # la recogida no puede tapar el estado real de la ejecución
        problemas.append("%s: %s" % (type(e).__name__, e))
    if problemas:
        info.error = "Conversación de OpenCode recogida a medias: %s." % "; ".join(p.rstrip(".") for p in problemas)
        if info.files == 0:
            info.error = "No se recogió la conversación de OpenCode: %s." % "; ".join(p.rstrip(".") for p in problemas)
    return info


# --- leer --------------------------------------------------------------------------------------------


class Session:
    """Una sesión de OpenCode leída de `native/`: su `id`, su `info` (la sesión, con `cost`, `tokens`... o `None` si solo hay
    mensajes), sus `messages` (dicts, en orden) y `parent` (el `parentID`, `None` en la principal)."""

    def __init__(self, id, info, messages, parent=None):
        self.id = id
        self.info = info if isinstance(info, dict) else None
        self.messages = messages
        self.parent = parent

    def assistants(self):
        return assistant_messages(self.messages)


class Conversation:
    """Lo que hay en `native/`: la sesión principal (`main`, o `None` si no se pudo leer), sus hijas (`children`, por id) y
    los avisos de lo que no se pudo leer (`warnings`).

    Con `every_session` (`load_every_session`) `main` es la última conversación y `others`, las demás principales;
    `complete` dice si están todas las sesiones de la ejecución con todos sus mensajes, y `listed`, si al menos se sabe
    cuántas hay (y lo que la API dice que ha gastado cada una)."""

    def __init__(self, main=None, children=None, warnings=None):
        self.main = main
        self.others = []
        self.children = children if children is not None else []
        self.warnings = warnings if warnings is not None else []
        self.every_session = False
        self.listed = True
        self.complete = True

    def mains(self):
        """Las sesiones principales; la última, al final."""
        return list(self.others) + ([self.main] if self.main is not None else [])

    def sessions(self):
        return self.mains() + list(self.children)


def _read_json(path, warnings):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as e:
        warnings.append("No se pudo leer %s: %s." % (os.path.basename(path), getattr(e, "strerror", None) or e))
        return None


def _read_session(directory, session_id, suffix_id, warnings):
    """La `Session` de `opencode-export[-id].json` o, si no vale, de `opencode-messages[-id].json`; `None` si no hay."""
    exportada = _read_json(os.path.join(directory, export_name(suffix_id)), warnings)
    datos = exportada.get("data") if isinstance(exportada, dict) and "data" in exportada else exportada
    if isinstance(datos, dict) and isinstance(datos.get("messages"), list):
        info = datos.get("info") if isinstance(datos.get("info"), dict) else None
        identificador = session_id or (info or {}).get("id")
        return Session(identificador, info, datos["messages"], (info or {}).get("parentID"))
    elif exportada is not None:
        warnings.append("%s no tiene la forma de un export." % export_name(suffix_id))
    mensajes = _read_json(os.path.join(directory, messages_name(suffix_id)), warnings)
    lista = mensajes.get("data") if isinstance(mensajes, dict) else mensajes
    if isinstance(lista, list):
        return Session(session_id, None, lista)
    elif mensajes is not None:
        warnings.append("%s no tiene una lista de mensajes." % messages_name(suffix_id))
    return None


def load_conversation(native, session_id=None):
    """La `Conversation` de la carpeta `native/` (la de `opencode-export*.json` y `opencode-messages*.json`). No lanza."""
    warnings = []
    conv = Conversation(warnings=warnings)
    try:
        conv.main = _read_session(native, session_id, None, warnings)
        if conv.main is None:
            return conv
        ids = set()
        for ruta in glob.glob(os.path.join(glob.escape(native), "opencode-export-*.json")):
            ids.add(os.path.basename(ruta)[len("opencode-export-"):-len(".json")])
        for ruta in glob.glob(os.path.join(glob.escape(native), "opencode-messages-*.json")):
            ids.add(os.path.basename(ruta)[len("opencode-messages-"):-len(".json")])
        for identificador in sorted(i for i in ids if valid_session_id(i) and i != conv.main.id):
            hija = _read_session(native, identificador, identificador, warnings)
            if hija is not None:
                hija.parent = hija.parent or conv.main.id
                conv.children.append(hija)
    except Exception as e:  # una conversación rara no tumba la ejecución
        warnings.append("No se pudo leer la conversación de OpenCode: %s: %s." % (type(e).__name__, e))
    return conv


def created_ms(item):
    """El `time.created` (milisegundos) de una sesión o de un mensaje, o `None`."""
    tiempos = item.get("time") if isinstance(item, dict) else None
    creado = tiempos.get("created") if isinstance(tiempos, dict) else None
    return creado if isinstance(creado, (int, float)) and not isinstance(creado, bool) else None


def _without_copied(session, listed):
    """Los mensajes propios de `session`: los de una copia (`/fork`) repiten los del original, con su fecha, sus `tokens`
    y su `cost`, y se reconocen porque son anteriores a la copia."""
    if not (listed.get("fork") or (session.info or {}).get("fork")):
        return session.messages
    desde = created_ms(listed) or created_ms(session.info)
    if desde is None:
        return session.messages
    return [m for m in session.messages if created_ms(m) is None or created_ms(m) >= desde]


def _recency(session, initial_id):
    """La clave para saber cuál es la última conversación: la del mensaje del asistente más reciente; sin ninguno, la del
    último mensaje y, sin mensajes, la creada antes de abrir el TUI."""
    return (
        max((created_ms(m) or 0 for m in session.assistants()), default=0),
        max((created_ms(m) or 0 for m in session.messages if isinstance(m, dict)), default=0),
        session.id == initial_id,
        created_ms(session.info) or 0,
    )


def load_every_session(native, initial_id, info):
    """La `Conversation` con todas las sesiones de una recogida con `every_session` (`info`, su `OpenCodeCollectInfo`).
    `initial_id` es la creada antes de abrir el TUI. Sin ninguna sesión leída de `native/`, `main` es `None`. No lanza."""
    warnings = []
    conv = Conversation(warnings=warnings)
    conv.every_session = True
    conv.listed = info.listed
    conv.complete = info.listed and not info.incomplete
    try:
        sesiones, leidas = [], False
        for identificador in sorted(set(info.sessions) | ({initial_id} if valid_session_id(initial_id) else set())):
            sufijo = None if identificador == initial_id else identificador
            sesion = _read_session(native, identificador, sufijo, warnings)
            listada = info.sessions.get(identificador, {})
            if sesion is None:
                conv.complete = False
                if not listada:
                    continue
                sesion = Session(identificador, None, [])  # lo que gastó se sabe por la lista
            else:
                leidas = True
            sesion.info = sesion.info or listada or None
            sesion.parent = sesion.parent or listada.get("parentID")
            sesion.messages = _without_copied(sesion, listada)
            sesiones.append(sesion)
        if not leidas:
            return conv
        principales = sorted((s for s in sesiones if not s.parent), key=lambda s: _recency(s, initial_id))
        if principales:
            conv.main, conv.others = principales[-1], principales[:-1]
            conv.children = [s for s in sesiones if s.parent]
    except Exception as e:  # una conversación rara no tumba la ejecución
        conv.complete = conv.listed = False
        warnings.append("No se pudo leer la conversación de OpenCode: %s: %s." % (type(e).__name__, e))
    return conv


# --- los números de una conversación ------------------------------------------------------------------


def add_number(total, value):
    """La suma que ignora lo que no es un número (`None` si no se ha sumado nada)."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return total
    return value if total is None else total + value


def assistant_messages(messages):
    return [m for m in messages if isinstance(m, dict) and m.get("type") == TYPE_ASSISTANT]


def add_tokens(total, tokens):
    """`total` (un dict `tokens` del contrato, o `None`) más `tokens` (otro, o `None`), campo a campo."""
    if tokens is None:
        return total
    total = total or {"input": None, "output": None, "cache_read": None, "cache_write": None, "reasoning": None}
    return {k: add_number(total[k], tokens.get(k)) for k in total}


def message_tokens(message):
    """`tokens` del contrato de un mensaje del asistente (su `tokens` tiene la forma del de la sesión), o `None`."""
    return opencode.session_tokens(message)


def message_cost(message):
    return opencode.session_cost(message)


def message_api_ms(message):
    """Lo que tardó un mensaje del asistente (`streamed - created`; si falta `streamed`, `completed - created`), o `None`."""
    tiempos = message.get("time") if isinstance(message.get("time"), dict) else {}
    creado = tiempos.get("created")
    fin = tiempos.get("streamed") if isinstance(tiempos.get("streamed"), (int, float)) else tiempos.get("completed")
    if isinstance(creado, bool) or isinstance(fin, bool) or not isinstance(creado, (int, float)) or not isinstance(fin, (int, float)):
        return None
    return int(fin - creado) if fin >= creado else None


def session_totals(session, fallback=None):
    """`(tokens, coste)` de una `Session`: los de su `info` (o `fallback`, un dict de sesión de la API, si no la hay) y, si
    no tiene números, la suma de sus mensajes del asistente."""
    info = session.info or fallback
    tokens, coste = opencode.session_tokens(info), opencode.session_cost(info)
    if tokens is None:
        for m in session.assistants():
            tokens = add_tokens(tokens, message_tokens(m))
    if coste is None:
        for m in session.assistants():
            coste = add_number(coste, message_cost(m))
    return tokens, coste


def final_message(session):
    """El último texto del agente en la sesión (el último `content[text]` del último mensaje con texto), o `None`."""
    for m in reversed(assistant_messages(session.messages)):
        textos = [p["text"] for p in (m.get("content") or []) if isinstance(p, dict) and p.get("type") == "text"
                  and isinstance(p.get("text"), str) and p["text"].strip()] if isinstance(m.get("content"), list) else []
        if textos:
            return textos[-1]
    return None


def last_error(session):
    """El `error` más reciente de la sesión: el de su último `idle` (el que dice por qué falló) o, si no hay `idle`, el del
    último mensaje del asistente que lo tenga; `None` si no hay."""
    mensajes = [m for m in session.messages if isinstance(m, dict)]
    idles = [m for m in mensajes if m.get("type") == TYPE_IDLE]
    if idles:
        error = idles[-1].get("error")
        return error if isinstance(error, dict) else None
    for m in reversed(mensajes):
        if m.get("type") == TYPE_ASSISTANT and isinstance(m.get("error"), dict):
            return m["error"]
    return None
