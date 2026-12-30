"""El estado final de una ejecución y su `result.json` (formato en el contrato).

    estado, codigo, error = classify(outcome, exception=None, interrupted=False, ...)
    datos = build_result(ctx, estado=..., error=..., outcome=outcome, ...)   # dict, campos en el orden del contrato
    write_result(ctx, datos)                                                    # result.json, atómico
    texto = format_summary(datos)                                               # el resumen para la persona

Los estados (`status.py` tiene sus códigos de salida):

- `completed`: el `result` de Claude tiene `subtype` `success` y no `is_error`.
- `quota_exhausted`: `is_error` y `api_error == "usage_limit_reached"` o, si falta `api_error`, el
  `result` empieza por «You've hit your».
- `failed`: cualquier otro resultado del agente: un `result` de error, o el proceso acabó (con un código
  que no es 124 ni 125) sin llegar a dar `result`.
- Con `--terminal` no hay `result` y el estado sale del código de `claude` (`classify_terminal`): 0 es `completed`, 125
  `infra_error` y cualquier otro (el 124 también: no hay `timeout`) `failed`.
- `timeout`: el código 124 (el `timeout` de dentro de la VM) o el límite del host.
- `stopped`: alguien pidió parar (Ctrl+C, `stop`).
- `infra_error`: el código 125 (sbx no pudo lanzar la orden), un fallo de sbx o cualquier excepción
  no prevista (en `error` va cuál).

Con OpenCode (`outcome.opencode`, ver `RunOutcome`) el estado sale del `outcome` de la sesión (`classify_opencode`):
`succeeded` es `completed`; `failed` es `quota_exhausted` si su `error` es de cuota (`opencode.is_quota_error`: un `type`
de cuota, un 402 o un 429 que habla de cuota) y `failed` si no; `interrupted` sin que lo pidiera nadie es `failed`. Lo
que pidió parar (`stop`, Ctrl+C) o pasó el límite del host es `stopped` o `timeout` antes de mirar la sesión, como con
Claude. Sin sesión acabada, igual que Claude sin `result`: por el código del servidor.

Con `run --terminal` y OpenCode, las métricas salen de todas las sesiones (`opencode_terminal_numbers`) y llegan a
`build_result` como las de Claude (`terminal_metrics` y `terminal_final_message`).

Con OpenCode sin `--terminal`, `build_result` saca de la conversación recogida (`opencode_native.Conversation`) lo que Claude
da en su `result`: `final_message`, `turns` (los mensajes del asistente, subagentes incluidos), `duration_api_ms` y los
`models` (`opencode_metrics`); `tokens` y `cost_usd` suman la sesión principal y las hijas (`GET /api/session/<id>` no
incluye a los subagentes, pero sí el título que se genera al final). Sin conversación (no se pudo recoger), los de la sesión
principal tal como los dio la API.

Con `--then-prompt` hay hasta dos prompts (`PromptRun`), cada uno con su `RunOutcome`: `prompts` lleva los datos de cada
uno, los campos del gasto de arriba los suman (`null` si no se sabe el de alguno: una parte no es el total) y los demás
son los del último.

`exec` (una orden sin agente, `exec_cmd.py`) usa los mismos estados y códigos, con su propio `classify_exec`,
`build_exec_result` (sin campos de agente) y `format_exec_summary`.

Lo que no se sabe va a `null`: el contrato no omite campos. Sin `usage` o `modelUsage` (un timeout sin
`result`), `tokens` o `models` son `null`; un campo suelto que falta dentro de ellos, también.
"""

import os
import socket
from dataclasses import dataclass
from typing import Optional

from . import VERSION, claude, opencode, opencode_native, output as out, runner, status as status_mod

QUOTA_API_ERROR = "usage_limit_reached"
QUOTA_TEXT_PREFIX = "You've hit your"
ERROR_MAX = 300  # cuánto del texto del agente se copia en `error`

# Códigos del proceso del agente (los de `timeout` y `sbx exec`).
CODE_TIMEOUT = 124
CODE_NOT_LAUNCHED = 125


# --- estado ---------------------------------------------------------------------------------------


def quota_exhausted(result):
    """El `result` de Claude dice que se agotó la cuota (ver el docstring del módulo)."""
    if not result or not result.get("is_error"):
        return False
    api_error = result.get("api_error")
    if api_error:
        return api_error == QUOTA_API_ERROR
    texto = result.get("result")
    return isinstance(texto, str) and texto.startswith(QUOTA_TEXT_PREFIX)


def _short(text, limit=ERROR_MAX):
    text = " ".join(str(text).split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _stderr_note(outcome):
    cola = [l for l in (outcome.stderr_tail if outcome else []) if l.strip()]
    return " Stderr: %s" % _short(" | ".join(cola[-3:])) if cola else ""


def classify(outcome, *, exception=None, interrupted=False, timeout_s=None, host_limit_s=None, terminal=False,
             agent="claude"):
    """`(estado, error)` de una ejecución: el `RunOutcome` (o `None` si no llegó a haber), la excepción
    que la cortó (si la hubo), si se interrumpió con Ctrl+C sin que el runner lo viera y los límites
    que se pusieron (para el texto de `error`). `error` es `None` si no hay nada que decir. Con `terminal`
    (`run --terminal`) no hay evento `result`: ver `classify_terminal`."""
    if exception is not None:
        return status_mod.INFRA_ERROR, _describe_exception(exception)
    if outcome is None:
        if interrupted:
            return status_mod.STOPPED, "Interrumpido (Ctrl+C) antes de acabar."
        return status_mod.INFRA_ERROR, "La ejecución no llegó a lanzar el agente."
    if outcome.stop == runner.STOPPED:
        return status_mod.STOPPED, "Parado (%s)." % (outcome.stop_detail or "stop")
    if outcome.stop == runner.HOST_TIMEOUT:
        limite = "%d s" % host_limit_s if host_limit_s else "el del host"
        return status_mod.TIMEOUT, "Se pasó el límite del host (%s): se mató al agente." % limite
    if outcome.opencode is not None and outcome.opencode.get("outcome"):
        return classify_opencode(outcome.opencode)
    resultado = outcome.result
    if resultado is not None:
        if quota_exhausted(resultado):
            return status_mod.QUOTA_EXHAUSTED, "El agente agotó su cuota: %s" % _short(resultado.get("result") or "")
        if claude.result_ok(resultado):
            return status_mod.COMPLETED, None
        partes = ["El agente acabó con error (subtype %s)" % resultado.get("subtype")]
        if resultado.get("api_error_status") is not None:
            partes.append("api_error_status %s" % resultado["api_error_status"])
        texto = resultado.get("result")
        errores = resultado.get("errors")
        if not texto and isinstance(errores, list):  # sin `result` (`error_during_execution`), el motivo va en `errors`
            texto = "; ".join(e for e in errores if isinstance(e, str))
        if isinstance(texto, str) and texto.strip():
            return status_mod.FAILED, "%s: %s" % (", ".join(partes), _short(texto))
        return status_mod.FAILED, ", ".join(partes) + "."
    codigo = outcome.exit_code
    if terminal:
        return classify_terminal(codigo, agent)
    if codigo == CODE_TIMEOUT:
        limite = "%d s" % timeout_s if timeout_s else "el configurado"
        return status_mod.TIMEOUT, "El agente pasó --timeout (%s)." % limite
    if codigo == CODE_NOT_LAUNCHED:
        return status_mod.INFRA_ERROR, "sbx no pudo lanzar el agente (código 125).%s" % _stderr_note(outcome)
    if outcome.killed:
        return status_mod.FAILED, "El agente no acabó y se tuvo que matar, sin dar resultado.%s" % _stderr_note(outcome)
    return status_mod.FAILED, "El agente acabó (código %s) sin dar resultado.%s" % (codigo, _stderr_note(outcome))


def classify_terminal(codigo, agent="claude"):
    """`(estado, error)` de un `run --terminal` que acabó sin parada ni excepción: no hay evento `result`, así que
    sale del código de `sbx exec` (el del TUI de `agent`, `claude` u `opencode`). 0 es `completed`; 125 (sbx no pudo lanzarlo) es `infra_error`; cualquier
    otro, también el 124 (no hay `timeout` en este modo), es `failed` con el código en `error`."""
    if codigo == 0:
        return status_mod.COMPLETED, None
    if codigo == CODE_NOT_LAUNCHED:
        return status_mod.INFRA_ERROR, "sbx no pudo lanzar el agente (código 125)."
    nombre = "OpenCode" if agent == "opencode" else "Claude"
    if codigo is None:
        return status_mod.FAILED, "%s acabó sin que se pudiera saber su código de salida." % nombre
    return status_mod.FAILED, "%s acabó con el código %s." % (nombre, codigo)


def classify_opencode(info):
    """`(estado, error)` de una sesión de OpenCode acabada: `info` es `RunOutcome.opencode` con `outcome`.

    `succeeded` es `completed`. `failed` es `quota_exhausted` si el `error` (el de `session.execution.failed` o el del
    `idle`) es de cuota (`opencode.is_quota_error`) y `failed` si no, con el `error` de OpenCode (`tipo: mensaje`). Una
    sesión `interrupted` aquí no la paró agent-sandbox (`classify` mira antes `stop`): es `failed`.
    """
    fin = info.get("outcome")
    if fin == opencode.SUCCEEDED:
        return status_mod.COMPLETED, None
    detalle = opencode.error_text(info.get("error"))
    if fin == opencode.INTERRUPTED:
        return status_mod.FAILED, "La sesión de OpenCode se interrumpió sin que lo pidiera agent-sandbox%s" % (
            ": %s" % _short(detalle) if detalle else ".")
    if opencode.is_quota_error(info.get("error")):
        return status_mod.QUOTA_EXHAUSTED, "El agente agotó su cuota: %s" % _short(detalle)
    if detalle:
        return status_mod.FAILED, "OpenCode acabó con error: %s" % _short(detalle)
    return status_mod.FAILED, "OpenCode acabó con error (outcome %s)." % fin


def _describe_exception(exception):
    from . import sbx

    if isinstance(exception, opencode.OpenCodeError):
        return "Error de OpenCode: %s" % exception
    if isinstance(exception, sbx.SbxError):
        return "Error de sbx: %s" % exception
    return "Error interno de agent-sandbox: %s: %s" % (type(exception).__name__, exception)


# --- métricas del result de Claude -----------------------------------------------------------------


def _int(value):
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _number(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def _tokens(input_, output, cache_read, cache_write, reasoning):
    return {
        "input": _int(input_), "output": _int(output), "cache_read": _int(cache_read),
        "cache_write": _int(cache_write), "reasoning": _int(reasoning),
    }


def claude_result_fields(result):
    """`(permission_denials, agent_duration_ms, result_subtype, is_error)` del `result` de Claude (`None` donde no se
    sabe): las denegaciones se cuentan."""
    denegaciones = result.get("permission_denials")
    subtipo, es_error = result.get("subtype"), result.get("is_error")
    return (
        len(denegaciones) if isinstance(denegaciones, list) else None,
        _int(result.get("duration_ms")),
        subtipo if isinstance(subtipo, str) else None,
        es_error if isinstance(es_error, bool) else None,
    )


def tokens_from_usage(usage):
    """`tokens` del contrato desde el `usage` del `result` (o `None` si no hay): `reasoning` sale de
    `output_tokens_details.thinking_tokens`."""
    if not isinstance(usage, dict):
        return None
    detalles = usage.get("output_tokens_details")
    thinking = detalles.get("thinking_tokens") if isinstance(detalles, dict) else None
    return _tokens(
        usage.get("input_tokens"), usage.get("output_tokens"), usage.get("cache_read_input_tokens"),
        usage.get("cache_creation_input_tokens"), thinking,
    )


def models_from_usage(model_usage):
    """`models` del contrato desde `modelUsage` (o `None`): por modelo, sus `tokens` y su `cost_usd`."""
    if not isinstance(model_usage, dict):
        return None
    modelos = {}
    for nombre, uso in model_usage.items():
        uso = uso if isinstance(uso, dict) else {}
        modelos[nombre] = {
            "tokens": _tokens(
                uso.get("inputTokens"), uso.get("outputTokens"), uso.get("cacheReadInputTokens"),
                uso.get("cacheCreationInputTokens"), uso.get("thinkingTokens"),
            ),
            "cost_usd": _number(uso.get("costUSD")),
        }
    return modelos


def opencode_metrics(session, conv=None):
    """`(tokens, cost_usd, models)` del contrato de una ejecución de OpenCode.

    - `tokens` y `cost_usd`: lo de la sesión principal (`session`, la que dio `GET /api/session/<id>`; si hay conversación,
      la de su export, que es posterior) **más** lo de cada sesión hija (subagentes), que la principal no incluye. Una sesión
      sin números suma lo de sus mensajes. Lo de una sesión ya incluye el título que OpenCode genera al final (otro modelo).
    - `models`: por modelo (`proveedor/modelo`), la suma de los `tokens` y el `cost` de los mensajes del asistente de todas
      las sesiones (el título no está: por eso `models` puede sumar un poco menos que el total). Sin mensajes, un solo
      modelo, el de la sesión, con los totales.
    """
    if conv is None or conv.main is None:
        if not isinstance(session, dict):
            return None, None, None
        tokens, coste = opencode.session_tokens(session), opencode.session_cost(session)
        nombre = opencode.model_name(session.get("model"))
        modelos = {nombre: {"tokens": tokens, "cost_usd": coste}} if nombre else None
        return tokens, coste, modelos
    tokens, coste = None, None
    for n, sesion in enumerate(conv.sessions()):
        t, c = opencode_native.session_totals(sesion, session if n == 0 else None)
        tokens, coste = opencode_native.add_tokens(tokens, t), opencode_native.add_number(coste, c)
    modelos = {}
    for sesion in conv.sessions():
        for m in sesion.assistants():
            nombre = opencode.model_name(m.get("model"))
            if nombre:
                uso = modelos.setdefault(nombre, {"tokens": None, "cost_usd": None})
                uso["tokens"] = opencode_native.add_tokens(uso["tokens"], opencode_native.message_tokens(m))
                uso["cost_usd"] = opencode_native.add_number(uso["cost_usd"], opencode_native.message_cost(m))
    if not modelos:
        nombre = opencode.model_name((conv.main.info or session or {}).get("model"))
        modelos = {nombre: {"tokens": tokens, "cost_usd": coste}} if nombre else None
    else:
        for uso in modelos.values():
            uso["tokens"] = uso["tokens"] or _tokens(None, None, None, None, None)
    return tokens, coste, modelos


def opencode_terminal_numbers(conv):
    """Las métricas de un `run --terminal` con OpenCode, de todas sus sesiones (`opencode_native.load_every_session`), como
    un dict con los campos de `claude_metrics.Metrics`, con su mismo criterio:

    - `tokens` y `cost_usd`: la suma de los de cada sesión (principales, copias e hijas).
    - `models`: la de los mensajes del asistente y las compactaciones, por modelo.
    - `turns`: los mensajes del asistente de las sesiones principales. `duration_api_ms`: la de todos.
    - Sin la lista de sesiones no se sabe nada de las sumas; si faltan los mensajes de alguna (`complete`), lo que sale de
      ellos queda a `None` y queda lo que la API dice de cada sesión (`tokens` y `cost_usd`)."""
    numeros = dict.fromkeys(("tokens", "cost_usd", "models", "turns", "duration_api_ms"))
    if conv is None or conv.main is None or not conv.listed:
        return numeros
    tokens, coste, duracion, modelos = None, None, None, {}
    for sesion in conv.sessions():
        t, c = opencode_native.session_totals(sesion)
        tokens, coste = opencode_native.add_tokens(tokens, t), opencode_native.add_number(coste, c)
        for m in sesion.messages:
            if not isinstance(m, dict) or m.get("type") not in (
                    opencode_native.TYPE_ASSISTANT, opencode_native.TYPE_COMPACTION):
                continue
            if m.get("type") == opencode_native.TYPE_ASSISTANT:
                duracion = opencode_native.add_number(duracion, opencode_native.message_api_ms(m))
            nombre = opencode.model_name(m.get("model"))
            if nombre:
                uso = modelos.setdefault(nombre, {"tokens": _tokens(None, None, None, None, None), "cost_usd": None})
                uso["tokens"] = opencode_native.add_tokens(uso["tokens"], opencode_native.message_tokens(m))
                uso["cost_usd"] = opencode_native.add_number(uso["cost_usd"], opencode_native.message_cost(m))
    numeros.update(tokens=tokens, cost_usd=coste)
    if not conv.complete:
        return numeros
    if not modelos and tokens and any(tokens.values()):  # gasto sin ningún mensaje: el modelo de la sesión
        nombre = opencode.model_name((conv.main.info or {}).get("model"))
        if nombre:
            modelos = {nombre: {"tokens": tokens, "cost_usd": coste}}
    numeros.update(
        models=modelos, turns=sum(len(s.assistants()) for s in conv.mains()), duration_api_ms=duracion)
    return numeros


def opencode_conversation_numbers(conv):
    """`(final_message, turns, duration_api_ms)` de la conversación de OpenCode (`None` donde no se sabe): el último texto del
    agente en la sesión principal, los mensajes del asistente de todas las sesiones y la suma de lo que tardó cada uno."""
    if conv is None or conv.main is None:
        return None, None, None
    turnos, duracion = 0, None
    for sesion in conv.sessions():
        for m in sesion.assistants():
            turnos += 1
            duracion = opencode_native.add_number(duracion, opencode_native.message_api_ms(m))
    return opencode_native.final_message(conv.main), turnos, duracion


# --- los prompts de una ejecución ------------------------------------------------------------------


@dataclass
class PromptRun:
    """Un prompt que se ha lanzado: cómo acabó (`outcome`, o `None` si lo cortó una excepción), lo que tardó y su estado."""

    outcome: Optional[runner.RunOutcome]
    duration_ms: int
    status: Optional[str] = None


def _total(values):
    """La suma de `values`, o `None` si alguno no se sabe (una parte no es el total)."""
    values = list(values)
    return None if any(v is None for v in values) else sum(values)


def _total_tokens(items):
    if any(t is None for t in items):
        return None
    return {k: _total(t[k] for t in items) for k in items[0]}


def _total_models(items):
    if any(m is None for m in items):
        return None
    usos = {}
    for modelos in items:
        for nombre, uso in modelos.items():
            usos.setdefault(nombre, []).append(uso)
    return {
        nombre: {"tokens": _total_tokens([u["tokens"] for u in lista]), "cost_usd": _total(u["cost_usd"] for u in lista)}
        for nombre, lista in usos.items()
    }


def _prompt_numbers(outcome, conversation, terminal_metrics, terminal_final_message):
    """La respuesta final y el gasto de un prompt (los argumentos, los de `build_result`)."""
    resultado = (outcome.result if outcome is not None else None) or {}
    texto = resultado.get("result")
    modelos = models_from_usage(resultado.get("modelUsage"))
    tokens, coste = tokens_from_usage(resultado.get("usage")), _number(resultado.get("total_cost_usd"))
    turnos, duracion = _int(resultado.get("num_turns")), _int(resultado.get("duration_api_ms"))
    if terminal_metrics is not None:  # `--terminal`: sin evento `result`, lo de la conversación recogida
        tokens, coste, modelos = terminal_metrics.tokens, terminal_metrics.cost_usd, terminal_metrics.models
        turnos, duracion = terminal_metrics.turns, terminal_metrics.duration_api_ms
        texto = terminal_final_message
    if outcome is not None and outcome.opencode is not None:
        tokens, coste, modelos = opencode_metrics(outcome.opencode.get("session"), conversation)
        texto, turnos, duracion = opencode_conversation_numbers(conversation)
    return {
        "final_message": texto if isinstance(texto, str) else None, "models": modelos, "tokens": tokens,
        "cost_usd": coste, "turns": turnos, "duration_api_ms": duracion,
    }


# --- result.json ---------------------------------------------------------------------------------


def build_result(
    ctx, *, estado, error, outcome=None, started_at, finished_at, duration_ms,
    agent_version=None, sbx_version=None, host=None, git_branch=None, git_commit=None,
    session_id=None, questions=0, waiting_ms=0, questions_supported=True,
    conversation=None, git_commit_end=None, commits=None, terminal_metrics=None, terminal_final_message=None,
    prompts=None,
):
    """El `result.json` como dict, con los campos en el orden del contrato (`schema_version` primero lo
    pone `output.dump_json`). Lo que no se sabe va a `null`. `git_branch` y `git_commit` (los del
    principio) los da quien llama y valen `null` si no se dan. `session_id` es el del agente (`outcome`) o, si no llegó,
    el que se da (el de la conversación recogida). `questions` (las preguntas que hizo el agente) y `waiting_ms`
    (el tiempo con alguna sin contestar) los da `asking.Asker`, y `questions_supported` (si el agente podía preguntar; solo
    OpenCode puede decir que no). `git_commit_end` y `commits` (el `HEAD` al acabar y los commits desde `git_commit`) solo se
    dan con `--git rw`. `structured_output` es el del `result` de Claude tal cual (sin validarlo contra el esquema de
    `--json-schema`: eso lo hace quien llama) y vale `null` si no lo trae, aunque la ejecución acabe bien, y con OpenCode.
    `permission_denials`, `agent_duration_ms`, `result_subtype` e `is_error` salen también del `result`
    de Claude (ver `claude_result_fields`): son lo que dice el propio Claude, distinto de `duration_ms` (toda la
    ejecución). Sin `result` y con OpenCode valen `null`. `terminal` es `ctx.terminal`
    (`run --terminal`), como en `request.json`: en ese modo no hay evento `result` (tampoco `outcome.opencode`), así que `tokens`, `cost_usd`, `models`,
    `turns`, `duration_api_ms` y `final_message` los da quien llama en `terminal_metrics` (`claude_metrics.Metrics`) y
    `terminal_final_message`, y lo demás que sale de él es `null`.
    `conversation` (solo OpenCode): la `opencode_native.Conversation` recogida, de donde salen
    `final_message`, `turns`, `duration_api_ms`, `models` y la suma de `tokens` y `cost_usd` (ver el docstring del módulo).
    `prompts`: los `PromptRun` que se han lanzado, en orden (`[]` si ninguno), de los que `outcome` es el último; `None` si no
    se sabe (una ejecución huérfana)."""
    resultado = (outcome.result if outcome is not None else None) or {}
    gastos = [
        _prompt_numbers(o, conversation, terminal_metrics, terminal_final_message)
        for o in ([p.outcome for p in prompts] if prompts else [outcome])
    ]
    modelos = _total_models([g["models"] for g in gastos])
    denegaciones, duracion_agente, subtipo, es_error = claude_result_fields(resultado)
    return {
        "status": estado,
        "exit_code": status_mod.EXIT_CODES[estado],
        "agent_exit_code": outcome.exit_code if outcome is not None else None,
        "error": error,
        "started_at": started_at,
        "finished_at": finished_at,
        "duration_ms": duration_ms,
        "duration_api_ms": _total(g["duration_api_ms"] for g in gastos),
        "waiting_ms": waiting_ms,
        "agent": ctx.agent,
        "agent_version": agent_version,
        "model_requested": ctx.model,
        "terminal": ctx.terminal,
        "models_used": list(modelos) if modelos is not None else None,
        "final_message": gastos[-1]["final_message"],
        "structured_output": resultado.get("structured_output"),
        "result_subtype": subtipo,
        "is_error": es_error,
        "agent_duration_ms": duracion_agente,
        "permission_denials": denegaciones,
        "tokens": _total_tokens([g["tokens"] for g in gastos]),
        "cost_usd": _total(g["cost_usd"] for g in gastos),
        "models": modelos,
        "turns": _total(g["turns"] for g in gastos),
        "prompts": None if prompts is None else [
            {"status": p.status, "duration_ms": p.duration_ms, "final_message": g["final_message"],
             "models": g["models"], "tokens": g["tokens"], "cost_usd": g["cost_usd"]}
            for p, g in zip(prompts, gastos)
        ],
        "questions": questions,
        "questions_supported": questions_supported,
        "project": ctx.project,
        "git_branch": git_branch,
        "git_commit": git_commit,
        "git_commit_end": git_commit_end,
        "commits": commits,
        "host": host or socket.gethostname(),
        "executor_version": VERSION,
        "sbx_version": sbx_version,
        "session_id": (outcome.session_id if outcome is not None else None) or session_id,
    }


# --- exec -----------------------------------------------------------------------------------------


def classify_exec(
    command_exit_code, *, exception=None, stopped=None, host_timeout=False, timeout_s=None, host_limit_s=None,
):
    """`(estado, error)` of an `exec`: the code of `sbx exec` (`None` if the command was not launched or was killed),
    the exception that cut it, what asked to stop it (`stopped`, a signal name) and whether the host limit passed.
    124 is the `timeout` inside the VM only with `--timeout`: without it, it is a code of the command."""
    if exception is not None:
        return status_mod.INFRA_ERROR, _describe_exception(exception)
    if stopped is not None:
        return status_mod.STOPPED, "Parado (%s)." % stopped
    if host_timeout:
        limite = "%d s" % host_limit_s if host_limit_s else "el del host"
        return status_mod.TIMEOUT, "Se pasó el límite del host (%s): se mató la orden." % limite
    if command_exit_code == 0:
        return status_mod.COMPLETED, None
    if command_exit_code == CODE_TIMEOUT and timeout_s:
        return status_mod.TIMEOUT, "La orden pasó --timeout (%d s)." % timeout_s
    if command_exit_code == CODE_NOT_LAUNCHED:
        return status_mod.INFRA_ERROR, "sbx no pudo lanzar la orden (código 125)."
    if command_exit_code is None:
        return status_mod.INFRA_ERROR, "La ejecución no llegó a lanzar la orden."
    if command_exit_code < 0:
        return status_mod.INFRA_ERROR, "A sbx exec lo mató la señal %d: no se sabe cómo acabó la orden." % -command_exit_code
    return status_mod.FAILED, "La orden acabó con el código %d." % command_exit_code


def build_exec_result(
    ctx, *, estado, error, command_exit_code=None, started_at, finished_at, duration_ms, git_branch=None,
    git_commit=None, sbx_version=None, host=None,
):
    """The `result.json` of an `exec` as a dict, with the fields in the order of the contract. No agent fields."""
    return {
        "status": estado,
        "exit_code": status_mod.EXIT_CODES[estado],
        "command_exit_code": command_exit_code,
        "error": error,
        "started_at": started_at,
        "finished_at": finished_at,
        "duration_ms": duration_ms,
        "project": ctx.project,
        "git_branch": git_branch,
        "git_commit": git_commit,
        "host": host or socket.gethostname(),
        "executor_version": VERSION,
        "sbx_version": sbx_version,
    }


def format_exec_summary(data):
    """The summary of an `exec` (state, code of the command, time) in lines of text, for the terminal."""
    codigo = data.get("command_exit_code")
    return "\n".join([
        "Estado: %s" % data["status"],
        "Código de la orden: %s" % (codigo if codigo is not None else "?"),
        "Tiempo: %s" % format_duration(data.get("duration_ms")),
    ])


def write_result(ctx, data):
    """Escribe `result.json` (atómico, `schema_version` primero)."""
    out.write_json_atomic(os.path.join(ctx.output, out.RESULT), data)


# --- el resumen para la persona --------------------------------------------------------------------


def format_duration(ms):
    """`ms` como texto corto para la persona: `45 s`, `3 min 07 s`, `1 h 02 min`; `?` si no se sabe."""
    if ms is None:
        return "?"
    segundos = int(round(ms / 1000.0))
    if segundos < 60:
        return "%d s" % segundos
    minutos, segundos = divmod(segundos, 60)
    if minutos < 60:
        return "%d min %02d s" % (minutos, segundos)
    horas, minutos = divmod(minutos, 60)
    return "%d h %02d min" % (horas, minutos)


def format_summary(data):
    """El resumen de una ejecución (estado, coste, tiempo, modelo) en líneas de texto, para la terminal."""
    coste = data.get("cost_usd")
    modelos = data.get("models_used") or ([data["model_requested"]] if data.get("model_requested") else None)
    lineas = [
        "Estado: %s" % data["status"],
        "Coste: %s" % ("%.4f USD" % coste if coste is not None else "?"),
        "Tiempo: %s" % format_duration(data.get("duration_ms")),
        "Modelo: %s" % (", ".join(modelos) if modelos else "?"),
    ]
    return "\n".join(lineas)
