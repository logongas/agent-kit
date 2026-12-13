"""`status <dir>`: enseña el estado de una ejecución (en marcha, esperando o acabada), desde otra terminal.

    agent-sandbox.sh status <dir>

Sigue este orden:

1. `status.load_status(<dir>)`: si `<dir>` no es una carpeta de resultados (no existe, no tiene un `status.json`
   válido), `UsageError`: código 2.
2. Bajo el cerrojo del registro, si la ejecución está en él y su vigilante no vive (huérfana), se limpia como
   en `busy` o `list` (`registry.finish_entry`: borra su VM, deja `result.json` con `infra_error` y el
   `status.json` final, quita la entrada). Si el borrado de su VM falla, la entrada se retiene para reintentarlo
   (la ejecución sigue contando como huérfana, pero ya con su estado final) y se dice.
3. Se vuelve a leer `status.json` (y `result.json`) **después** de coger el cerrojo: así lo que se enseña es lo
   último, también si la ejecución acaba justo ahora (escribe `result.json` y `status.json` antes de quitar
   su entrada del registro).

**Qué se enseña (stdout).**

- En marcha o esperando: `Estado`, agente, proyecto, carpeta de resultados, sandbox, `Empezó` (con el tiempo
  transcurrido) y el pid del vigilante. Si espera una respuesta (`waiting_answer`), la pregunta pendiente tal
  como la enseña `answer` (`human.render_header` y `human.render_question`, sin pedir respuesta) y cómo contestarla.
- Acabada: el resumen de `result.json` (`result.format_summary`: estado, coste, tiempo y modelo) más el código de
  salida, los ficheros cambiados y el error si lo hay (de un `exec`, el código de la orden en vez de coste, modelo y
  ficheros), y luego agente, proyecto, carpeta, sandbox y cuándo empezó
  y acabó. Una ejecución acabada sin `result.json` (o con uno roto) se enseña con lo que diga `status.json` y un
  aviso (stderr).

**Código de salida.**

- `0`: en marcha o esperando.
- El `exit_code` de la ejecución si ha acabado (el del `result.json`; si no se puede leer, el de la tabla de
  estados para el `state` de `status.json`, o `5` si ese estado no se conoce).
- `2`: argumentos mal o `<dir>` no es una ejecución (los da `cli.main` con `UsageError`).
- Una ejecución que `status.json` dice que sigue (`running`/`waiting_answer`) pero **no está en el registro de
  esta máquina** es un caso raro (su entrada se perdió, otro `XDG_STATE_HOME`, otra máquina). No se miente sobre
  su estado: se enseña el de `status.json` y se avisa por stderr. Si el vigilante de `status.json` es de esta
  máquina y no vive, la ejecución murió sin acabar: se dice y sale con `5` (como una huérfana; un `status`
  en un bucle no se quedaría esperando para siempre). Si vive, o es de otra máquina y no se puede comprobar,
  se avisa y sale con `0`.

Avisos y errores, por stderr; lo demás, por stdout.
"""

import os
import socket
import sys
from datetime import datetime, timezone

from . import human, output as out, questions, registry, result as result_mod, status as status_mod

EXIT_OK = 0
EXIT_INFRA = status_mod.EXIT_CODES[status_mod.INFRA_ERROR]

FINAL_STATES = frozenset(status_mod.EXIT_CODES)

_STATE_NOTES = {
    status_mod.RUNNING: "en marcha",
    status_mod.WAITING_ANSWER: "esperando una respuesta",
}


def _parse_iso(text):
    try:
        return datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def _elapsed_ms(started_at, now):
    """Los milisegundos entre `started_at` y `now` (ambos `AAAA-MM-DDTHH:MM:SSZ`), o `None` si no se saben."""
    inicio, fin = _parse_iso(started_at), _parse_iso(now)
    if inicio is None or fin is None:
        return None
    return max(0, int((fin - inicio).total_seconds() * 1000))


def _text(value):
    return value if isinstance(value, str) and value else None


def _load_result(output):
    """`(result, motivo)`: el `result.json` si es válido (un objeto con `status` conocido), o `(None, motivo)`
    con el motivo de no usarlo (`None` si simplemente no existe)."""
    try:
        data = out.read_json(os.path.join(output, out.RESULT))
    except FileNotFoundError:
        return None, None
    except (OSError, ValueError):
        return None, "%s no se puede leer" % out.RESULT
    if not isinstance(data, dict) or data.get("status") not in FINAL_STATES:
        return None, "%s no es válido" % out.RESULT
    return data, None


def _exit_code(result, state):
    """El código de salida de una ejecución acabada: `exit_code` del resultado, o el de su estado, o 5."""
    code = result.get("exit_code") if result else None
    if isinstance(code, int) and not isinstance(code, bool):
        return code
    return status_mod.EXIT_CODES.get(state, EXIT_INFRA)


def _watcher_verdict(st):
    """Para una ejecución sin entrada en el registro: `False` si su vigilante (el de `status.json`) es de esta
    máquina y ya no vive; `True` si vive; `None` si no se puede comprobar (otra máquina o sin datos)."""
    watcher = st.get("watcher")
    if not isinstance(watcher, dict) or not isinstance(watcher.get("pid"), int):
        return None
    host = watcher.get("host")
    if not isinstance(host, str) or host != socket.gethostname():
        return None
    pid_start = watcher.get("pid_start")
    return registry.watcher_alive(watcher["pid"], pid_start if isinstance(pid_start, int) else None)


def _say(text, stream):
    stream.write(text)
    stream.flush()


def _header_lines(output, st, entry, *, finished, result, now):
    """Agente, proyecto, carpeta, sandbox y fechas: lo común a una ejecución en marcha y a una acabada."""
    agent = _text((result or {}).get("agent")) or _text(st.get("agent")) or (entry.agent if entry else None)
    project = _text((result or {}).get("project")) or _text(st.get("project")) or (entry.project if entry else None)
    sandbox = _text(st.get("sandbox")) or (entry.sandbox if entry else None)
    started = _text((result or {}).get("started_at")) or _text(st.get("started_at")) or (entry.started_at if entry else None)
    lineas = [
        "Agente: %s" % (agent or "?"),
        "Proyecto: %s" % (project or "?"),
        "Resultados: %s" % output,
    ]
    if sandbox:
        lineas.append("Sandbox: %s" % sandbox)
    if finished:
        lineas.append("Empezó: %s" % (started or "?"))
        terminado = _text((result or {}).get("finished_at"))
        if terminado:
            lineas.append("Acabó: %s" % terminado)
    else:
        desde = _elapsed_ms(started, now)
        lineas.append("Empezó: %s%s" % (started or "?", " (hace %s)" % result_mod.format_duration(desde) if desde is not None else ""))
    return lineas


def _question_lines(output, st):
    """Las líneas con la pregunta pendiente, como las enseña `answer`."""
    pregunta = questions.pending_question(questions.questions_dir(output))
    if pregunta is None:
        return ["", "Pregunta pendiente: %s (no se encuentra su fichero en questions/)." % (st.get("pending_question") or "?")]
    lineas = human.render_header(pregunta)
    entradas = pregunta["questions"]
    for n, entry in enumerate(entradas, start=1):
        lineas.extend(human.render_question(entry, n, len(entradas)))
    lineas.append("")
    lineas.append("Para contestar: agent-sandbox.sh answer %s" % output)
    return lineas


def _clean_orphan(entry, stderr):
    """Limpia la entrada huérfana (con el cerrojo cogido) y devuelve su `Cleanup`."""
    cleanup = registry.finish_entry(entry)
    _say("Aviso: la ejecución quedó huérfana: su vigilante (pid %s) murió sin acabarla. Se ha cerrado como %s.\n"
         % (entry.pid, cleanup.state), stderr)
    if not getattr(cleanup, "vm_deleted", True):
        _say("Aviso: no se ha podido borrar su VM (%s): sigue registrada y se reintentará la próxima vez "
             "(también puedes borrarla con «sbx rm --force»).\n" % (entry.sandbox or "?"), stderr)
    return cleanup


def status_run(output, *, stdout=None, stderr=None, now=None):
    """Enseña el estado de la ejecución de `output` y devuelve el código de salida (ver el docstring del módulo).

    `UsageError` si `output` no es una carpeta de resultados. `now` (`AAAA-MM-DDTHH:MM:SSZ`) es para los tests.
    """
    stdout = sys.stdout if stdout is None else stdout
    stderr = sys.stderr if stderr is None else stderr
    output = os.path.realpath(os.fspath(output))
    status_mod.load_status(output)  # UsageError si no es una ejecución

    with registry.lock():
        entry = registry.find_entry(output)
        orphan = entry is not None and registry.is_orphan(entry)
        if orphan:
            _clean_orphan(entry, stderr)
    st = status_mod.load_status(output)  # lo último, ya con la limpieza hecha (UsageError si desapareció)
    result, motivo = _load_result(output)
    state = result["status"] if result else st["state"]
    finished = result is not None or state in FINAL_STATES
    now = now or out.utc_now()

    if finished:
        if result is None:
            _say("Aviso: la ejecución ha acabado (%s) pero %s: se enseña lo que dice %s.\n"
                 % (state, motivo or "no hay %s" % out.RESULT, out.STATUS), stderr)
        lineas = _finished_lines(output, st, entry, result, state, now)
        _say("\n".join(lineas) + "\n", stdout)
        return _exit_code(result, state)

    lineas = ["Estado: %s%s" % (state, " (%s)" % _STATE_NOTES[state] if state in _STATE_NOTES else "")]
    lineas.extend(_header_lines(output, st, entry, finished=False, result=None, now=now))
    watcher = st.get("watcher") if isinstance(st.get("watcher"), dict) else {}
    pid = watcher.get("pid") if isinstance(watcher.get("pid"), int) else (entry.pid if entry else None)
    if pid is not None:
        lineas.append("Vigilante: pid %s" % pid)
    if state == status_mod.WAITING_ANSWER:
        lineas.extend(_question_lines(output, st))
    _say("\n".join(lineas) + "\n", stdout)

    if entry is None:  # no está en el registro de esta máquina, pero status.json dice que sigue
        viva = _watcher_verdict(st)
        if viva is False:
            _say("Aviso: la ejecución no está en el registro y su vigilante (pid %s) ya no vive: murió sin acabar, "
                 "aunque %s siga diciendo «%s». No hay %s.\n" % (pid, out.STATUS, state, out.RESULT), stderr)
            return EXIT_INFRA
        _say("Aviso: la ejecución no está en el registro de esta máquina, así que no se puede asegurar que siga "
             "en marcha (puede haber muerto sin acabar). Se enseña lo que dice %s.\n" % out.STATUS, stderr)
    return EXIT_OK


def _finished_lines(output, st, entry, result, state, now):
    is_exec = result is not None and "command_exit_code" in result
    if result is not None:
        resumen = result_mod.format_exec_summary if is_exec else result_mod.format_summary
        lineas = resumen(result).split("\n")
    else:
        lineas = ["Estado: %s" % state]
    lineas.append("Código de salida: %d" % _exit_code(result, state))
    if result is not None:
        if not is_exec:
            files = result.get("files_changed")
            lineas.append("Ficheros cambiados: %s" % (files if isinstance(files, int) else "?"))
        error = _text(result.get("error"))
        if error:
            lineas.append("Error: %s" % error)
    lineas.extend(_header_lines(output, st, entry, finished=True, result=result, now=now))
    return lineas


def cmd_status(args):
    """`status <dir>`: ver el docstring del módulo."""
    return status_run(args.dir)
