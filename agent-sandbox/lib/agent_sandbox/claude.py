"""Claude Code en modo SDK: cómo se lanza, qué se le dice y cómo se lee lo que escribe.

Se lanza `claude -p --input-format stream-json --output-format stream-json --verbose
--permission-prompt-tool stdio --dangerously-skip-permissions` dentro de la VM, desde el host por
`sbx exec -i`. Se habla JSON por líneas:

- **stdin** (lo que escribimos): el prompt como primer mensaje `user` y las respuestas a los
  `control_request` (`control_response`). Cerrar stdin acaba la sesión.
- **stdout** (lo que lee `runner.py`): un evento por línea. Medido con Claude Code 2.1.346:
  - `{"type":"system","subtype":"init",...}` al empezar (con `claude_code_version`, `model`,
    `session_id`); otros `system` (`thinking_tokens`, `task_started`...) se ignoran;
  - `assistant`: un evento por bloque de `message.content` (`text`, `thinking` casi siempre vacío,
    `tool_use`);
  - `user`: con `tool_result` (lo que devolvió una herramienta) o el prompt de un subagente;
  - `control_request` (`subtype: can_use_tool`) al preguntar: con `--dangerously-skip-permissions`
    solo llega para `AskUserQuestion`, que en `-p` normal ni se ofrece;
  - `result`: al acabar (`subtype`, `is_error`, `result`, `usage`, `modelUsage`...); después hay que
    cerrar stdin o claude se queda esperando otro mensaje.
- **Subagentes**: sus eventos (`assistant` y `user`) llevan `parent_tool_use_id` (el id del
  `tool_use` `Agent` que los lanzó, `null` en el principal), `agent_id` (el mismo de
  `subagents/agent-<id>.jsonl`), `subagent_type` y `task_description`.

Este módulo no lanza procesos ni toca ficheros: son funciones y un formateador sin estado externo.
"""

import json

from .vm import agent_argv

# Sin tareas en segundo plano: los subagentes y Bash van siempre en primer plano (varios `Agent` en un
# mismo mensaje siguen yendo en paralelo). Con ellas, el principal o espera con `sleep` (y no se entera
# de que el subagente ha acabado hasta que vence) o acaba su turno, y el `result` de ese turno hace que
# `runner.py` cierre stdin y mate a claude a los `EXIT_GRACE_S` con los subagentes a medias.
NO_BACKGROUND_ENV = "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1"

TOOL_ASK = "AskUserQuestion"
# Las herramientas que lanzan un subagente (el nombre depende de la versión de Claude Code).
SPAWN_TOOLS = ("Agent", "Task")

# Lo que ve el agente cuando nadie le contesta (contrato, «Lo que recibe el agente»).
WAIT_EXPIRED_MESSAGE = (
    "Nadie ha contestado a tiempo: decide tú lo que te parezca mejor, dilo en tu respuesta y sigue."
)

# El resumen de una línea de progreso: 160 caracteres como mucho.
SUMMARY_MAX = 160

# El argumento principal de cada herramienta, por orden de preferencia.
ARG_KEYS = (
    "command", "file_path", "notebook_path", "pattern", "path", "url", "query", "description",
    "skill", "prompt", "subagent_type",
)


# --- lanzar ------------------------------------------------------------------------------------


def build_argv(model=None, timeout_s=None, json_schema=None):
    """La orden que se lanza dentro de la VM:
    `env -u GH_TOKEN AGENT_KIT_SITIO=sandbox CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1 [timeout <s>] claude -p ...`.

    `timeout_s` (entero > 0) es el tiempo que queda de `--timeout`; sin él, no hay límite dentro.
    `json_schema` es el texto del esquema de la salida estructurada (`--json-schema`), no un fichero.
    """
    argv = [
        "claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
        "--permission-prompt-tool", "stdio", "--dangerously-skip-permissions",
    ]
    if model:
        argv += ["--model", model]
    if json_schema is not None:
        argv += ["--json-schema", json_schema]
    if timeout_s:
        argv = ["timeout", str(int(timeout_s))] + argv
    return agent_argv([NO_BACKGROUND_ENV] + argv)


# --- lo que se escribe por stdin -----------------------------------------------------------------


def _line(obj):
    return json.dumps(obj, ensure_ascii=False) + "\n"


def user_message(text):
    """El mensaje `user` con el prompt (una línea JSON con su salto de línea)."""
    return _line({"type": "user", "message": {"role": "user", "content": text}})


def control_response(request_id, response):
    """La respuesta a un `control_request`: `response` es `{"behavior": "allow"|"deny", ...}`."""
    return _line({
        "type": "control_response",
        "response": {"subtype": "success", "request_id": request_id, "response": response},
    })


def control_error(request_id, message):
    """La respuesta a un `control_request` que no se sabe atender."""
    return _line({
        "type": "control_response",
        "response": {"subtype": "error", "request_id": request_id, "error": message},
    })


def allow(tool_input):
    """La respuesta interior «adelante» a un `can_use_tool` (con la entrada tal cual)."""
    return {"behavior": "allow", "updatedInput": tool_input if tool_input is not None else {}}


def deny(message):
    """La respuesta interior «no» a un `can_use_tool`, con el mensaje que verá el agente."""
    return {"behavior": "deny", "message": message}


# --- lo que se lee por stdout --------------------------------------------------------------------


def parse_line(line):
    """El evento de una línea de stdout (un `dict`), o `None` si está vacía, no es JSON o no es un objeto."""
    line = line.strip()
    if not line:
        return None
    try:
        event = json.loads(line)
    except ValueError:
        return None
    return event if isinstance(event, dict) else None


def is_control_request(event):
    return event.get("type") == "control_request"


def can_use_tool(event):
    """`(request_id, tool_name, tool_input, tool_use_id)` de un `control_request` `can_use_tool`, o `None`
    si es de otra clase."""
    request = event.get("request")
    if not isinstance(request, dict) or request.get("subtype") != "can_use_tool":
        return None
    tool_input = request.get("input")
    return (
        event.get("request_id"), request.get("tool_name"),
        tool_input if isinstance(tool_input, dict) else {}, request.get("tool_use_id"),
    )


def first_question(tool_input):
    """El texto de la primera pregunta de la entrada de `AskUserQuestion`, o `""`."""
    preguntas = tool_input.get("questions") if isinstance(tool_input, dict) else None
    if isinstance(preguntas, list) and preguntas and isinstance(preguntas[0], dict):
        return str(preguntas[0].get("question") or "")
    return ""


# --- línea de progreso ---------------------------------------------------------------------------


def one_line(text, limit=SUMMARY_MAX):
    """`text` en una sola línea (los blancos seguidos, uno) y de `limit` caracteres como mucho (con «…»)."""
    text = " ".join(str(text).split())
    if len(text) <= limit:
        return text
    return text[: limit - 1].rstrip() + "…"


def tool_summary(name, tool_input):
    """`Nombre: argumento principal` de una llamada a herramienta, en una línea de 160 como mucho."""
    name = str(name or "?")
    arg = ""
    if isinstance(tool_input, dict):
        if name == TOOL_ASK:
            arg = first_question(tool_input)
        for key in ARG_KEYS:
            if arg:
                break
            valor = tool_input.get(key)
            if isinstance(valor, str) and valor.strip():
                arg = valor
        if not arg:  # nada conocido: el primer texto que haya
            arg = next((v for v in tool_input.values() if isinstance(v, str) and v.strip()), "")
    if not arg:
        return one_line(name)
    return one_line("%s: %s" % (name, " ".join(arg.split())))


def short_id(identifier):
    """Los 4 primeros caracteres de un id (sin el prefijo `toolu_` si lo lleva)."""
    identifier = str(identifier or "")
    if identifier.startswith("toolu_"):
        identifier = identifier[len("toolu_"):]
    return identifier[:4]


class ProgressFormatter:
    """Convierte los eventos de stdout en líneas de progreso (sin la hora): pares `(origen, resumen)`.

    `origen` es `main` o `<tipo de subagente> <4 primeros del id>`; el runner le pone la hora y los
    corchetes. Guarda lo mínimo para ello: qué `tool_use` lanzó a qué tipo de subagente y quién
    pidió cada herramienta (para saber quién pregunta en un `control_request`).
    """

    def __init__(self):
        self._spawned = {}  # tool_use id de un Agent -> su subagent_type
        self._tool_source = {}  # tool_use id -> origen
        self._tool_agent = {}  # tool_use id -> agent_id del subagente que la pidió (solo si fue un subagente)

    def source(self, event):
        """El origen de un evento: `main` o `<tipo> <id corto>` si es de un subagente."""
        parent = event.get("parent_tool_use_id")
        agent_id = event.get("agent_id")
        if not parent and not agent_id:
            return "main"
        tipo = event.get("subagent_type") or self._spawned.get(parent) or "subagent"
        return "%s %s" % (tipo, short_id(agent_id or parent))

    def tool_source(self, tool_use_id):
        """El origen que pidió esa herramienta (`main` si no se sabe)."""
        return self._tool_source.get(tool_use_id, "main")

    def tool_agent_id(self, tool_use_id):
        """El `agent_id` del subagente que pidió esa herramienta, o `None` si la pidió el principal (o no se sabe)."""
        return self._tool_agent.get(tool_use_id)

    def lines(self, event):
        """Las líneas de progreso de un evento (lista de `(origen, resumen)`, casi siempre 0 o 1)."""
        tipo = event.get("type")
        if tipo == "system":
            if event.get("subtype") == "init":
                modelo = event.get("model") or "?"
                version = event.get("claude_code_version")
                texto = "Claude Code %s, modelo %s" % (version, modelo) if version else "Claude Code, modelo %s" % modelo
                return [("main", one_line(texto))]
            return []
        if tipo != "assistant":  # user (tool_result...), result, control_request, rate_limit_event...
            return []
        mensaje = event.get("message")
        contenido = mensaje.get("content") if isinstance(mensaje, dict) else None
        if not isinstance(contenido, list):
            return []
        origen = self.source(event)
        lineas = []
        for bloque in contenido:
            if not isinstance(bloque, dict):
                continue
            clase = bloque.get("type")
            if clase == "text":
                texto = one_line(bloque.get("text") or "")
                if texto:
                    lineas.append((origen, texto))
            elif clase == "tool_use":
                nombre, entrada = bloque.get("name"), bloque.get("input")
                if bloque.get("id"):
                    self._tool_source[bloque["id"]] = origen
                    if event.get("agent_id") or event.get("parent_tool_use_id"):
                        self._tool_agent[bloque["id"]] = str(event.get("agent_id") or event.get("parent_tool_use_id"))
                    if nombre in SPAWN_TOOLS and isinstance(entrada, dict) and entrada.get("subagent_type"):
                        self._spawned[bloque["id"]] = str(entrada["subagent_type"])
                lineas.append((origen, tool_summary(nombre, entrada)))
            # `thinking` no se enseña: no es una acción y casi siempre llega vacío.
        return lineas


# --- el resultado -----------------------------------------------------------------------------


def result_ok(result):
    """El `result` de Claude es un éxito: `subtype` `success` y no `is_error`."""
    return bool(result) and result.get("subtype") == "success" and not result.get("is_error")
