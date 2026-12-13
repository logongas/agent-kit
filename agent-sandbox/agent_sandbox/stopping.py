"""`stop <dir>`: para una ejecución desde otra terminal.

    agent-sandbox.sh stop <dir>

Hace lo mismo que un Ctrl+C en la terminal del `run`: el vigilante recoge `native/`, escribe `result.json`
con `stopped` (4) y borra la VM. Sigue este orden:

1. `status.load_status(<dir>)`: si `<dir>` no es una carpeta de resultados, `UsageError`: código 2.
2. Bajo el cerrojo del registro (el mismo orden que `status`, para que lo que se decide sea lo último):
   - **Ya acabó** (`result.json` válido, o `status.json` en un estado final): lo dice, con su estado, y sale
     con 0 sin tocar nada.
   - **El vigilante**: el pid sale de la entrada del registro (`entry.watcher`), nunca de `status.json` sin
     comprobar. Si no hay entrada (se perdió, otro `XDG_STATE_HOME`), se usa el de `status.json` **solo si**
     su `host` es esta máquina, trae `pid_start` y `registry.watcher_alive` lo confirma. Antes de mandar nada
     se comprueba que el pid sigue siendo ese proceso (`watcher_alive(pid, pid_start)`: así no se señala un
     pid reutilizado) y el SIGTERM va **solo a ese pid**, no a su grupo.
   - **Si no hay vigilante que señalar** (no vive, es huérfano, o no se puede confirmar quién es): no se
     señala a nadie; se limpia como una huérfana pero con `stopped` (`registry.finish_entry`: borra su VM,
     deja `result.json` y el `status.json` final y quita la entrada) y se dice.
3. Con el SIGTERM mandado (ya sin cerrojo: el vigilante lo necesita para quitar su entrada) se sondea cada
   `POLL_S` hasta `WAIT_S` (2 minutos) a que aparezca `result.json`:
   - aparece: el vigilante lo ha hecho todo (recoger, `stopped`, borrar la VM). Se espera unos segundos
     (`SETTLE_S`) a que deje `status.json` final y quite su entrada, y se dice el estado que quedó;
   - el vigilante muere sin escribirlo: se limpia como una huérfana con `stopped`;
   - pasan los `WAIT_S` con el vigilante vivo y sin `result.json`: **no se mata**. Primero se le manda un
     segundo SIGTERM (para el vigilante, el segundo aviso es «salta la recogida y borra la VM ya») y se
     espera `NUDGE_S` más. Si sigue sin responder, es lo de «no responde» de la especificación: se borra la
     VM y se limpia como una huérfana con `stopped`, y se avisa de que el vigilante sigue vivo.

**Decisión sobre el vigilante que no responde.** Se quita su entrada del registro aunque siga vivo: si no, un
vigilante colgado dejaría el proyecto en `busy` para siempre, que es justo lo que se quiere arreglar con
`stop`. El riesgo es que el vigilante reviva y escriba su `result.json` después del de `stop`: los dos dicen
`stopped` (el suyo, por el SIGTERM que ya recibió) y los dos se escriben de forma atómica, así que lo peor es
que gane el suyo, más completo; su `release()` de la entrada es idempotente. Solo si ya iba a acabar con otro
estado (por ejemplo, `completed` justo en ese momento) puede pisar al de `stop`.

**Código de salida.**

- `0`: la ejecución quedó parada o ya había acabado (cualquiera que fuera su estado).
- `1`: no se ha podido señalar al vigilante (`PermissionError`: es de otro usuario) o se dejó de esperar con
  Ctrl+C (la parada sigue su curso: se mira con `status`).
- `2`: argumentos mal o `<dir>` no es una ejecución.
- `5`: se ha cerrado la ejecución, pero no se ha podido borrar su VM (sbx caído...): su entrada se queda en el
  registro y se reintenta la próxima vez (también con `sbx rm --force`).

Los mensajes, por stdout; los avisos, por stderr.
"""

import os
import signal
import socket
import sys
import time

from . import output as out, registry, reporting, result as result_mod, status as status_mod

EXIT_OK = 0
EXIT_NOT_STOPPED = 1
EXIT_INFRA = status_mod.EXIT_CODES[status_mod.INFRA_ERROR]

# Cada cuánto se mira si ya hay `result.json`, cuánto se espera al vigilante y los márgenes que siguen.
POLL_S = 0.5
WAIT_S = 120.0
NUDGE_S = 15.0
SETTLE_S = 5.0

FINAL_STATES = frozenset(status_mod.EXIT_CODES)

ERROR_NO_WATCHER = (
    "Parada con «stop» (%s): se ha borrado su VM y se ha cerrado la ejecución "
    "sin recoger la conversación. Último estado conocido: %s."
)
ERROR_UNRESPONSIVE = (
    "Parada con «stop»: el vigilante (pid %s) no respondió al SIGTERM en %d s, así que se ha borrado su VM y "
    "se ha cerrado la ejecución sin recoger la conversación. Último estado conocido: %s."
)


def _say(text, stream):
    stream.write(text)
    stream.flush()


def _text(value):
    return value if isinstance(value, str) and value else None


def _int(value):
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _state_line(result, state):
    """`estado X, código de salida N` de una ejecución acabada."""
    return "estado %s, código de salida %d" % (state, reporting._exit_code(result, state))


def _target(entry, st):
    """`(pid, pid_start, None)` del vigilante al que mandar la parada, o `(None, None, motivo)` si no hay a quién
    (con el motivo para decirlo). Lo hace con el cerrojo cogido."""
    if entry is not None:
        if registry.watcher_alive(entry.pid, entry.pid_start):
            return entry.pid, entry.pid_start, None
        return None, None, "su vigilante (pid %s) ya no vive" % entry.pid
    watcher = st.get("watcher") if isinstance(st.get("watcher"), dict) else {}
    pid, pid_start, host = _int(watcher.get("pid")), _int(watcher.get("pid_start")), watcher.get("host")
    if pid is None:
        return None, None, "no está en el registro y status.json no dice quién la vigila"
    if host != socket.gethostname():
        return None, None, "no está en el registro y su vigilante es de otra máquina (%s)" % (host or "?")
    if pid_start is None:
        return None, None, "no está en el registro y status.json no trae el inicio de su vigilante (pid %s)" % pid
    if not registry.watcher_alive(pid, pid_start):
        return None, None, "no está en el registro y su vigilante (pid %s) ya no vive" % pid
    return pid, pid_start, None


def _entry_from_status(output, st):
    """Una `Entry` hecha con lo que dice `status.json`, para limpiar una ejecución que no está en el registro."""
    watcher = st.get("watcher") if isinstance(st.get("watcher"), dict) else {}
    return registry.Entry(
        output=output, project=_text(st.get("project")) or output, agent=_text(st.get("agent")) or "",
        sandbox=_text(st.get("sandbox")), watcher={"pid": _int(watcher.get("pid")) or 0, "pid_start": _int(watcher.get("pid_start"))},
        started_at=_text(st.get("started_at")) or "",
    )


def _close_as_orphan(output, entry, st, error, stdout, stderr):
    """Limpia la ejecución como una huérfana con `stopped` (con el cerrojo cogido) y devuelve el código de salida."""
    cleanup = registry.finish_entry(entry or _entry_from_status(output, st), status_mod.STOPPED, error)
    if getattr(cleanup, "keep_entry", False):
        _say("Aviso: la ejecución se ha cerrado como %s, pero no se ha podido borrar su VM (%s): sigue registrada y "
             "se reintentará la próxima vez (también puedes borrarla con «sbx rm --force %s»).\n"
             % (cleanup.state, (entry.sandbox if entry else None) or st.get("sandbox") or "?",
                (entry.sandbox if entry else None) or st.get("sandbox") or "<sandbox>"), stderr)
        return EXIT_INFRA
    _say("La ejecución ha quedado parada: %s.\n" % _state_line(None, cleanup.state), stdout)
    return EXIT_OK


def _recheck_finished(output):
    """El `result.json` válido de ahora mismo, o `None` (con el cerrojo cogido)."""
    return reporting._load_result(output)[0]


def _wait_for_result(output, pid, pid_start, *, wait_s, poll_s, nudge_s, stderr):
    """Sondea hasta que aparece `result.json` (`"done"`), el vigilante muere (`"dead"`) o no responde
    (`"unresponsive"`: pasaron `wait_s` y, tras un segundo SIGTERM, `nudge_s` más)."""
    inicio = time.monotonic()
    nudged = False
    while True:
        if reporting._load_result(output)[0] is not None:
            return "done"
        if not registry.watcher_alive(pid, pid_start):
            return "dead"
        transcurrido = time.monotonic() - inicio
        if not nudged and transcurrido >= wait_s:
            nudged = True
            _say("Aviso: el vigilante (pid %s) no ha respondido en %d s. Le mando un segundo SIGTERM (que salta la "
                 "recogida y borra la VM ya) y espero %d s más; no lo mataré a la fuerza.\n" % (pid, wait_s, nudge_s), stderr)
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass  # murió justo ahora: la próxima vuelta lo ve
        elif nudged and transcurrido >= wait_s + nudge_s:
            return "unresponsive"
        time.sleep(poll_s)


def _settle(output, pid, pid_start, *, settle_s, poll_s):
    """Con `result.json` ya escrito, espera a que el vigilante deje `status.json` final y quite su entrada
    (unos segundos como mucho) y, si murió dejándola, la limpia (`finish_entry` no pisa el `result.json`)."""
    fin = time.monotonic() + settle_s
    while time.monotonic() < fin:
        if not registry.watcher_alive(pid, pid_start):
            break
        try:
            final = status_mod.load_status(output)["state"] in FINAL_STATES
        except Exception:
            final = False
        if final and registry.find_entry(output) is None:
            break
        time.sleep(min(poll_s, 0.1))
    with registry.lock():
        entry = registry.find_entry(output)
        if entry is not None and registry.is_orphan(entry):
            registry.finish_entry(entry)


def _report_done(output, stdout, stderr):
    result = reporting._load_result(output)[0]
    state = result["status"] if result else status_mod.STOPPED
    if state == status_mod.STOPPED:
        _say("La ejecución ha quedado parada: %s.\n" % _state_line(result, state), stdout)
    else:
        _say("La ejecución ya estaba acabando cuando llegó la parada: %s.\n" % _state_line(result, state), stdout)
    return EXIT_OK


def stop_run(output, *, stdout=None, stderr=None, wait_s=WAIT_S, poll_s=POLL_S, nudge_s=NUDGE_S, settle_s=SETTLE_S):
    """Para la ejecución de `output` y devuelve el código de salida (ver el docstring del módulo).

    `UsageError` si `output` no es una carpeta de resultados. Los tiempos son para los tests.
    """
    stdout = sys.stdout if stdout is None else stdout
    stderr = sys.stderr if stderr is None else stderr
    output = os.path.realpath(os.fspath(output))
    status_mod.load_status(output)  # UsageError si no es una ejecución
    try:
        return _stop(output, stdout, stderr, wait_s, poll_s, nudge_s, settle_s)
    except KeyboardInterrupt:  # Ctrl+C esperando: se deja de esperar, la parada sigue
        _say("Dejo de esperar. La parada sigue su curso: mira «agent-sandbox.sh status %s».\n" % output, stderr)
        return EXIT_NOT_STOPPED


def _stop(output, stdout, stderr, wait_s, poll_s, nudge_s, settle_s):
    with registry.lock():
        st = status_mod.load_status(output)  # lo último, ya con el cerrojo (UsageError si desapareció)
        result, motivo = reporting._load_result(output)
        state = result["status"] if result else st["state"]
        if result is not None or state in FINAL_STATES:
            if result is None:
                _say("Aviso: la ejecución ha acabado (%s) pero %s.\n" % (state, motivo or "no hay %s" % out.RESULT), stderr)
            _say("La ejecución ya había acabado: %s. No se ha tocado nada.\n" % _state_line(result, state), stdout)
            return EXIT_OK

        entry = registry.find_entry(output)
        pid, pid_start, sin_vigilante = _target(entry, st)
        if pid is not None:
            try:
                os.kill(pid, signal.SIGTERM)  # solo a ese pid, no a su grupo
            except ProcessLookupError:
                sin_vigilante = "su vigilante (pid %s) ya no vive" % pid
            except PermissionError:
                _say("Error: no se puede mandar SIGTERM al vigilante (pid %s): es de otro usuario.\n" % pid, stderr)
                return EXIT_NOT_STOPPED
        if pid is None or sin_vigilante is not None:
            _say("No hay un vigilante al que mandar la parada (%s): se limpia como una huérfana, con estado stopped.\n"
                 % sin_vigilante, stdout)
            return _close_as_orphan(output, entry, st, ERROR_NO_WATCHER % (sin_vigilante, state), stdout, stderr)

    _say("Mandado SIGTERM al vigilante (pid %s). Espero a que recoja la conversación, deje la ejecución como "
         "stopped y borre la VM (hasta %d s)...\n" % (pid, wait_s), stdout)
    veredicto = _wait_for_result(output, pid, pid_start, wait_s=wait_s, poll_s=poll_s, nudge_s=nudge_s, stderr=stderr)
    if veredicto == "done":
        _settle(output, pid, pid_start, settle_s=settle_s, poll_s=poll_s)
        return _report_done(output, stdout, stderr)

    with registry.lock():
        if _recheck_finished(output) is not None:  # acabó justo ahora
            pass
        else:
            st = status_mod.load_status(output)
            entry = registry.find_entry(output)
            if veredicto == "dead":
                _say("El vigilante (pid %s) murió sin dejar %s: se limpia como una huérfana, con estado stopped.\n"
                     % (pid, out.RESULT), stdout)
                error = ERROR_NO_WATCHER % ("el vigilante (pid %s) murió sin acabarla" % pid, st.get("state"))
            else:
                _say("Aviso: el vigilante (pid %s) sigue vivo pero no responde: no se mata. Se borra la VM y se "
                     "limpia como una huérfana, con estado stopped.\n" % pid, stderr)
                error = ERROR_UNRESPONSIVE % (pid, wait_s + nudge_s, st.get("state"))
            return _close_as_orphan(output, entry, st, error, stdout, stderr)
    _settle(output, pid, pid_start, settle_s=settle_s, poll_s=poll_s)
    return _report_done(output, stdout, stderr)


def cmd_stop(args):
    """`stop <dir>`: ver el docstring del módulo."""
    return stop_run(args.dir)
