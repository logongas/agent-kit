"""OpenCode: cómo se lanza (`opencode serve` dentro de la VM), cómo se le habla (su API HTTP) y cómo se lee lo que escribe.

A diferencia de Claude, OpenCode no se lanza por stdin/stdout. Se lanza su servidor dentro de la VM y desde el host se
habla con él **por `sbx exec <n> curl --noproxy '*' ...`**, sin publicar puertos (investigado con OpenCode 2.5.1 y sbx 0.55;
los detalles, en la wiki):

- **El servidor va en primer plano en un `sbx exec` largo**: `env -u GH_TOKEN AGENT_KIT_SITIO=sandbox OPENCODE_CONFIG_CONTENT=...
  OPENCODE_SERVER_PASSWORD=... [timeout <s>] opencode serve --hostname 127.0.0.1 --port 4096` (`build_serve_argv`). Un `nohup ... &` no vale: sbx
  **para la VM 30 s después de que se desconecte la última sesión `sbx exec`** y se llevaría el servidor por delante.
- `OPENCODE_CONFIG_CONTENT` (los permisos en `allow`) no lo pone el kit en `sbx exec` (solo en `sbx run`): se pone aquí. Y la
  sesión también se crea con `permissions` en `allow` (`session_body`). La contraseña (`OPENCODE_SERVER_PASSWORD`, usuario
  `opencode`, autenticación básica) la genera `opencode_runner.py` y **no se guarda en ningún fichero ni en el progreso**
  (`Api.scrub` la quita de los mensajes de error).
- Cada petición es un `sbx exec` de `curl` (`curl_argv`, cuerpo JSON por stdin): ~0,45 s cada una. Las respuestas vienen
  envueltas en `{"data": ...}`.
- Los eventos en vivo son otro `sbx exec` largo con `curl -N` a `/api/event` (`sse_argv`, con `timeout` dentro): líneas
  `data: {json}` (`parse_sse_line`). Si se corta, se vuelve a conectar (no reenvía lo perdido).

- Al acabar, la conversación se recoge con `Api.export`, `Api.messages` y `Api.sessions` (las hijas son los subagentes): ver
  `opencode_native.py`. La página siguiente de los mensajes se pide solo con `cursor` (con `order` a la vez da 400).

Este módulo **no lanza procesos propios**: es el cliente de la API (`Api`, un `sbx exec_capture` por petición), funciones para
construir órdenes y leer respuestas, y el `ProgressFormatter` de los eventos. El vigilante es `opencode_runner.py`.
"""

import json
import re
import subprocess
import urllib.parse
from dataclasses import dataclass
from typing import Any, Optional

from . import claude, questions as questions_mod, sbx
from .vm import agent_argv

PORT = 4096
HOST = "127.0.0.1"
BASE_URL = "http://%s:%d" % (HOST, PORT)
USER = "opencode"

# Los permisos del servidor: todo permitido (si no, un `read` de `*.env` se queda esperando un permiso que nadie da).
CONFIG_CONTENT = '{"permission":{"*":"allow"}}'
SESSION_PERMISSIONS = [{"action": "*", "resource": "*", "effect": "allow"}]

# Cuánto tarda una petición como mucho (el `--max-time` de curl y el límite del host).
REQUEST_TIMEOUT_S = 60
# Cuánto se espera al export, a los mensajes y a la lista de sesiones (pueden ser megas).
EXPORT_TIMEOUT_S = 120
# Margen entre lo que espera el host a un `sbx exec` de curl y el `--max-time` de curl dentro.
EXEC_MARGIN_S = 30
# Cuánto vive cada conexión del `curl -N` de los eventos antes de volver a conectar (el `timeout` de dentro).
SSE_CONNECTION_S = 3600

# Los tipos de evento que se usan.
EVENT_CONNECTED = "server.connected"
EVENT_CREATED = "session.created"
EVENT_RENAMED = "session.renamed"
EVENT_TOOL_STARTED = "session.tool.input.started"
EVENT_TOOL_CALLED = "session.tool.called"
EVENT_TEXT_ENDED = "session.text.ended"
EVENT_EXEC_FAILED = "session.execution.failed"
EVENT_RETRY = "session.retry.scheduled"
EVENT_FORM_CREATED = "form.created"

# Los resultados de una sesión (`outcome` de la sesión y del mensaje `idle`).
SUCCEEDED, FAILED, INTERRUPTED = "succeeded", "failed", "interrupted"

# Los `error.type` de OpenCode que son una cuota agotada (visto en el binario de 2.5.1; no se pudo provocar). El resto
# (`provider.auth`, `provider.no-route`, `provider.rate-limit`, `aborted`, `tool.execution`...) es un fallo normal.
QUOTA_ERROR_TYPES = frozenset({
    "provider.free-limit", "provider.go-limit", "provider.budget-limit", "provider.model-budget-limit", "provider.quota",
    "provider.chatgpt-limit", "provider.chatgpt-workspace-limit",
})
# Un error con `status` 429 de un tipo que no es de cuota solo lo es si su texto lo dice (un 429 suele ser un `rate-limit`).
QUOTA_TEXT = re.compile(r"quota|billing|\bcredits?\b|credit_?limit|usage limit|insufficient", re.IGNORECASE)
STATUS_PAYMENT_REQUIRED = 402

# `kind` de un form que es una pregunta del agente.
FORM_KIND_QUESTION = "question"
# `type` de un campo de un form de pregunta con selección múltiple (su respuesta es un array de strings).
FIELD_MULTISELECT = "multiselect"
# La herramienta del agente con la que pregunta (`session.tool.called`).
TOOL_QUESTION = "question"
# Los códigos con los que la API dice «esto no existe aquí» (la API de forms no está).
UNSUPPORTED_STATUS = (404, 405, 501)


class OpenCodeError(sbx.SbxError):
    """No se ha podido hablar con OpenCode (la petición falló, el servidor no responde o no se entiende).

    Es una `SbxError`: acaba en `infra_error` (5). `status` es el código HTTP si lo hubo.
    """

    def __init__(self, message, *, status=None, **kw):
        super().__init__(message, **kw)
        self.status = status


class ConnectionRefused(OpenCodeError):
    """El servidor todavía no escucha (curl 6 o 7)."""


# --- lanzar ------------------------------------------------------------------------------------


def build_serve_argv(password, timeout_s=None):
    """La orden que se lanza dentro de la VM, en un `sbx exec` largo: el servidor de OpenCode en primer plano.

    `env -u GH_TOKEN AGENT_KIT_SITIO=sandbox OPENCODE_CONFIG_CONTENT=... OPENCODE_SERVER_PASSWORD=... [timeout <s>]
    opencode serve --hostname 127.0.0.1 --port 4096`. Las órdenes del agente las lanza este servidor, también con
    `--terminal`: por eso `AGENT_KIT_SITIO` va aquí y no en el TUI. `timeout_s` (entero > 0) es el
    colchón de dentro de la VM, mucho mayor que el `--timeout` de quien lanza (que vigila el host); sin él, no hay límite
    dentro.
    """
    argv = ["opencode", "serve", "--hostname", HOST, "--port", str(PORT)]
    if timeout_s:
        argv = ["timeout", str(int(timeout_s))] + argv
    argv = ["OPENCODE_CONFIG_CONTENT=" + CONFIG_CONTENT, "OPENCODE_SERVER_PASSWORD=" + password] + argv
    return agent_argv(argv)


def curl_argv(method, path, password, *, body=False, max_time=REQUEST_TIMEOUT_S):
    """El `curl` de una petición: `curl -sS --noproxy '*' -u opencode:<pw> -X <método> [--data-binary @-] <url>`.

    Con `body`, el cuerpo JSON va por stdin. La salida es el cuerpo, un salto de línea y el código HTTP (`-w`).
    """
    argv = ["curl", "-sS", "--noproxy", "*", "-u", "%s:%s" % (USER, password), "--max-time", str(int(max_time)),
            "-X", method, "-w", "\n%{http_code}"]
    if body:
        argv += ["-H", "content-type: application/json", "--data-binary", "@-"]
    argv.append(BASE_URL + path)
    return argv


def sse_argv(password, timeout_s=SSE_CONNECTION_S):
    """El `curl -N` de los eventos (`GET /api/event`), con `timeout` dentro: matar `sbx exec` en el host no mata el `curl`."""
    return ["timeout", str(int(timeout_s)), "curl", "-sS", "-N", "--noproxy", "*", "-u", "%s:%s" % (USER, password),
            BASE_URL + "/api/event"]


def split_model(model):
    """`(providerID, id)` de `--model proveedor/modelo`, partido en el PRIMER «/» (`openrouter/openai/gpt` ->
    `openrouter`, `openai/gpt`). `ValueError` si no tiene la forma (`prepare.py` ya lo comprueba)."""
    proveedor, barra, modelo = str(model).strip().partition("/")
    if not barra or not proveedor.strip() or not modelo.strip():
        raise ValueError("el modelo de OpenCode tiene que ser «proveedor/modelo»: %r" % (model,))
    return proveedor.strip(), modelo.strip()


def session_body(project, model=None):
    """El cuerpo de `POST /api/session`: la carpeta del proyecto, los permisos en `allow` y, si se dio `--model`, el
    modelo partido en `providerID` e `id`. Sin modelo, OpenCode usa el suyo por defecto al mandar el prompt."""
    body = {"location": {"directory": project}, "permissions": [dict(p) for p in SESSION_PERMISSIONS]}
    if model:
        proveedor, modelo = split_model(model)
        body["model"] = {"id": modelo, "providerID": proveedor}
    return body


def prompt_body(text):
    """El cuerpo de `POST /api/session/<id>/prompt`."""
    return {"text": text}


def parse_version(text):
    """El número de una salida de `opencode --version` (`opencode v2.5.1` -> `2.5.1`), o `None`."""
    partes = (text or "").split()
    if not partes:
        return None
    ultimo = partes[-1]
    return ultimo[1:] if ultimo[:1] in ("v", "V") and ultimo[1:2].isdigit() else ultimo


# --- el cliente de la API ----------------------------------------------------------------------


@dataclass
class Response:
    """Una respuesta de la API: el código HTTP, el cuerpo en texto y, si es JSON, ya leído (`json`)."""

    status: int
    body: str
    json: Any = None

    @property
    def ok(self):
        return 200 <= self.status < 300

    @property
    def data(self):
        """El contenido de `{"data": ...}` (o el JSON entero si no viene envuelto)."""
        if isinstance(self.json, dict) and "data" in self.json:
            return self.json["data"]
        return self.json

    def error_text(self):
        """`_tag: message` de un error de OpenCode (`{"_tag": "...Error", "message": "..."}`), o el cuerpo."""
        if isinstance(self.json, dict):
            etiqueta, mensaje = self.json.get("_tag"), self.json.get("message")
            texto = ": ".join(str(x) for x in (etiqueta, mensaje) if x)
            if texto:
                return texto
        return " ".join(self.body.split())[:200]


class Api:
    """El cliente de la API de OpenCode de una VM: cada petición es un `sbx exec <n> curl ...`.

        api = Api("agent-sandbox-x-1a2b3c", password)
        sesion = api.create_session(project, model).data
        api.post("/api/session/%s/prompt" % sesion["id"], prompt_body("hola"))

    - `request` lanza `OpenCodeError` si el servidor no responde (curl no conecta) o sbx falla; un código HTTP de error
      **no** lanza (se mira `Response.ok`): quien llama decide.
    - `ConnectionRefused` (subclase) es «todavía no escucha»: `wait_healthy` la reintenta.
    - La contraseña va en la orden (en el `ps` del host, mientras dura la petición): es la de un servidor de una VM
      desechable. No se escribe en ningún fichero y `scrub` la quita de los mensajes de error.
    """

    def __init__(self, sandbox, password, *, timeout_s=REQUEST_TIMEOUT_S):
        self.sandbox = sandbox
        self.password = password
        self.timeout_s = timeout_s

    def scrub(self, text):
        """`text` sin la contraseña (la sustituye por `***`)."""
        return str(text).replace(self.password, "***") if self.password else str(text)

    def request(self, method, path, body=None, *, timeout_s=None):
        limite = timeout_s or self.timeout_s
        argv = curl_argv(method, path, self.password, body=body is not None, max_time=limite)
        stdin = json.dumps(body, ensure_ascii=False) if body is not None else None
        try:
            proc = sbx.exec_capture(self.sandbox, argv, stdin=stdin, timeout=limite + EXEC_MARGIN_S)
        except sbx.SbxError as e:
            raise OpenCodeError(self.scrub(e)) from None
        if proc.returncode != 0:
            detalle = " ".join((proc.stderr or "").split())
            mensaje = "curl %s %s ha fallado con el código %s%s" % (
                method, path, proc.returncode, ": " + detalle if detalle else "")
            clase = ConnectionRefused if proc.returncode in (6, 7) else OpenCodeError
            raise clase(self.scrub(mensaje))
        cuerpo, _, codigo = (proc.stdout or "").rpartition("\n")
        try:
            estado = int(codigo.strip())
        except ValueError:
            raise OpenCodeError(self.scrub("%s %s: respuesta sin código HTTP: %r" % (method, path, (proc.stdout or "")[:100])))
        datos = None
        if cuerpo.strip():
            try:
                datos = json.loads(cuerpo)
            except ValueError:
                datos = None
        return Response(status=estado, body=cuerpo, json=datos)

    def get(self, path, **kw):
        return self.request("GET", path, **kw)

    def post(self, path, body=None, **kw):
        return self.request("POST", path, body, **kw)

    def expect(self, response, what):
        """`response` si es 2xx; si no, `OpenCodeError` con el error de OpenCode."""
        if not response.ok:
            raise OpenCodeError(
                self.scrub("%s: OpenCode respondió %s (%s)" % (what, response.status, response.error_text())),
                status=response.status,
            )
        return response

    # --- lo que se usa ---

    def info(self, **kw):
        """`GET /api/info` (la versión...). Es la comprobación de que el servidor responde y acepta la contraseña."""
        return self.get("/api/info", **kw)

    def create_session(self, project, model=None):
        return self.expect(self.post("/api/session", session_body(project, model)), "crear la sesión")

    def send_prompt(self, session_id, text):
        return self.expect(self.post("/api/session/%s/prompt" % session_id, prompt_body(text)), "mandar el prompt")

    def session(self, session_id):
        """`GET /api/session/<id>`: el dict de la sesión (`outcome`, `time`, `cost`, `tokens`...)."""
        return self.expect(self.get("/api/session/%s" % session_id), "leer la sesión").data

    def export(self, session_id):
        """`GET /api/experimental/session/<id>/export`: `{"data": {"info": {...la sesión...}, "messages": [...]}}`, la
        conversación entera en orden cronológico (incluye el `idle` final). Es la respuesta tal cual (no lanza por un código
        HTTP de error). **No incluye a las sesiones hijas** (subagentes): cada una se exporta con su id."""
        return self.get("/api/experimental/session/%s/export" % session_id, timeout_s=EXPORT_TIMEOUT_S)

    def messages(self, session_id, cursor=None):
        """`GET /api/session/<id>/message?order=asc`: la primera página de mensajes, del más viejo al más nuevo (por defecto
        la API los da del más nuevo al más viejo). La respuesta tal cual; trae `cursor.next` para la siguiente página, que se
        pide **solo con `?cursor=`** (con `order` a la vez da 400 `InvalidCursorError`: el cursor ya lleva el orden)."""
        if cursor:
            path = "/api/session/%s/message?cursor=%s" % (session_id, urllib.parse.quote(str(cursor), safe=""))
        else:
            path = "/api/session/%s/message?order=asc" % session_id
        return self.get(path, timeout_s=EXPORT_TIMEOUT_S)

    def sessions(self, cursor=None):
        """`GET /api/session`: todas las sesiones (cada una con su `parentID` si es una hija). La respuesta tal cual."""
        path = "/api/session"
        if cursor:
            path += "?cursor=" + urllib.parse.quote(str(cursor), safe="")
        return self.get(path, timeout_s=EXPORT_TIMEOUT_S)

    def active(self):
        """`GET /api/session/active`: `{sessionID: {"type": "running"}}` de las sesiones con trabajo (incluye hijas)."""
        datos = self.expect(self.get("/api/session/active"), "leer las sesiones activas").data
        return datos if isinstance(datos, dict) else {}

    def pending_forms(self):
        """`GET /api/form`: los forms pendientes de todas las sesiones (lista de dicts)."""
        datos = self.expect(self.get("/api/form"), "leer los forms pendientes").data
        return [f for f in datos if isinstance(f, dict)] if isinstance(datos, list) else []

    def interrupt(self, session_id):
        """`POST /api/session/<id>/interrupt`: para el turno en curso (`{"interrupted": true}`)."""
        return self.post("/api/session/%s/interrupt" % session_id)

    def reply_form(self, session_id, form_id, answer):
        """`POST /api/session/<id>/form/<formID>/reply` con `{"answer": {"q0": ...}}` (204 sin cuerpo). No lanza por un
        código HTTP de error (se mira `Response.status`: 409 es que ya estaba contestado)."""
        return self.post("/api/session/%s/form/%s/reply" % (session_id, form_id), {"answer": answer})

    def cancel_form(self, session_id, form_id):
        """`DELETE /api/session/<id>/form/<formID>`: cancela el form. **Termina el turno entero** del agente (`interrupted`):
        solo es el último recurso para no dejarlo esperando para siempre."""
        return self.request("DELETE", "/api/session/%s/form/%s" % (session_id, form_id))


# --- las preguntas (forms) ---------------------------------------------------------------------------


@dataclass
class FormRef:
    """Un form de pregunta de OpenCode, lo que hace falta para contestarlo: de qué sesión es (`session_id`), su `form_id`,
    la clave de cada campo (`keys`, `q0`, `q1`...), cuáles son de selección múltiple (`multi`, en el mismo orden) y las
    preguntas ya traducidas al contrato (`questions`)."""

    session_id: str
    form_id: str
    keys: list
    multi: list
    questions: list


def parse_form(form):
    """`(entrada, FormRef)` de un form de pregunta de OpenCode (`metadata.kind == "question"`).

    `entrada` tiene la forma de la entrada de `AskUserQuestion` (`{"questions": [...]}`, lo que espera `questions.write_question`):
    cada campo `qN` es una pregunta, con `description` -> `question`, `title` -> `header`, `type == "multiselect"` ->
    `multiSelect` y `options[].label/description` tal cual (si una opción no tiene `label`, su `value`). `custom` es siempre
    `true` en OpenCode, así que se puede contestar con texto libre. Los campos sin clave se saltan. Sin campos, `questions`
    queda vacío (y `write_question` lo rechaza).
    """
    keys, multi, preguntas = [], [], []
    for campo in form.get("fields") or []:
        if not isinstance(campo, dict) or not campo.get("key"):
            continue
        opciones = []
        for o in campo.get("options") or []:
            if not isinstance(o, dict):
                continue
            etiqueta = o.get("label") or o.get("value")
            if isinstance(etiqueta, str) and etiqueta:
                opciones.append({"label": etiqueta, "description": str(o.get("description") or "")})
        titulo = str(campo.get("title") or "")
        texto = campo.get("description") if isinstance(campo.get("description"), str) and campo["description"].strip() else titulo
        keys.append(str(campo["key"]))
        multi.append(campo.get("type") == FIELD_MULTISELECT)
        preguntas.append({"question": texto or str(campo["key"]), "header": titulo, "multiSelect": multi[-1], "options": opciones})
    ref = FormRef(str(form.get("sessionID") or ""), str(form.get("id") or ""), keys, multi, preguntas)
    return {"questions": preguntas}, ref


def tool_questions(tool_input):
    """Las preguntas del contrato desde la entrada de la herramienta `question` de OpenCode (`session.tool.called`:
    `{"questions": [{"question", "header", "options": [{label, description}], "multiple"?}]}`), o `[]` si no vale."""
    lista = tool_input.get("questions") if isinstance(tool_input, dict) else None
    if not isinstance(lista, list):
        return []
    adaptadas = [dict(q, multiSelect=bool(q.get("multiple"))) if isinstance(q, dict) else q for q in lista]
    try:
        return questions_mod.normalize_questions({"questions": adaptadas})
    except questions_mod.InvalidQuestion:
        return []


def _free_text(entry):
    """Las partes de la respuesta a una pregunta: las etiquetas elegidas y, si hay, el texto libre (sin espacios sobrantes)."""
    partes = [p for p in (entry.get("selected") or []) if isinstance(p, str) and p]
    texto = entry.get("text")
    if isinstance(texto, str) and texto.strip():
        partes.append(texto.strip())
    return partes


def form_answer(ref, answer):
    """El `answer` de `POST .../form/<id>/reply` (`{"q0": ...}`) desde una respuesta normalizada del contrato.

    Por campo, según su `type` (la API de OpenCode lo exige): selección única, un string (la etiqueta elegida o el texto
    libre; si hay las dos cosas, `<etiqueta>, <texto>`); selección múltiple, un **array** de strings (las etiquetas elegidas
    y el texto libre, si hay; un string suelto da 400). Con `wait_expired` (o si falta la entrada de un campo), el texto de
    «decide tú» (`claude.WAIT_EXPIRED_MESSAGE`) como respuesta libre de cada campo (en los múltiples, `[texto]`).
    """
    entradas = answer.get("answers") or []
    caducada = answer.get("answered_by") == questions_mod.WAIT_EXPIRED
    respuesta = {}
    for n, clave in enumerate(ref.keys):
        partes = [] if caducada or n >= len(entradas) else _free_text(entradas[n])
        if not partes:
            partes = [claude.WAIT_EXPIRED_MESSAGE]
        respuesta[clave] = partes if ref.multi[n] else ", ".join(partes)
    return respuesta


def form_decide_answer(ref):
    """La respuesta de «decide tú» a un form (la de `wait_expired`): el texto del contrato como respuesta libre de cada campo."""
    return form_answer(ref, {"answered_by": questions_mod.WAIT_EXPIRED, "answers": []})


# --- lo que se lee ----------------------------------------------------------------------------------


def parse_sse_line(line):
    """El evento (un `dict`) de una línea `data: {json}` del flujo de eventos, o `None` si es otra cosa (un
    `: heartbeat`, una línea en blanco, `event:`...) o no es un objeto JSON."""
    line = line.strip()
    if not line.startswith("data:"):
        return None
    try:
        evento = json.loads(line[len("data:"):].strip())
    except ValueError:
        return None
    return evento if isinstance(evento, dict) else None


def session_running(session):
    """La sesión sigue trabajando: tiene `time.busy` y no `time.idle` (o `busy` es posterior a `idle`)."""
    tiempos = session.get("time") if isinstance(session, dict) else None
    tiempos = tiempos if isinstance(tiempos, dict) else {}
    busy, idle = tiempos.get("busy"), tiempos.get("idle")
    if not busy:
        return False
    return not idle or busy > idle


def session_finished(session):
    """La sesión tiene `outcome` y está inactiva (ver `session_running`)."""
    return isinstance(session, dict) and bool(session.get("outcome")) and not session_running(session)


def model_name(model):
    """`providerID/id` de un `model` de OpenCode (`{"id": "big-pickle", "providerID": "opencode"}`), o `None`."""
    if isinstance(model, dict) and model.get("id"):
        return "%s/%s" % (model["providerID"], model["id"]) if model.get("providerID") else str(model["id"])
    return None


def _int(value):
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def session_tokens(session):
    """`tokens` del contrato desde el `tokens` de la sesión de OpenCode (`input`, `output`, `reasoning`, `cache.read`
    y `cache.write`), o `None` si no lo hay."""
    tokens = session.get("tokens") if isinstance(session, dict) else None
    if not isinstance(tokens, dict):
        return None
    cache = tokens.get("cache") if isinstance(tokens.get("cache"), dict) else {}
    return {
        "input": _int(tokens.get("input")), "output": _int(tokens.get("output")),
        "cache_read": _int(cache.get("read")), "cache_write": _int(cache.get("write")),
        "reasoning": _int(tokens.get("reasoning")),
    }


def session_cost(session):
    cost = session.get("cost") if isinstance(session, dict) else None
    return cost if isinstance(cost, (int, float)) and not isinstance(cost, bool) else None


def error_text(error):
    """`tipo: mensaje` del `error` de OpenCode (`{"type": "provider.auth", "message": "..."}`), o `None`."""
    if isinstance(error, dict):
        partes = [str(error[k]) for k in ("type", "message") if error.get(k)]
        return ": ".join(partes) if partes else None
    return str(error) if error else None


def error_status(error):
    """El `status` HTTP del `error` de OpenCode (`{"type", "message", "status", "response": {"body"}}`), o `None`."""
    status = error.get("status") if isinstance(error, dict) else None
    return status if isinstance(status, int) and not isinstance(status, bool) else None


def is_quota_error(error):
    """El `error` de OpenCode (el de `idle` o `session.execution.failed`) dice que se agotó una cuota o un crédito:
    su `type` es uno de `QUOTA_ERROR_TYPES`, su `status` es 402, o es un 429 cuyo mensaje o cuerpo hablan de cuota."""
    if not isinstance(error, dict):
        return False
    if error.get("type") in QUOTA_ERROR_TYPES:
        return True
    estado = error_status(error)
    if estado == STATUS_PAYMENT_REQUIRED:
        return True
    if estado == 429 and error.get("type") != "provider.rate-limit":
        respuesta = error.get("response")
        cuerpo = respuesta.get("body") if isinstance(respuesta, dict) else None
        if cuerpo is not None and not isinstance(cuerpo, str):
            cuerpo = json.dumps(cuerpo, ensure_ascii=False)
        return bool(QUOTA_TEXT.search("%s %s" % (error.get("message") or "", cuerpo or "")))
    return False


# --- línea de progreso ---------------------------------------------------------------------------


class ProgressFormatter:
    """Convierte los eventos de OpenCode en líneas de progreso (sin la hora): pares `(origen, resumen)`, con el
    mismo formato que Claude (`main` o `<agente> <4 últimos del id>` y `Herramienta: argumento principal`).

    Guarda lo mínimo: el `id` de la sesión principal (`main_id`, que pone quien la crea), qué agente es cada sesión
    hija (`session.created` con `parentID`) y el nombre de cada herramienta (`session.tool.input.started`).
    """

    def __init__(self):
        self.main_id = None
        self._sessions = {}  # sessionID -> agente de una sesión hija (un subagente)
        self._tools = {}  # id de la llamada -> nombre de la herramienta

    def source(self, session_id):
        """El origen de un evento: `main` o `<agente> <4 últimos del id>` si es de un subagente."""
        if not session_id or session_id == self.main_id:
            return "main"
        if self.main_id is None and session_id not in self._sessions:
            return "main"
        return "%s %s" % (self._sessions.get(session_id) or "subagent", str(session_id)[-4:])

    def children(self):
        """Las sesiones hijas (subagentes) que se han visto crear: `{sessionID: agente}`."""
        return dict(self._sessions)

    def tool_name(self, call_id):
        """El nombre de la herramienta de la llamada `call_id` (de su `session.tool.input.started`), o `None`."""
        return self._tools.get(call_id)

    def lines(self, event):
        """Las líneas de progreso de un evento (lista de `(origen, resumen)`, casi siempre 0 o 1)."""
        tipo = event.get("type")
        datos = event.get("data") if isinstance(event.get("data"), dict) else {}
        sesion = datos.get("sessionID")
        if tipo == EVENT_CREATED:
            if datos.get("parentID") and sesion:
                self._sessions[sesion] = str(datos.get("agent") or "subagent")
            return []
        if tipo == EVENT_TOOL_STARTED:
            if datos.get("id") and datos.get("name"):
                self._tools[datos["id"]] = datos["name"]
            return []
        if tipo == EVENT_TOOL_CALLED:
            nombre = datos.get("name") or self._tools.get(datos.get("id"))
            if not nombre:
                return []
            return [(self.source(sesion), claude.tool_summary(nombre, datos.get("input")))]
        if tipo == EVENT_TEXT_ENDED:
            texto = claude.one_line(datos.get("text") or "")
            return [(self.source(sesion), texto)] if texto else []
        if tipo == EVENT_EXEC_FAILED:
            texto = error_text(datos.get("error"))
            return [(self.source(sesion), claude.one_line("! Error del agente: %s" % texto if texto else "! Error del agente"))]
        if tipo == EVENT_RETRY:
            texto = error_text(datos.get("error"))
            return [(self.source(sesion), claude.one_line("! Reintentando%s" % (": " + texto if texto else "")))]
        return []  # los demás (pasos, deltas, uso...) no son una acción de la que dar cuenta
