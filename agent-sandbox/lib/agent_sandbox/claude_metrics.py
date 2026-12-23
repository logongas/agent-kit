"""Las métricas de una ejecución de `run --terminal` con Claude, que no tiene evento `result`: salen de la conversación
recogida en `native/`.

    metricas = read_metrics(res.conversations)     # `res` de `transcript.build_transcript(every_session=True)`
    metricas.tokens, metricas.cost_usd, metricas.models, metricas.turns, metricas.duration_api_ms
    metricas.errors                                # lo que no se pudo leer, para el `error` de `result.json`

- De cada conversación vale su **última** línea `cost-state` (el total de la sesión, subagentes incluidos) y se suman
  las de todas.
- Una conversación sin `cost-state` (no se cerró), o con mensajes posteriores a la última (reanudada y sin cerrar: se
  quedaría corta), suma los `message.usage` de su fichero y los de sus subagentes, una vez por `message.id`. No hay coste
  ni duración de la API: **no se calculan con precios**, quedan a `None` los totales (y el coste de esos modelos).
- `turns`: los mensajes del asistente de las sesiones principales (por `message.id`): como `num_turns`, que no cuenta los
  de los subagentes.
- Si algún fichero no se puede leer, las sumas quedan a `None`: una parte no es el total.

Lo que no se sabe es `None`. No lanza por una conversación rara.
"""

import json
import os
from dataclasses import dataclass, field
from typing import Optional

from . import opencode_native, result as result_mod

SYNTHETIC_MODEL = "<synthetic>"  # los mensajes que Claude escribe sin pedir nada a la API


@dataclass
class Metrics:
    tokens: Optional[dict] = None
    cost_usd: Optional[float] = None
    models: Optional[dict] = None  # como `result.models_from_usage`
    turns: Optional[int] = None
    duration_api_ms: Optional[int] = None
    errors: list = field(default_factory=list)


@dataclass
class _File:
    """Lo que interesa de un `.jsonl`."""

    messages: dict = field(default_factory=dict)  # `message.id` -> `(modelo, usage)` de cada mensaje del asistente
    cost: Optional[dict] = None  # la última línea `cost-state` que se entiende
    stale: bool = False  # hay mensajes del asistente después de ella


def _is_cost_state(line):
    return isinstance(line.get("totalCostUSD"), (int, float)) and isinstance(line.get("modelUsage"), dict)


def _read(path):
    """El `_File` de `path`. Lanza `OSError` si no se puede leer; las líneas que no se entienden se saltan."""
    leido = _File()
    with open(path, encoding="utf-8", errors="replace") as f:
        for numero, texto in enumerate(f):
            try:
                linea = json.loads(texto)
            except ValueError:
                continue
            if not isinstance(linea, dict):
                continue
            if linea.get("type") == "cost-state" and _is_cost_state(linea):
                leido.cost, leido.stale = linea, False
            elif linea.get("type") == "assistant":
                mensaje = linea.get("message")
                if not isinstance(mensaje, dict) or mensaje.get("model") == SYNTHETIC_MODEL:
                    continue
                identificador = mensaje.get("id")
                if not isinstance(identificador, str):
                    identificador = "%s:%d" % (path, numero)
                leido.messages[identificador] = (mensaje.get("model"), mensaje.get("usage"))
                leido.stale = leido.cost is not None
    return leido


def read_metrics(conversations):
    """Las `Metrics` de las `conversations` (`transcript.Conversation`: su `.jsonl` y los de sus subagentes)."""
    res = Metrics()
    conversaciones, incompleto = [], False
    for conv in conversations:
        principal, hijos = None, []
        for n, ruta in enumerate([conv.path] + list(conv.subagent_paths)):
            try:
                leido = _read(ruta)
            except OSError as e:
                res.errors.append("No se pudo leer %s: %s." % (os.path.basename(ruta), e.strerror or e))
                incompleto = True
                continue
            if n == 0:
                principal = leido
            else:
                hijos.append(leido)
        if principal is not None:
            conversaciones.append((principal, hijos))
    if incompleto:
        res.errors.append("Faltan ficheros de la conversación: no se saben los tokens ni el coste de la ejecución.")
        return res
    if not conversaciones:
        return res

    totales = {}  # modelo -> {"tokens", "cost_usd", "sin_coste"}
    coste, duracion = 0, 0
    sin_coste = sin_duracion = con_datos = False

    def sumar(modelo, tokens, dolares):
        uso = totales.setdefault(modelo, {"tokens": None, "cost_usd": None, "sin_coste": False})
        uso["tokens"] = opencode_native.add_tokens(uso["tokens"], tokens)
        uso["cost_usd"] = opencode_native.add_number(uso["cost_usd"], dolares)
        uso["sin_coste"] = uso["sin_coste"] or dolares is None

    contados = set()  # los `message.id` ya contados: los de las sesiones con `cost-state` están en su total
    cerradas = [c for c in conversaciones if c[0].cost is not None and not c[0].stale]
    for principal, hijos in cerradas:
        con_datos = True
        for leido in [principal] + hijos:
            contados.update(leido.messages)
        coste += principal.cost["totalCostUSD"]
        ms = principal.cost.get("totalAPIDuration")
        if isinstance(ms, (int, float)):
            duracion += ms
        else:
            sin_duracion = True
        for modelo, uso in result_mod.models_from_usage(principal.cost["modelUsage"]).items():
            sumar(modelo, uso["tokens"], uso["cost_usd"])
    for principal, hijos in conversaciones:
        if principal.cost is not None and not principal.stale:
            continue
        for leido in [principal] + hijos:
            for identificador, (modelo, usage) in leido.messages.items():
                if identificador in contados:
                    continue
                contados.add(identificador)
                sin_coste = sin_duracion = True  # hubo una petición de la que no se sabe
                tokens = result_mod.tokens_from_usage(usage)
                if tokens is not None:
                    con_datos = True
                    sumar(modelo if isinstance(modelo, str) else "?", tokens, None)

    res.turns = len({identificador for principal, _ in conversaciones for identificador in principal.messages})
    if not con_datos:
        return res
    tokens = result_mod.tokens_from_usage({})
    for uso in totales.values():
        tokens = opencode_native.add_tokens(tokens, uso["tokens"])
    if not totales:  # sesiones cerradas sin ninguna petición: cero
        tokens = dict.fromkeys(tokens, 0)
    res.tokens = tokens
    res.models = {
        modelo: {"tokens": uso["tokens"], "cost_usd": None if uso["sin_coste"] else uso["cost_usd"]}
        for modelo, uso in totales.items()
    }
    res.cost_usd = None if sin_coste else coste
    res.duration_api_ms = None if sin_duracion else int(duracion)
    return res
