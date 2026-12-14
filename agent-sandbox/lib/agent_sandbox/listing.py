"""`list`: las ejecuciones en marcha de la máquina, desde cualquier terminal.

    agent-sandbox.sh list

1. `registry.live_entries()`: bajo el cerrojo del registro limpia las huérfanas (como en `busy` y `status`:
   borra su VM, deja `result.json` con `infra_error` y quita la entrada) y devuelve las vivas.
2. Una tabla con cada una: carpeta de resultados, proyecto, agente, estado y cuándo empezó (hora local y
   «hace X»). El estado sale del `status.json` de cada ejecución; `waiting_answer` va resaltado
   (`← espera respuesta`) y, debajo de la tabla, la pregunta pendiente de cada una con cómo contestarla. Si
   su `status.json` no se puede leer, el estado es `desconocido` y la fila sale igual. Sin ejecuciones:
   «No hay ejecuciones en marcha.».
3. Los avisos (por stderr):
   - **A reintentar**: entradas huérfanas que la limpieza no ha podido quitar porque no pudo borrar su VM
     (siguen en el registro, no cuentan como en marcha y se reintentarán en la próxima orden).
   - **Restos**: sandboxes `agent-sandbox-*` de `sbx ls --json` que no son de ninguna entrada del registro
     (ni de una de las «a reintentar»). Un sandbox que no empieza por `agent-sandbox-` (los `claude-*` de la
     persona, los `sf-*` de la Software Factory...) nunca se considera resto. `setup` los borra.
   - Si `sbx ls` falla (sbx no instalado, daemon parado), se avisa de que no se han podido comprobar los
     restos.

**Por qué no hay falsos restos de un `run` que está arrancando.** `Execution` apunta el nombre de su VM en la
entrada (`claim.set_sandbox`) *antes* de `sbx create`, así que un sandbox que existe ya tiene su nombre en
el registro; una entrada con `sandbox: null` todavía no tiene VM. Para las dos carreras que quedan, `list`
lee `sbx ls` **antes** que el registro (una VM que `ls` ve ya estaba apuntada cuando se lee el registro) y
vuelve a mirar `sbx ls` para los candidatos (una ejecución que acabó entre las dos lecturas ya habrá
borrado su VM y quitado su entrada).

Siempre sale con 0: la tabla ya se ha enseñado y los avisos son solo informativos.
"""

import os
import sys
from datetime import datetime, timezone

from . import output as out, questions, registry, result as result_mod, sbx, status as status_mod, vm as vm_mod
from .errors import UsageError

EXIT_OK = 0

UNKNOWN = "desconocido"
WAITING_NOTE = "← espera respuesta"
HEADERS = ("CARPETA", "PROYECTO", "AGENTE", "ESTADO", "EMPEZÓ")
MAX_QUESTION = 100


def _say(text, stream):
    stream.write(text)
    stream.flush()


def _short(path):
    """La ruta con `~` en lugar de la carpeta personal, para que la tabla se lea mejor."""
    home = os.path.expanduser("~")
    if home and home != os.sep:
        if path == home:
            return "~"
        if path.startswith(home + os.sep):
            return "~" + path[len(home):]
    return path


def _parse_iso(text):
    try:
        return datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def format_started(started_at, now):
    """`2026-12-12 11:40:36 (hace 3 min 07 s)`: la hora local y el tiempo transcurrido; el texto tal cual si no se entiende."""
    inicio = _parse_iso(started_at)
    if inicio is None:
        return started_at or "?"
    local = inicio.astimezone().strftime("%Y-%m-%d %H:%M:%S")
    ahora = _parse_iso(now)
    if ahora is None:
        return local
    ms = max(0, int((ahora - inicio).total_seconds() * 1000))
    return "%s (hace %s)" % (local, result_mod.format_duration(ms))


def _status_of(entry):
    """El `status.json` de la ejecución (un dict), o `None` si no se puede leer."""
    try:
        return status_mod.load_status(entry.output)
    except UsageError:
        return None


def _pending(entry, st):
    """`(id, texto)` de la pregunta pendiente de una ejecución que espera, o `(id, None)` si no se encuentra."""
    identificador = st.get("pending_question") if st else None
    try:
        pregunta = questions.pending_question(questions.questions_dir(entry.output))
        if pregunta is None:
            return identificador, None
        texto = " ".join(str(pregunta["questions"][0]["question"]).split())
        if len(texto) > MAX_QUESTION:
            texto = texto[:MAX_QUESTION - 1] + "…"
        return pregunta.get("id") or identificador, texto
    except (OSError, ValueError, KeyError, TypeError, IndexError):
        return identificador, None


def build_rows(entries, now):
    """`(filas, esperando)`: las filas de la tabla (tuplas de textos) y, por cada ejecución que espera,
    `(entrada, id, pregunta)`."""
    filas, esperando = [], []
    for entry in entries:
        st = _status_of(entry)
        estado = st["state"] if st else UNKNOWN
        if estado == status_mod.WAITING_ANSWER:
            esperando.append((entry,) + _pending(entry, st))
            estado = "%s %s" % (estado, WAITING_NOTE)
        started = entry.started_at or (st or {}).get("started_at")
        filas.append((
            _short(entry.output), _short(entry.project), entry.agent or "?", estado, format_started(started, now),
        ))
    return filas, esperando


def render_table(filas):
    """La tabla (líneas, sin espacios sobrantes al final) con su cabecera y las columnas alineadas."""
    todas = [HEADERS] + list(filas)
    anchos = [max(len(fila[i]) for fila in todas) for i in range(len(HEADERS))]
    return ["  ".join(c.ljust(a) for c, a in zip(fila, anchos)).rstrip() for fila in todas]


def render_waiting(esperando):
    lineas = ["", "Esperan una respuesta:"]
    for entry, identificador, texto in esperando:
        lineas.append("  %s" % _short(entry.output))
        if texto:
            lineas.append("    Pregunta %s: %s" % (identificador or "?", texto))
        else:
            lineas.append("    Pregunta %s (no se encuentra su fichero en questions/)." % (identificador or "?"))
        lineas.append("    Para contestar: agent-sandbox.sh answer %s" % entry.output)
    return lineas


def _names(entries):
    """Los nombres de sandbox de unas entradas (sin los `None`: todavía no tienen VM)."""
    return {e.sandbox for e in entries if e.sandbox}


def _agent_sandbox_names(items):
    return {s.get("name") for s in items if isinstance(s, dict) and isinstance(s.get("name"), str)
            and s["name"].startswith(vm_mod.NAME_PREFIX)}


def _retry(entradas, live_outputs):
    return [e for e in entradas if e.output not in live_outputs and registry.is_orphan(e)]


def find_leftovers(live_outputs, *, purge=True):
    """`(restos, a_reintentar)`.

    - `restos`: los nombres (ordenados) de los sandboxes `agent-sandbox-*` de `sbx ls` que no son de ninguna
      entrada del registro.
    - `a_reintentar`: las entradas huérfanas que siguen en el registro (porque no se pudo borrar su VM); no
      están en `live_outputs` (las salidas de las ejecuciones vivas de la tabla).

    Lanza `sbx.SbxError` si `sbx ls` falla. El orden de las lecturas es el del docstring del módulo. `purge` es el de
    `registry.load_entries` (`False`: no toca el registro).
    """
    candidatos = _agent_sandbox_names(sbx.ls())  # antes que el registro
    entradas = registry.load_entries(purge=purge)
    a_reintentar = _retry(entradas, live_outputs)
    restos = candidatos - _names(entradas)
    if restos:
        restos &= _agent_sandbox_names(sbx.ls())  # los que ya se han ido (una ejecución que acaba) no cuentan
    return sorted(restos), a_reintentar


def render_retry(a_reintentar):
    uno = len(a_reintentar) == 1
    lineas = ["Aviso: %s sigue%s en el registro porque no se ha podido borrar %s (se reintentará en la "
              "próxima orden que limpie huérfanas):"
              % ("1 ejecución huérfana" if uno else "%d ejecuciones huérfanas" % len(a_reintentar),
                 "" if uno else "n", "su VM" if uno else "sus VM")]
    for entry in a_reintentar:
        lineas.append("  %s (VM %s)" % (_short(entry.output), entry.sandbox or "?"))
    return lineas


def render_leftovers(restos):
    uno = len(restos) == 1
    lineas = ["Aviso: %s de agent-sandbox que no %s de ninguna ejecución en marcha (restos de una ejecución "
              "que murió o de una limpieza que falló); «agent-sandbox.sh setup» %s borra:"
              % ("hay 1 sandbox" if uno else "hay %d sandboxes" % len(restos), "es" if uno else "son",
                 "lo" if uno else "los")]
    lineas.extend("  %s" % nombre for nombre in restos)
    return lineas


def list_run(*, stdout=None, stderr=None, now=None):
    """Lo que hace `list` (ver el docstring del módulo). Devuelve el código de salida (siempre 0).

    `now` (`AAAA-MM-DDTHH:MM:SSZ`) es para los tests.
    """
    stdout = sys.stdout if stdout is None else stdout
    stderr = sys.stderr if stderr is None else stderr
    now = now or out.utc_now()

    vivas = registry.live_entries()
    if vivas:
        filas, esperando = build_rows(vivas, now)
        lineas = render_table(filas)
        if esperando:
            lineas.extend(render_waiting(esperando))
        _say("\n".join(lineas) + "\n", stdout)
    else:
        _say("No hay ejecuciones en marcha.\n", stdout)

    live_outputs = {e.output for e in vivas}
    try:
        restos, a_reintentar = find_leftovers(live_outputs)
    except sbx.SbxError as error:
        _say("Aviso: no se han podido comprobar los restos de sandboxes (%s).\n" % error, stderr)
        restos, a_reintentar = [], _retry(registry.load_entries(), live_outputs)
    if a_reintentar:
        _say("\n".join(render_retry(a_reintentar)) + "\n", stderr)
    if restos:
        _say("\n".join(render_leftovers(restos)) + "\n", stderr)
    return EXIT_OK


def cmd_list(args):
    """`list`: ver el docstring del módulo."""
    return list_run()
