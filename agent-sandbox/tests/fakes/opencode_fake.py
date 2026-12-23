"""OpenCode falso para el sbx falso (`tests/fakes/sbx`): hace de `opencode serve` y del `curl` que le habla. Solo biblioteca estándar.

Solo se activa si el `config.json` del falso tiene la clave `"opencode"` (lo hace `FakeSbx.opencode(...)`). Entonces un `exec` que:

- lanza `opencode serve` (con o sin `env ...` y `timeout N` delante) hace de servidor: apunta la contraseña de
  `OPENCODE_SERVER_PASSWORD`, escribe `server listening on http://127.0.0.1:4096` y se queda hasta que lo matan
  (o hasta el `timeout`, con código 124, o `serve_exit_after`);
- lanza `curl ...` hace de cliente de la API: interpreta la petición (método, URL, `-u`, cuerpo por stdin) y la contesta
  con el estado de `state.json`, como `curl -w "\\n%{http_code}"` (o, con `-N` a `/api/event`, el flujo de eventos);
- lanza `opencode --server ...` (el TUI de `run --terminal`, con la contraseña en `OPENCODE_PASSWORD`) hace de TUI: según
  `"tui"`, sale solo o al llegarle el `pkill`; sin la contraseña del servidor sale con 1;
- lanza `pkill ... ^opencode --server` hace que ese TUI salga con 143;
- lanza `opencode --version` responde `opencode v<version>`.

No hay ningún proceso del servidor entre llamadas: todo vive en `state.json` (clave `opencode`) y el «trabajo del
agente» es una línea de tiempo de eventos con su hora, creada al mandar el prompt a partir de `steps`. Lo que se lee
(sesión, `active`, eventos...) sale de comparar esas horas con la actual.

Opciones de `config["opencode"]` (todas opcionales):
    "version": "2.5.1"
    "start_delay": s          el servidor tarda s en escuchar (antes, `curl` sale con 7 «connection refused»)
    "serve_exit_after": s     el servidor acaba solo a los s segundos, con "serve_code" (por defecto 1)
    "serve_prints_password": bool   el servidor escribe `server password <pw>` (para probar que se quita del log)
    "steps": [...]            lo que hace el agente al recibir el prompt (ver abajo)
    "outcome": "succeeded" | "failed"   cómo acaba (por defecto succeeded); con "failed", "error": {...}
    "title_delay": s          cuánto después del fin llegan `session.usage.updated` y `session.renamed` (0.2)
    "tui": {"code": 0, "sleep": s, "writes": {ruta: texto}, "busy": bool, "ignore_pkill": bool}
          lo que hace el TUI: escribe `writes`, espera `sleep` segundos y sale con `code`; con `busy` deja su sesión
          trabajando (hasta que se interrumpa) y con `ignore_pkill` no hace caso del `pkill`
    "cost": n, "tokens": {...}   lo que da la sesión al acabar (por defecto 0.0123 y unos tokens)
    "reject": {"POST /api/session": [codigo, cuerpo]}   respuesta fija a una petición (código HTTP y objeto JSON)
    "never_idle": true        la sesión no acaba nunca si nadie la interrumpe (para probar el límite y stop)
    "ignore_interrupt": true  `interrupt` contesta pero no hace nada
    "forms_api": false        no hay API de forms: `GET /api/form`, `.../form`, `.../form/<id>/reply` y `DELETE .../form/<id>` dan 404
    "lose_form_events": true  los `ask` no emiten `form.created` (el form solo se ve con `GET /api/form`)
    "reject_reply": [codigo, cuerpo]   `.../form/<id>/reply` contesta eso (con "reject_reply_times": n, solo las n primeras veces)
    "assistant_error": false  con "outcome": "failed" y "error", el mensaje del asistente no lleva el error (solo el `idle`, como `provider.no-route`)
    "message_tokens": {...}   `tokens` de cada mensaje del asistente (por defecto 10, 5, 1 y cache 3/0); "message_cost": n (0.001)
    "page_size": n            los mensajes y las sesiones salen en páginas de n (`cursor.next`); sin él, todo en la primera
    "no_export": true         `GET .../export` da 404 (para probar la recogida con solo los mensajes)
    "no_messages": true       `GET .../message` da 500
    "export_error": [codigo, cuerpo]   `GET .../export` contesta eso

Pasos (`steps`), cada uno con un "sleep": s opcional antes:
    {"say": "texto"}                          `session.text.ended`
    {"tool": "shell", "input": {...}, "output": "texto", "is_error": false, "writes": {ruta: texto}}
          `session.tool.input.started`, `.called` y `.success` (o `.failed`); los `writes` se hacen al mandar el prompt
    {"ask": [<preguntas>]}                    `form.created` (kind question): la sesión espera la respuesta (`.../form/<id>/reply`)
          y sigue con los pasos que quedan. Una pregunta es `{"question", "header", "options": [{"label", "description"}], "multiple": bool}` (o `multiSelect`).
    {"child_ask": [<preguntas>], "agent": "explore"}   lo mismo, pero el form es de una sesión hija (un subagente): la
          principal no espera, pero no acaba hasta que se contesta (la hija sigue activa hasta entonces)
    {"subagent": "explore", "for": s}         una sesión hija (`session.created` con `parentID`) que sigue activa s segundos
    {"sleep": s}                              solo espera

Los mensajes (`GET /api/session/<id>/message`, el export y `GET /api/session`) salen de los pasos con la forma real de OpenCode 2.5.1
(`user`, `assistant` con `content` de partes `text`/`tool`, `idle`, y el `synthetic` del subagente): ver `new_message`.

`state["opencode"]["requests"]` guarda cada petición `{"method", "path", "body", "auth"}` para los tests (`FakeSbx.opencode_requests`).
"""

import json
import os
import select
import sys
import time
import urllib.parse

HOST_PORT = "127.0.0.1:4096"
USER = "opencode"
DEFAULT_TOKENS = {"input": 100, "output": 20, "reasoning": 5, "cache": {"read": 30, "write": 0}}
MESSAGE_TOKENS = {"input": 10, "output": 5, "reasoning": 1, "cache": {"read": 3, "write": 0}}
CHILD_TOKENS = {"input": 40, "output": 10, "reasoning": 2, "cache": {"read": 5, "write": 0}}


def out(text):
    sys.stdout.write(text)
    sys.stdout.flush()


def err(text):
    sys.stderr.write(text)
    sys.stderr.flush()


def _state(st):
    return st.setdefault("opencode", {
        "password": None, "listening_at": None, "seq": 0, "sessions": {}, "events": [], "requests": [],
        "serve_config": None,
    })


def _id(oc, prefix):
    oc["seq"] += 1
    return "%s_fake%04d" % (prefix, oc["seq"])


def _cmd_index(cmd, *words):
    """El índice del primer elemento de `cmd` que empieza una subsecuencia `words`, o -1."""
    for i in range(len(cmd) - len(words) + 1):
        if tuple(cmd[i:i + len(words)]) == words:
            return i
    return -1


def _timeout_of(cmd, before):
    """El `N` de un `timeout N` que va antes de la posición `before` de `cmd`, o `None`."""
    for i in range(before):
        if cmd[i] == "timeout" and i + 1 < before:
            try:
                return float(cmd[i + 1])
            except ValueError:
                return None
    return None


def try_exec(ctx, sandbox, cmd):
    """Si `cmd` es de OpenCode (servidor, curl, --version) lo atiende y devuelve el código de salida; si no, `None`."""
    opts = ctx.cfg.get("opencode")
    if opts is None:
        return None
    i = _cmd_index(cmd, "opencode", "serve")
    if i >= 0:
        return serve(ctx, opts, cmd, i)
    if _cmd_index(cmd, "opencode", "--server") >= 0:
        return tui(ctx, opts, cmd)
    if cmd[:1] == ["pkill"] and cmd[-1] == "^opencode --server":
        with ctx.store() as st:
            _state(st)["pkill"] = True
        return 0
    if "curl" in cmd:
        return curl(ctx, opts, cmd, cmd.index("curl"))
    if cmd[-2:] == ["opencode", "--version"]:
        out("opencode v%s\n" % opts.get("version", "2.5.1"))
        return 0
    return None


# --- el servidor ------------------------------------------------------------------------------


def serve(ctx, opts, cmd, i):
    password = None
    config = None
    for item in cmd[:i]:
        if item.startswith("OPENCODE_SERVER_PASSWORD="):
            password = item.split("=", 1)[1]
        elif item.startswith("OPENCODE_CONFIG_CONTENT="):
            config = item.split("=", 1)[1]
    limit = _timeout_of(cmd, i)
    with ctx.store() as st:
        oc = _state(st)
        oc["password"] = password
        oc["serve_config"] = config
        oc["serve_argv"] = cmd
        oc["listening_at"] = time.time() + float(opts.get("start_delay", 0))
    time.sleep(float(opts.get("start_delay", 0)))
    out("server listening on http://%s\n" % HOST_PORT)
    if opts.get("serve_prints_password"):
        out("server password %s\n" % password)
    start = time.monotonic()
    while True:
        time.sleep(0.05)
        elapsed = time.monotonic() - start
        if limit is not None and elapsed >= limit:
            return 124
        if opts.get("serve_exit_after") is not None and elapsed >= float(opts["serve_exit_after"]):
            err("opencode: el servidor murió\n")
            return int(opts.get("serve_code", 1))


# --- el TUI ------------------------------------------------------------------------------------


def tui(ctx, opts, cmd):
    conf = opts.get("tui") or {}
    password = next((a.split("=", 1)[1] for a in cmd if a.startswith("OPENCODE_PASSWORD=")), None)
    with ctx.store() as st:
        oc = _state(st)
        if password is None or password != oc["password"]:
            err("Server requires a password; set OPENCODE_PASSWORD\n")
            return 1
        if conf.get("busy"):
            sess = oc["sessions"].get(cmd[cmd.index("--session") + 1])
            if sess is not None:
                sess["prompt"] = {"at": time.time(), "body": None}
    for ruta, texto in (conf.get("writes") or {}).items():
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(texto)
    fin = time.monotonic() + float(conf.get("sleep", 0))
    while time.monotonic() < fin:
        with ctx.store() as st:
            if _state(st).get("pkill") and not conf.get("ignore_pkill"):
                return 143
        time.sleep(0.05)
    return int(conf.get("code", 0))


# --- curl ---------------------------------------------------------------------------------------


def parse_curl(args):
    """`(opciones, url)` de los argumentos de un `curl` (solo los que usa agent-sandbox)."""
    value_flags = {"--noproxy", "-u", "--max-time", "-X", "-w", "-H", "--data-binary", "-m"}
    opts = {"headers": []}
    url = None
    i = 0
    while i < len(args):
        a = args[i]
        if a in value_flags:
            val = args[i + 1] if i + 1 < len(args) else ""
            if a == "-H":
                opts["headers"].append(val)
            else:
                opts[a] = val
            i += 2
            continue
        if a.startswith("-"):
            opts[a] = True
        else:
            url = a
        i += 1
    return opts, url


def curl(ctx, opts, cmd, i):
    copts, url = parse_curl(cmd[i + 1:])
    limit = _timeout_of(cmd, i)
    path = url.split(HOST_PORT, 1)[1] if url and HOST_PORT in url else None
    if path is None:
        err("curl: (7) Failed to connect\n")
        return 7
    method = copts.get("-X", "GET")
    body = None
    if copts.get("--data-binary") == "@-":
        raw = sys.stdin.read()
        try:
            body = json.loads(raw) if raw.strip() else None
        except ValueError:
            body = raw
    auth = copts.get("-u", "")
    with ctx.store() as st:
        oc = _state(st)
        up = oc["listening_at"] is not None and time.time() >= oc["listening_at"]
        if up:
            oc["requests"].append({"method": method, "path": path, "body": body, "auth": auth})
        password = oc["password"]
    if not up:
        err("curl: (7) Failed to connect to 127.0.0.1 port 4096: Connection refused\n")
        return 7
    authorized = auth == "%s:%s" % (USER, password)
    if copts.get("-N"):
        if not authorized:
            out('{"_tag":"UnauthorizedError"}')
            return 0
        return sse(ctx, limit)
    status, payload = handle(ctx, opts, method, path, body, authorized)
    text = "" if payload is None else json.dumps(payload, ensure_ascii=False)
    out(text)
    if "-w" in copts:
        out("\n%d" % status)
    return 0


def sse(ctx, limit):
    connected = time.time()
    sent = set()
    out("data: %s\n\n" % json.dumps({"id": "evt_conn", "type": "server.connected", "created": int(connected * 1000),
                                     "data": {"stream": "fake"}}))
    start = time.monotonic()
    while True:
        if limit is not None and time.monotonic() - start >= limit:
            return 124
        now = time.time()
        with ctx.store() as st:
            events = list(_state(st)["events"])
        due = [(e["at"], n) for n, e in enumerate(events) if n not in sent and connected < e["at"] <= now]
        for _, n in sorted(due):
            sent.add(n)
            out("data: %s\n\n" % json.dumps(events[n]["event"], ensure_ascii=False))
        time.sleep(0.03)


# --- la API -----------------------------------------------------------------------------------------


def _ok(data):
    return 200, {"data": data}


def _err(status, tag, message=""):
    return status, {"_tag": tag, "message": message}


def handle(ctx, opts, method, path, body, authorized):
    """`(código HTTP, JSON)` de una petición. Con `reject` en la configuración, esa respuesta fija."""
    fixed = (opts.get("reject") or {}).get("%s %s" % (method, path))
    if fixed:
        return fixed[0], fixed[1]
    if not authorized and path.startswith("/api/"):
        return _err(401, "UnauthorizedError", "Unauthorized")
    now = time.time()
    with ctx.store() as st:
        oc = _state(st)
        if method == "GET" and path == "/api/info":
            return 200, {"version": opts.get("version", "2.5.1"), "pid": 1, "hostname": "127.0.0.1"}
        if method == "POST" and path == "/api/session":
            sid = _id(oc, "ses")
            model = (body or {}).get("model") or {"id": "big-pickle", "providerID": "opencode"}
            oc["sessions"][sid] = {
                "id": sid, "parent": None, "created": now, "model": model, "create_body": body, "prompt": None,
                "end_at": None, "outcome": None, "error": None, "title_at": None, "deferred": None,
                "child_until": None, "forms": [], "messages": [],
            }
            return _ok(session_json(opts, oc["sessions"][sid], now))
        if method == "GET" and path.split("?")[0] == "/api/session":
            return page_of(opts, [session_json(opts, s, now) for s in oc["sessions"].values()], path.partition("?")[2])
        if method == "GET" and path == "/api/session/active":
            return _ok({s["id"]: {"type": "running"} for s in oc["sessions"].values() if running(s, now)})
        if opts.get("forms_api") is False and (path == "/api/form" or "/form" in path):
            return _err(404, "NotFoundError", path)
        if method == "GET" and path == "/api/form":
            return _ok([f for s in oc["sessions"].values() for f in s["forms"] if f.get("answer") is None])
        route, _, query = path.partition("?")
        parts = route.strip("/").split("/")
        if len(parts) == 5 and parts[:3] == ["api", "experimental", "session"] and parts[3] in oc["sessions"] and parts[4] == "export":
            if opts.get("no_export"):
                return _err(404, "NotFoundError", path)
            if opts.get("export_error"):
                return opts["export_error"][0], opts["export_error"][1]
            sess = oc["sessions"][parts[3]]
            return _ok({"info": session_json(opts, sess, now), "messages": visible_messages(sess, now)})
        if len(parts) >= 3 and parts[:2] == ["api", "session"] and parts[2] in oc["sessions"]:
            sess = oc["sessions"][parts[2]]
            rest = parts[3:]
            if method == "GET" and not rest:
                return _ok(session_json(opts, sess, now))
            if method == "POST" and rest == ["prompt"]:
                return prompt(opts, oc, sess, body, now)
            if method == "POST" and rest == ["interrupt"]:
                return interrupt(opts, oc, sess, now)
            if method == "GET" and rest == ["form"]:
                return _ok([f for f in sess["forms"] if f.get("answer") is None])
            if method == "POST" and len(rest) == 3 and rest[0] == "form" and rest[2] == "reply":
                fixed = opts.get("reject_reply")
                if fixed and (opts.get("reject_reply_times") is None or oc.get("rejected_replies", 0) < opts["reject_reply_times"]):
                    oc["rejected_replies"] = oc.get("rejected_replies", 0) + 1
                    return fixed[0], fixed[1]
                return reply_form(opts, oc, sess, rest[1], body, now)
            if method == "DELETE" and len(rest) == 2 and rest[0] == "form":
                return cancel_form(opts, oc, sess, rest[1], now)
            if method == "GET" and rest == ["message"]:
                if opts.get("no_messages"):
                    return _err(500, "UnknownError", "boom")
                return page_of(opts, visible_messages(sess, now), query)
        if len(parts) >= 3 and parts[:2] == ["api", "session"]:
            return _err(404, "SessionNotFoundError", parts[2])
    return _err(404, "NotFoundError", path)


def running(s, now):
    if s["parent"] is not None:
        return s["child_until"] is not None and s["created"] <= now < s["child_until"]
    return s["prompt"] is not None and not ended(s, now)


def ended(s, now):
    return s["end_at"] is not None and now >= s["end_at"]


def session_json(opts, s, now):
    data = {
        "id": s["id"], "projectID": "prj", "model": dict(s["model"], variant="default"),
        "cost": 0, "tokens": {"input": 0, "output": 0, "reasoning": 0, "cache": {"read": 0, "write": 0}},
        "time": {"created": int(s["created"] * 1000), "updated": int(now * 1000)},
        "location": {"directory": (s.get("create_body") or {}).get("location", {}).get("directory")},
    }
    data.update(s.get("extra") or {})  # `fork`, `cost`, `tokens`... de una sesión que pone un test
    if s["parent"]:
        data["parentID"] = s["parent"]
        data["title"] = "tarea"
        if s["child_until"] is not None and now >= s["child_until"] and s["child_until"] - s["created"] < 3000:
            data.update(cost=0.002, tokens=CHILD_TOKENS, outcome="succeeded")
            data["time"].update(busy=int(s["created"] * 1000), idle=int(s["child_until"] * 1000))
    if s["prompt"] is not None:
        data["time"]["busy"] = int(s["prompt"]["at"] * 1000)
    if ended(s, now):
        data["time"]["idle"] = int(s["end_at"] * 1000)
        data["outcome"] = s["outcome"]
        if s["title_at"] is not None and now >= s["title_at"]:
            data["title"] = "Título de la sesión"
            data["cost"] = opts.get("cost", 0.0123)
            data["tokens"] = opts.get("tokens", DEFAULT_TOKENS)
    return data


def event(oc, sid, kind, data, at):
    oc["events"].append({"at": at, "event": {
        "id": _id(oc, "evt"), "created": int(at * 1000), "type": kind, "data": dict({"sessionID": sid}, **data)}})


def prompt(opts, oc, sess, body, now):
    if sess["prompt"] is not None:
        return _err(409, "ConflictError", "ya tiene prompt")
    sess["prompt"] = {"at": now, "body": body}
    new_message(sess, "user", now, text=(body or {}).get("text", ""))
    event(oc, sess["id"], "session.inbox.enqueued", {"item": {"type": "user", "payload": body}}, now)
    schedule(opts, oc, sess, list(opts.get("steps", [])), now + 0.05)
    return 200, {"data": {"id": _id(oc, "msg"), "sessionID": sess["id"], "type": "user", "payload": body}}


def schedule(opts, oc, sess, steps, t):
    """Añade a la línea de tiempo lo que hace el agente con `steps`, desde la hora `t`."""
    sid = sess["id"]
    if not sess.get("started"):
        sess["started"] = True
        event(oc, sid, "session.execution.started", {}, t)
    asst = new_message(sess, "assistant", t, opts=opts)
    for n, step in enumerate(steps):
        t += float(step.get("sleep", 0))
        if "say" in step:
            event(oc, sid, "session.text.started", {"ordinal": 0}, t)
            event(oc, sid, "session.text.ended", {"ordinal": 0, "text": step["say"]}, t + 0.01)
            add_part(asst, {"type": "text", "text": step["say"]}, t + 0.01)
            t += 0.02
        elif "tool" in step:
            tool_id = _id(oc, "tool")
            event(oc, sid, "session.tool.input.started", {"id": tool_id, "name": step["tool"]}, t)
            event(oc, sid, "session.tool.called", {"id": tool_id, "input": step.get("input", {}), "executed": False}, t + 0.01)
            if step.get("is_error"):
                event(oc, sid, "session.tool.failed", {"id": tool_id, "error": {"message": step.get("output", "")}}, t + 0.02)
            else:
                event(oc, sid, "session.tool.success", {
                    "id": tool_id, "content": [{"type": "text", "text": step.get("output", "")}], "metadata": {}}, t + 0.02)
            add_part(asst, tool_part(tool_id, step["tool"], step.get("input", {}), step.get("output", ""), step.get("is_error"), t), t)
            for ruta, texto in (step.get("writes") or {}).items():
                os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
                with open(ruta, "w", encoding="utf-8") as f:
                    f.write(texto)
            t += 0.03
        elif "subagent" in step:
            child = _id(oc, "ses")
            until = t + float(step.get("for", 1))
            oc["sessions"][child] = {
                "id": child, "parent": sid, "created": t, "model": sess["model"], "create_body": None, "prompt": None,
                "end_at": None, "outcome": None, "error": None, "title_at": None, "deferred": None,
                "child_until": until, "forms": [], "messages": [],
            }
            event(oc, child, "session.created", {"parentID": sid, "agent": step["subagent"], "title": "tarea"}, t)
            event(oc, child, "session.text.ended", {"ordinal": 0, "text": "trabajando en la tarea"}, t + 0.01)
            event(oc, child, "session.execution.succeeded", {}, until)
            subagent_messages(opts, oc, sess, asst, oc["sessions"][child], step, t, until)
        elif "child_ask" in step:
            child = _id(oc, "ses")
            oc["sessions"][child] = {
                "id": child, "parent": sid, "created": t, "model": sess["model"], "create_body": None, "prompt": None,
                "end_at": None, "outcome": None, "error": None, "title_at": None, "deferred": None,
                "child_until": t + 3600, "forms": [], "messages": [],
            }
            event(oc, child, "session.created", {"parentID": sid, "agent": step.get("agent", "explore"), "title": "tarea"}, t)
            add_form(opts, oc, oc["sessions"][child], step["child_ask"], t + 0.01)
        elif "ask" in step:
            form_id = add_form(opts, oc, sess, step["ask"], t)
            sess["deferred"] = {"steps": steps[n + 1:], "form": form_id}
            sess["end_at"] = None
            part = {"type": "tool", "id": "q-" + form_id, "name": "question", "executed": False, "time": {"created": ms(t)},
                    "state": {"status": "running", "input": {"questions": [question_input(q) for q in step["ask"]]}, "metadata": {}}}
            add_part(asst, part, t)
            end_message(asst, t, "tool-calls")
            return
    if opts.get("never_idle"):
        sess["end_at"] = None
        return
    fail = opts.get("outcome") == "failed"
    sess["outcome"] = "failed" if fail else "succeeded"
    sess["error"] = opts.get("error") if fail else None
    if fail and sess["error"] and opts.get("assistant_error", True):
        asst["error"] = sess["error"]
        end_message(asst, t, "error")
    else:
        end_message(asst, t, "stop")
    if fail and opts.get("assistant_error", True) is False and not asst["content"]:
        sess["messages"].remove(asst)  # sin pasos ni error en el asistente: solo el `idle` (como `provider.no-route`)
    idle = new_message(sess, "idle", t, outcome=sess["outcome"])
    if sess["error"]:
        idle["error"] = sess["error"]
    if fail:
        event(oc, sid, "session.execution.failed", {"error": sess["error"]}, t)
    else:
        event(oc, sid, "session.execution.succeeded", {}, t)
    sess["end_at"] = t
    wait = float(opts.get("title_delay", 0.2))
    sess["title_at"] = t + wait
    event(oc, sid, "session.usage.updated", {"cost": opts.get("cost", 0.0123), "tokens": opts.get("tokens", DEFAULT_TOKENS)}, t + wait)
    event(oc, sid, "session.renamed", {"title": "Título de la sesión"}, t + wait + 0.01)


def add_form(opts, oc, sess, preguntas, t):
    """Crea un form de pregunta en `sess` (con un campo `qN` por pregunta) y emite `form.created`. Devuelve su id."""
    form_id = _id(oc, "frm")
    form = {
        "id": form_id, "sessionID": sess["id"], "title": "Questions", "metadata": {"kind": "question"},
        "fields": [
            {"key": "q%d" % k, "title": q.get("header", ""), "description": q.get("question", ""),
             "type": "multiselect" if (q.get("multiple") or q.get("multiSelect")) else "string", "custom": True,
             "options": [{"value": o["label"], "label": o["label"], "description": o.get("description", "")}
                         for o in q.get("options", [])]}
            for k, q in enumerate(preguntas)],
    }
    sess["forms"].append(form)
    if not opts.get("lose_form_events"):
        event(oc, sess["id"], "form.created", {"form": form}, t)
    return form_id


def interrupt(opts, oc, sess, now):
    if opts.get("ignore_interrupt"):
        return 200, {"interrupted": True}
    if sess["prompt"] is None or ended(sess, now):
        return 200, {"interrupted": False}
    oc["events"] = [e for e in oc["events"] if not (e["event"]["data"].get("sessionID") == sess["id"] and e["at"] > now)]
    event(oc, sess["id"], "session.execution.interrupted", {"reason": "interrupt"}, now)
    interrupt_messages(sess, now)
    sess.update(end_at=now, outcome="interrupted", deferred=None, title_at=now)
    return 200, {"interrupted": True}


def reply_form(opts, oc, sess, form_id, body, now):
    form = next((f for f in sess["forms"] if f["id"] == form_id), None)
    if form is None:
        return _err(404, "FormNotFoundError", form_id)
    if form.get("answer") is not None:
        return _err(409, "FormAlreadySettledError", "Form already settled: %s" % form_id)
    answer = (body or {}).get("answer")
    campos = {f["key"]: f for f in form["fields"]}
    if not isinstance(answer, dict):
        return _err(400, "FormInvalidAnswerError", "Expected an answer object")
    for clave, valor in answer.items():
        campo = campos.get(clave)
        if campo is None:
            return _err(400, "FormInvalidAnswerError", "Unknown form field: %s" % clave)
        if campo["type"] == "multiselect" and not (isinstance(valor, list) and all(isinstance(v, str) for v in valor)):
            return _err(400, "FormInvalidAnswerError", "Expected string array for form field: %s" % clave)
        if campo["type"] != "multiselect" and not isinstance(valor, str):
            return _err(400, "FormInvalidAnswerError", "Expected string for form field: %s" % clave)
    form["answer"] = answer
    event(oc, sess["id"], "form.replied", {"id": form_id, "answer": form["answer"]}, now)
    if sess["parent"] and sess["child_until"] is not None:
        sess["child_until"] = now  # la hija estaba esperando la respuesta: acaba
    deferred, sess["deferred"] = sess["deferred"], None
    parte = next((p for m in sess["messages"] for p in m.get("content", []) if p.get("id") == "q-" + form_id), None)
    if parte is not None:
        respuestas = ", ".join('"%s"="%s"' % (c["description"] or c["title"], answer.get(c["key"])) for c in form["fields"])
        parte["state"] = dict(
            parte["state"], status="completed", metadata={"answers": [[v] for v in answer.values()]},
            content=[{"type": "text", "text": "User has answered your questions: %s. You can now continue with the user's answers in mind." % respuestas}])
        parte["time"].update(ran=ms(now), completed=ms(now))
    if deferred:
        schedule(opts, oc, sess, deferred["steps"], now + 0.05)
    return 204, None


def cancel_form(opts, oc, sess, form_id, now):
    """`DELETE .../form/<id>`: cancela el form y termina el turno entero (`interrupted`), como el OpenCode real."""
    form = next((f for f in sess["forms"] if f["id"] == form_id), None)
    if form is None:
        return _err(404, "FormNotFoundError", form_id)
    if form.get("answer") is not None:
        return _err(409, "FormAlreadySettledError", "Form already settled: %s" % form_id)
    form["answer"] = {}
    form["cancelled"] = True
    owner = oc["sessions"][sess["parent"]] if sess["parent"] else sess
    interrupt({}, oc, owner, now)
    return 204, None


# --- los mensajes (la conversación de la sesión, con la forma real de OpenCode 2.5.1) ----------------------------------


def ms(t):
    return int(t * 1000)


def question_input(q):
    """La entrada de la herramienta `question` de OpenCode (`{"question", "header", "options", "multiple"}`) de una pregunta del paso."""
    entrada = {"question": q.get("question", ""), "header": q.get("header", ""), "options": q.get("options", [])}
    if q.get("multiple") or q.get("multiSelect"):
        entrada["multiple"] = True
    return entrada


def new_message(sess, kind, t, opts=None, **campos):
    """Añade a `sess["messages"]` un mensaje `user`, `assistant` o `idle` (con `_at`, su hora, que se quita al leer)."""
    mensaje = {"id": "msg_%s_%d" % (sess["id"][-4:], len(sess["messages"])), "time": {"created": ms(t)}, "type": kind, "_at": t}
    if kind == "assistant":
        mensaje.update(agent="build", model=dict(sess["model"], variant="default"), content=[], finish=None, rawFinish=None)
        mensaje["cost"] = (opts or {}).get("message_cost", 0.001)
        mensaje["tokens"] = (opts or {}).get("message_tokens", MESSAGE_TOKENS)
        mensaje["time"].update(firstToken=ms(t + 0.01))
    mensaje.update(campos)
    sess["messages"].append(mensaje)
    return mensaje


def end_message(asst, t, finish):
    asst["finish"] = asst["rawFinish"] = finish
    asst["time"].update(streamed=ms(t), completed=ms(t) + 1)


def add_part(asst, part, t):
    part["_at"] = t
    asst["content"].append(part)


def tool_part(tool_id, name, entrada, salida, is_error, t):
    estado = {"status": "error", "input": entrada, "error": {"type": "tool.execution", "message": salida}} if is_error else {
        "status": "completed", "input": entrada, "content": [{"type": "text", "text": salida}], "metadata": {}}
    return {"type": "tool", "id": tool_id, "name": name, "executed": False, "state": estado,
            "time": {"created": ms(t), "ran": ms(t + 0.01), "completed": ms(t + 0.02)}}


def subagent_messages(opts, oc, parent, asst, child, step, t, until):
    """La llamada `subagent` del padre, los mensajes de la hija y el `synthetic` con que el padre se entera de que acabó."""
    entrada = {"agent": step["subagent"], "description": "tarea", "prompt": "haz la tarea"}
    texto = "The subagent is working in the background (sessionID: %s)." % child["id"]
    parte = tool_part(_id(oc, "tool"), "subagent", entrada, texto, False, t)
    parte["state"]["metadata"] = {"sessionID": child["id"]}
    add_part(asst, parte, t)
    new_message(child, "user", t, text="haz la tarea")
    hija = new_message(child, "assistant", t + 0.01, opts=opts)
    add_part(hija, {"type": "text", "text": "trabajando en la tarea"}, t + 0.01)
    end_message(hija, until, "stop")
    new_message(child, "idle", until, outcome="succeeded")
    new_message(parent, "synthetic", until, description="tarea", text="<background-result kind=\"subagent\" sessionID=\"%s\" state=\"completed\">ok</background-result>" % child["id"],
                metadata={"source": "subagent", "childID": child["id"], "agent": step["subagent"].capitalize(), "state": "completed"})


def interrupt_messages(sess, now):
    """Al interrumpir: se quita lo que aún no había pasado, el último mensaje del asistente lleva el error `aborted` y se
    añade el `idle` con `interrupted`."""
    sess["messages"] = [m for m in sess["messages"] if m["_at"] <= now]
    asst = next((m for m in reversed(sess["messages"]) if m["type"] == "assistant"), None)
    if asst is not None:
        asst["content"] = [p for p in asst["content"] if p["_at"] <= now]
        asst["error"] = {"type": "aborted", "message": "Step interrupted"}
        end_message(asst, now, "error")
    new_message(sess, "idle", now, outcome="interrupted")


def visible_messages(sess, now):
    """Los mensajes de `sess` que ya han pasado (por su hora), en orden cronológico y sin las marcas internas."""
    mensajes = sorted((m for m in sess["messages"] if m["_at"] <= now), key=lambda m: m["_at"])
    resultado = []
    for m in mensajes:
        copia = {k: v for k, v in m.items() if k != "_at"}
        if "content" in m:
            copia["content"] = [{k: v for k, v in p.items() if k != "_at"} for p in m["content"] if p["_at"] <= now]
        resultado.append(copia)
    return resultado


def page_of(opts, items, query):
    """La respuesta paginada de la API: `{"data": [...], "cursor": {"next", "previous"}}`. Con `cursor` (`pN`) y `order` a la
    vez, el 400 `InvalidCursorError` del OpenCode real. Con `page_size`, páginas de ese tamaño; `cursor.next` viene también en la última."""
    params = urllib.parse.parse_qs(query)
    if "cursor" in params and "order" in params:
        return _err(400, "InvalidCursorError", "Cursor cannot be combined with order")
    tam = opts.get("page_size") or max(len(items), 1)
    pagina = int(params["cursor"][0][1:]) if "cursor" in params else 0
    trozo = items[pagina * tam:(pagina + 1) * tam]
    return 200, {"data": trozo, "cursor": {"next": "p%d" % (pagina + 1), "previous": None}}
