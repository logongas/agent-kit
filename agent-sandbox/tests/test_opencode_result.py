"""La recogida, el transcript, `result.json` y los estados de una ejecución de OpenCode (opencode_native.py, transcript.py, result.py y
execution.py), con el sbx falso y su OpenCode falso (tests/fakes/opencode_fake.py).

Los casos de `tests/data/opencode_*` son lo que deja `native/` (`opencode-export.json` y `opencode-messages.json`, y los de las
hijas): `opencode_herramientas` sale de una ejecución real (OpenCode 2.5.1, `opencode/big-pickle`: un `write` y un `shell`, con
razonamiento) saneada (rutas y el blob cifrado de `reasoning.native`), y `opencode_subagente_real` es otra ejecución real con un
subagente `explore`; `opencode_subagentes` (una sesión hija con otro modelo),
`opencode_cuota` (`provider.free-limit`) y `opencode_error` (`provider.no-route`, solo el `idle`) están montados a mano con la forma
de ese mismo OpenCode, y `opencode_linea_rara` es la primera con mensajes y partes que no se entienden.
"""

import io
import json
import os
import shutil
import tempfile
import threading
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx
import test_asking
import test_opencode
import test_opencode_asking
import test_result

from agent_sandbox import collect, execution, opencode, opencode_native, output as out, result as result_mod
from agent_sandbox import runner, status as status_mod, transcript
from test_opencode import MODELO, PASSWORD

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
CAMPOS = test_result.CAMPOS
HIJA = "ses_child000BBB"
PRINCIPAL_REAL = "ses_d93da9479ffeFlJ8u1UOSP3QGE"
SUBAGENTE_REAL = "ses_d93cd1c24ffeJ8H33lJt26NPww"  # la hija del caso `opencode_subagente_real`


def caso(nombre):
    return os.path.join(DATA, nombre)


def tipos(res):
    return [e["type"] for e in res.events]


def de_tipo(res, tipo):
    return [e for e in res.events if e["type"] == tipo]


def tokens(input_, output_, cache_read, cache_write, reasoning):
    return {"input": input_, "output": output_, "cache_read": cache_read, "cache_write": cache_write, "reasoning": reasoning}


def iso_ms(milisegundos):
    """Una fecha de OpenCode (ms) como la de los eventos del Asker: ISO con fracción y `Z`."""
    from datetime import datetime, timezone

    return datetime.fromtimestamp(milisegundos / 1000.0, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def leer_caso(nombre, session_id=None):
    return opencode_native.load_conversation(caso(nombre), session_id)


class Montaje(unittest.TestCase):
    """Una carpeta temporal donde montar un `native/` a partir de un caso de `tests/data`."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.native = os.path.join(self.root, "native")

    def montar(self, nombre, sin=()):
        shutil.copytree(caso(nombre), self.native)
        for fichero in sin:
            os.unlink(os.path.join(self.native, fichero))
        return self.native

    def escribir(self, nombre, datos):
        os.makedirs(self.native, exist_ok=True)
        with open(os.path.join(self.native, nombre), "w", encoding="utf-8") as f:
            json.dump(datos, f)


# --- los estados -------------------------------------------------------------------------------------------


def acabada(outcome, error=None, **kw):
    """Un `RunOutcome` de OpenCode con la sesión acabada así."""
    return runner.RunOutcome(opencode={"outcome": outcome, "error": error, "session": {"id": "ses_x"}}, agent_session_id="ses_x", **kw)


def error_de(tipo, mensaje="algo", **extra):
    return dict({"type": tipo, "message": mensaje}, **extra)


class EstadosTest(unittest.TestCase):
    def test_exito_es_completed(self):
        self.assertEqual(result_mod.classify(acabada("succeeded")), ("completed", None))

    def test_cada_error_de_cuota_es_quota_exhausted(self):
        for tipo in sorted(opencode.QUOTA_ERROR_TYPES):
            estado, error = result_mod.classify(acabada("failed", error_de(tipo, "Se acabó lo gratis")))
            self.assertEqual(estado, "quota_exhausted", tipo)
            self.assertIn("agotó su cuota", error)
            self.assertIn(tipo, error)
            self.assertIn("Se acabó lo gratis", error)

    def test_un_402_es_cuota(self):
        self.assertEqual(result_mod.classify(acabada("failed", error_de("provider.unknown", "Payment required", status=402)))[0],
                         "quota_exhausted")

    def test_un_429_es_cuota_solo_si_su_texto_lo_dice(self):
        cuerpo = {"response": {"body": '{"error":{"code":"insufficient_quota"}}'}}
        self.assertEqual(result_mod.classify(acabada("failed", error_de("provider.unknown", "Too many", status=429, **cuerpo)))[0],
                         "quota_exhausted")
        self.assertEqual(result_mod.classify(acabada("failed", error_de("provider.unknown", "You exceeded your quota", status=429)))[0],
                         "quota_exhausted")
        self.assertEqual(result_mod.classify(acabada("failed", error_de("provider.unknown", "Slow down", status=429)))[0], "failed")
        # `provider.rate-limit` es transitorio: solo es un fallo normal aunque llegue con un 429.
        self.assertEqual(result_mod.classify(acabada("failed", error_de("provider.rate-limit", "quota", status=429)))[0], "failed")

    def test_otros_errores_son_failed_con_el_error(self):
        for tipo in ("provider.auth", "provider.no-route", "provider.rate-limit", "tool.execution", "aborted"):
            estado, error = result_mod.classify(acabada("failed", error_de(tipo, "Incorrect API key")))
            self.assertEqual(estado, "failed", tipo)
            self.assertIn("%s: Incorrect API key" % tipo, error)

    def test_failed_sin_error_conocido(self):
        self.assertEqual(result_mod.classify(acabada("failed")), ("failed", "OpenCode acabó con error (outcome failed)."))

    def test_interrupted_sin_que_nadie_lo_pida_es_failed(self):
        estado, error = result_mod.classify(acabada("interrupted"))
        self.assertEqual(estado, "failed")
        self.assertIn("sin que lo pidiera agent-sandbox", error)

    def test_interrupted_con_el_error_del_modelo_lo_cita(self):
        estado, error = result_mod.classify(acabada("interrupted", error_de("aborted", "Step interrupted")))
        self.assertEqual(estado, "failed")
        self.assertIn("aborted: Step interrupted", error)

    def test_si_alguien_pidio_parar_es_stopped_aunque_la_sesion_diga_interrupted(self):
        o = acabada("interrupted", stop=runner.STOPPED, stop_detail="SIGINT", killed=True)
        self.assertEqual(result_mod.classify(o), ("stopped", "Parado (SIGINT)."))

    def test_el_limite_del_host_es_timeout_aunque_la_sesion_diga_interrupted(self):
        o = acabada("interrupted", stop=runner.HOST_TIMEOUT)
        estado, error = result_mod.classify(o, host_limit_s=90)
        self.assertEqual(estado, "timeout")
        self.assertIn("90 s", error)

    def test_sin_sesion_acabada_manda_el_codigo_del_servidor(self):
        sin_acabar = runner.RunOutcome(opencode={"outcome": None, "error": None, "session": {}}, exit_code=124)
        self.assertEqual(result_mod.classify(sin_acabar, timeout_s=30)[0], "timeout")
        self.assertEqual(result_mod.classify(runner.RunOutcome(exit_code=125))[0], "infra_error")
        self.assertEqual(result_mod.classify(runner.RunOutcome(exit_code=1))[0], "failed")

    def test_una_excepcion_es_infra_error(self):
        estado, error = result_mod.classify(None, exception=opencode.OpenCodeError("el servidor no responde"))
        self.assertEqual((estado, error), ("infra_error", "Error de OpenCode: el servidor no responde"))

    def test_is_quota_error_no_se_fia_de_lo_que_no_es_un_error(self):
        for raro in (None, "provider.quota", [], 402, {"type": None}):
            self.assertFalse(opencode.is_quota_error(raro), raro)


# --- leer lo recogido ---------------------------------------------------------------------------------------


class LecturaTest(Montaje):
    def test_el_caso_real_con_export_y_mensajes(self):
        conv = leer_caso("opencode_herramientas")
        self.assertEqual(conv.warnings, [])
        self.assertEqual((conv.main.id, conv.children, conv.main.parent), (PRINCIPAL_REAL, [], None))
        self.assertEqual(conv.main.info["outcome"], "succeeded")
        self.assertEqual([m["type"] for m in conv.main.messages], ["user", "assistant", "assistant", "idle"])

    def test_sin_export_se_lee_de_los_mensajes(self):
        self.montar("opencode_herramientas", sin=["opencode-export.json"])
        conv = opencode_native.load_conversation(self.native, PRINCIPAL_REAL)
        self.assertIsNone(conv.main.info)
        self.assertEqual(conv.main.id, PRINCIPAL_REAL)
        self.assertEqual(len(conv.main.messages), 4)

    def test_las_hijas_se_leen_de_sus_ficheros(self):
        conv = leer_caso("opencode_subagentes")
        self.assertEqual([c.id for c in conv.children], [HIJA])
        self.assertEqual(conv.children[0].parent, "ses_main0000AAA")
        self.assertEqual(conv.children[0].info["cost"], 0.002)

    def test_un_id_de_hija_raro_no_se_usa(self):
        self.montar("opencode_herramientas")
        self.escribir("opencode-export-.._x y.json", {"data": {"info": {}, "messages": []}})
        self.escribir("opencode-messages-con espacios.json", {"data": []})
        conv = opencode_native.load_conversation(self.native, PRINCIPAL_REAL)
        self.assertEqual(conv.children, [])

    def test_sin_nada_no_hay_sesion_y_no_lanza(self):
        os.makedirs(self.native)
        conv = opencode_native.load_conversation(self.native)
        self.assertIsNone(conv.main)
        self.assertIsNone(opencode_native.load_conversation(os.path.join(self.root, "no-existe")).main)

    def test_ficheros_rotos_dan_avisos(self):
        os.makedirs(self.native)
        with open(os.path.join(self.native, "opencode-export.json"), "w") as f:
            f.write("{no es json")
        self.escribir("opencode-messages.json", {"mal": "formado"})
        conv = opencode_native.load_conversation(self.native)
        self.assertIsNone(conv.main)
        self.assertEqual(len(conv.warnings), 2)
        self.assertIn("opencode-export.json", conv.warnings[0])
        self.assertIn("opencode-messages.json", conv.warnings[1])

    def test_un_export_roto_se_salta_y_se_usan_los_mensajes(self):
        self.montar("opencode_herramientas")
        self.escribir("opencode-export.json", {"data": {"info": {}}})
        conv = opencode_native.load_conversation(self.native, PRINCIPAL_REAL)
        self.assertEqual(len(conv.main.messages), 4)
        self.assertEqual(len(conv.warnings), 1)

    def test_el_ultimo_error_es_el_del_idle(self):
        self.assertEqual(opencode_native.last_error(leer_caso("opencode_cuota").main)["type"], "provider.free-limit")
        self.assertEqual(opencode_native.last_error(leer_caso("opencode_error").main)["type"], "provider.no-route")
        self.assertIsNone(opencode_native.last_error(leer_caso("opencode_herramientas").main))


# --- el transcript, caso por caso -----------------------------------------------------------------------------


class TranscriptTest(Montaje):
    def comprobar_formato(self, res):
        self.assertEqual([e["seq"] for e in res.events], list(range(1, len(res.events) + 1)))
        for e in res.events:
            self.assertEqual(e["schema_version"], 1)
            self.assertRegex(e["ts"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
            self.assertEqual(list(e), ["schema_version", "seq", "ts", "source", "type", "content"])
        self.assertEqual([e["ts"] for e in res.events], sorted(e["ts"] for e in res.events))

    def test_herramientas_y_razonamiento_del_caso_real(self):
        res = transcript.build_opencode_transcript(leer_caso("opencode_herramientas"))
        self.comprobar_formato(res)
        # El `write` y el `shell` se ejecutaron en paralelo (el segundo empezó antes de que acabara el primero).
        self.assertEqual(tipos(res), ["user_message", "reasoning", "tool_call", "tool_call", "tool_result", "tool_result",
                                      "reasoning", "assistant_message"])
        self.assertEqual({e["source"] for e in res.events}, {"main"})
        self.assertEqual((res.session_id, res.subagents, res.skipped_lines, res.warnings), (PRINCIPAL_REAL, 0, 0, []))
        self.assertEqual(res.tool_calls, {"write": 1, "shell": 1})
        usuario, razonamiento, escribir, shell, ok_escribir, ok_shell, _, final = res.events
        self.assertIn("hola.txt", usuario["content"]["text"])
        self.assertTrue(razonamiento["content"]["text"].startswith("**Following instructions**"))
        self.assertNotIn("native", razonamiento["content"])  # el blob cifrado solo queda en native/
        self.assertEqual(escribir["content"], {"id": "db480510-7aee-494d-8e93-be11c2b20475", "name": "write",
                                               "input": {"path": "/tmp/proyecto/hola.txt", "content": "hola mundo"}})
        self.assertEqual(ok_escribir["content"], {"id": "db480510-7aee-494d-8e93-be11c2b20475", "is_error": False,
                                                  "output": "Created file successfully: hola.txt"})
        self.assertEqual(shell["content"]["input"], {"command": "cat hola.txt"})
        self.assertEqual(ok_shell["content"]["output"], "hola mundo")
        self.assertEqual(final["content"], {"text": "Creé `hola.txt` con “hola mundo” y confirmé su contenido con `cat hola.txt`.",
                                            "model": "opencode/big-pickle"})

    def test_con_solo_los_mensajes_sale_lo_mismo(self):
        completo = transcript.build_opencode_transcript(leer_caso("opencode_herramientas"))
        native = self.montar("opencode_herramientas", sin=["opencode-export.json"])
        res = transcript.build_opencode_transcript(opencode_native.load_conversation(native, PRINCIPAL_REAL))
        self.assertEqual(res.events, completo.events)

    def test_un_subagente_es_una_sesion_hija(self):
        res = transcript.build_opencode_transcript(leer_caso("opencode_subagentes"))
        self.comprobar_formato(res)
        fuente = "subagent:%s" % HIJA
        self.assertEqual([(e["source"], e["type"]) for e in res.events], [
            ("main", "user_message"), ("main", "reasoning"), ("main", "assistant_message"), ("main", "tool_call"),
            ("main", "tool_result"),
            (fuente, "subagent_start"), (fuente, "user_message"), (fuente, "tool_call"), (fuente, "tool_result"),
            (fuente, "assistant_message"), (fuente, "subagent_end"),
            ("main", "assistant_message"),
        ])
        inicio, fin = de_tipo(res, "subagent_start")[0], de_tipo(res, "subagent_end")[0]
        self.assertEqual(inicio["content"], {"id": HIJA, "subagent_type": "explore", "description": "Contar ficheros"})
        self.assertEqual(fin["content"], {"id": HIJA})
        self.assertEqual((res.subagents, res.tool_calls), (1, {"subagent": 1, "shell": 1}))  # cuenta también lo del subagente
        self.assertEqual(de_tipo(res, "assistant_message")[1]["content"]["model"], "openrouter/openai/gpt-6.3-astra")
        # La llamada `subagent` del padre sigue ahí (como la `Agent` de Claude) y el `synthetic` no da evento.
        self.assertEqual(de_tipo(res, "tool_call")[0]["content"]["name"], "subagent")
        self.assertEqual(sum(1 for e in res.events if "background-result" in json.dumps(e)), 0)

    def test_el_subagente_real(self):
        conv = leer_caso("opencode_subagente_real")
        res = transcript.build_opencode_transcript(conv)
        self.comprobar_formato(res)
        fuente = "subagent:%s" % SUBAGENTE_REAL
        self.assertEqual(res.warnings, [])
        self.assertEqual((res.subagents, res.tool_calls), (1, {"write": 1, "subagent": 1, "shell": 2}))
        self.assertEqual(sorted({e["source"] for e in res.events}), sorted(["main", fuente]))
        propios = [e["type"] for e in res.events if e["source"] == fuente]
        self.assertEqual((propios[0], propios[-1]), ("subagent_start", "subagent_end"))
        inicio = de_tipo(res, "subagent_start")[0]["content"]
        self.assertEqual(inicio, {"id": SUBAGENTE_REAL, "subagent_type": "explore", "description": "Contar ficheros del directorio"})
        self.assertEqual(de_tipo(res, "assistant_message")[-1]["content"]["text"], "Hay 2 ficheros.")
        # `write` y `subagent` se ejecutaron en paralelo: las dos llamadas y luego los dos resultados.
        self.assertEqual([e["type"] for e in res.events][:6], ["user_message", "reasoning", "tool_call", "tool_call", "tool_result", "tool_result"])
        # La sesión principal no incluye a la hija: sus tokens se suman.
        t, coste, modelos = result_mod.opencode_metrics(conv.main.info, conv)
        self.assertEqual((t["input"], t["output"], t["reasoning"], t["cache_read"]), (14600 + 14637, 316 + 178, 324 + 5, 30464 + 28288))
        self.assertEqual(list(modelos), ["opencode/big-pickle"])
        self.assertEqual(result_mod.opencode_conversation_numbers(conv), ("Hay 2 ficheros.", 6, 11850))

    def test_el_tipo_del_subagente_sale_del_synthetic_si_falta_la_llamada(self):
        conv = leer_caso("opencode_subagentes")
        conv.main.messages = [m for m in conv.main.messages if m.get("id") != "msg_m02"]
        inicio = de_tipo(transcript.build_opencode_transcript(conv), "subagent_start")[0]
        self.assertEqual(inicio["content"], {"id": HIJA, "subagent_type": "Explore", "description": "Contar ficheros"})

    def test_una_hija_sin_mensajes_se_fecha_con_su_lanzamiento(self):
        conv = leer_caso("opencode_subagentes")
        conv.children[0].messages = []
        res = transcript.build_opencode_transcript(conv)
        self.assertEqual([e["type"] for e in res.events if e["source"] != "main"], ["subagent_start", "subagent_end"])
        self.comprobar_formato(res)

    def test_cuota_agotada(self):
        res = transcript.build_opencode_transcript(leer_caso("opencode_cuota"))
        self.assertEqual(tipos(res), ["user_message", "error"])  # el `idle` repite el error del mensaje: un solo evento
        self.assertEqual(res.events[1]["content"], {"message": "provider.free-limit: Free usage limit reached. Add credits or wait until tomorrow."})

    def test_error_normal_solo_en_el_idle(self):
        res = transcript.build_opencode_transcript(leer_caso("opencode_error"))
        self.assertEqual(tipos(res), ["user_message", "error"])
        self.assertEqual(res.events[1]["content"], {"message": "provider.no-route: Model unavailable: opencode/no-existe"})

    def test_lo_que_no_se_entiende_se_salta_con_aviso(self):
        res = transcript.build_opencode_transcript(leer_caso("opencode_linea_rara"))
        # Como el caso real: 5 cosas saltadas (un mensaje que es un texto, uno sin `type`, un `assistant` con el `content` que no es una
        # lista, una parte que es un texto y una herramienta sin `id`); `compaction`, un `reasoning` vacío y una parte de un tipo que
        # no se conoce se ignoran sin avisar.
        self.assertEqual(res.skipped_lines, 5)
        self.assertEqual(res.warnings, ["Conversación de OpenCode: se saltaron 5 mensajes o partes que no se entienden."])
        self.assertEqual(tipos(res), tipos(transcript.build_opencode_transcript(leer_caso("opencode_herramientas"))))
        self.comprobar_formato(res)

    def test_la_herramienta_que_no_acabo_no_da_resultado(self):
        conv = leer_caso("opencode_herramientas")
        parte = next(p for p in conv.main.messages[1]["content"] if p["type"] == "tool")
        parte["state"] = {"status": "running", "input": {"path": "/x"}, "metadata": {}}
        res = transcript.build_opencode_transcript(conv)
        self.assertEqual(sum(1 for e in res.events if e["type"] == "tool_call"), 2)
        self.assertEqual(sum(1 for e in res.events if e["type"] == "tool_result"), 1)

    def test_una_herramienta_que_falla_tiene_is_error_y_el_mensaje(self):
        conv = leer_caso("opencode_herramientas")
        parte = next(p for p in conv.main.messages[1]["content"] if p["type"] == "tool")
        parte["state"] = {"status": "error", "input": {"path": "/x"}, "error": {"type": "tool.execution", "message": "No such file"}}
        resultado = de_tipo(transcript.build_opencode_transcript(conv), "tool_result")[0]
        self.assertEqual(resultado["content"], {"id": parte["id"], "is_error": True, "output": "No such file"})

    def test_el_resultado_con_ficheros_usa_la_uri_y_la_entrada_en_streaming_se_lee(self):
        conv = leer_caso("opencode_herramientas")
        partes = [p for p in conv.main.messages[1]["content"] if p["type"] == "tool"]
        partes[0]["state"]["content"] = [{"type": "text", "text": "uno"}, {"type": "file", "uri": "file:///tmp/a.png", "mime": "image/png"}]
        partes[1]["state"] = {"status": "streaming", "input": '{"command": "ls"}'}
        res = transcript.build_opencode_transcript(conv)
        self.assertEqual(de_tipo(res, "tool_result")[0]["content"]["output"], "uno\nfile:///tmp/a.png")
        self.assertEqual(de_tipo(res, "tool_call")[1]["content"]["input"], {"command": "ls"})

    def test_la_herramienta_question_es_una_llamada_normal_y_se_mezcla_con_question_y_answer(self):
        conv = leer_caso("opencode_herramientas")
        fin = max(p["time"]["completed"] for p in conv.main.messages[1]["content"] if p["type"] == "tool")
        conv.main.messages[1]["content"].append({
            "type": "tool", "id": "q1", "name": "question", "executed": False,
            "state": {"status": "completed", "input": {"questions": [{"question": "¿BD?", "header": "BD", "options": []}]},
                      "content": [{"type": "text", "text": 'User has answered your questions: "¿BD?"="H2".'}], "metadata": {}},
            "time": {"created": fin + 100, "ran": fin + 101, "completed": fin + 102}})
        extra = [
            {"ts": iso_ms(fin + 50), "source": "main", "type": "question", "content": {"id": "001", "questions": []}},
            {"ts": iso_ms(fin + 101), "source": "main", "type": "answer", "content": {"id": "001", "answered_by": "human", "answers": []}},
        ]
        res = transcript.build_opencode_transcript(conv, extra_events=extra)
        self.comprobar_formato(res)
        self.assertEqual(res.tool_calls["question"], 1)
        orden = [(e["type"], e["content"].get("name") or e["content"].get("id")) for e in res.events if e["type"] in ("tool_call", "question", "answer")]
        self.assertLess(orden.index(("question", "001")), orden.index(("tool_call", "question")))
        self.assertLess(orden.index(("tool_call", "question")), orden.index(("answer", "001")))
        self.assertEqual(res.events_written, len(res.events))

    def test_sin_sesion_el_transcript_es_vacio(self):
        res = transcript.build_opencode_transcript(None)
        self.assertEqual((res.events, res.session_id, res.subagents, res.tool_calls), ([], None, 0, {}))
        res = transcript.build_opencode_transcript(opencode_native.Conversation())
        self.assertEqual(res.events, [])

    def test_los_eventos_extra_se_escriben_aunque_no_haya_sesion(self):
        extra = [{"ts": "2026-12-12T21:25:26.050Z", "source": "main", "type": "question_not_supported",
                  "content": {"questions": [], "decision": None}}]
        self.assertEqual(tipos(transcript.build_opencode_transcript(None, extra_events=extra)), ["question_not_supported"])

    def test_write_escribe_el_fichero_atomico_vacio_si_no_hay_sesion(self):
        with tempfile.TemporaryDirectory() as tmp:
            res = transcript.write_opencode_transcript(tmp, None)
            self.assertEqual(res.path, os.path.join(tmp, "transcript.jsonl"))
            with open(res.path, encoding="utf-8") as f:
                self.assertEqual(f.read(), "")
            res = transcript.write_opencode_transcript(tmp, leer_caso("opencode_herramientas"))
            with open(res.path, encoding="utf-8") as f:
                lineas = [json.loads(l) for l in f.read().splitlines()]
            self.assertEqual(len(lineas), 8)
            self.assertEqual(res.events, [])
            self.assertEqual(os.listdir(tmp), ["transcript.jsonl"])

    def test_un_mensaje_repetido_solo_cuenta_una_vez(self):
        conv = leer_caso("opencode_herramientas")
        conv.main.messages.append(dict(conv.main.messages[0]))
        self.assertEqual(len(de_tipo(transcript.build_opencode_transcript(conv), "user_message")), 1)

    def test_lo_de_claude_sigue_igual(self):
        # La refactorización de `build_transcript` no cambia sus eventos (los casos de test_transcript.py lo comprueban a fondo).
        res = transcript.build_transcript(os.path.join(caso("claude_subagentes"), "claude-projects"))
        self.assertGreater(len(res.events), 0)
        self.assertEqual(res.subagents, 1)


# --- las métricas ---------------------------------------------------------------------------------------------


class MetricasTest(unittest.TestCase):
    def test_caso_real(self):
        conv = leer_caso("opencode_herramientas")
        sesion = conv.main.info
        t, coste, modelos = result_mod.opencode_metrics(sesion, conv)
        # Lo de la sesión (incluye el título que genera OpenCode al final)...
        self.assertEqual((t, coste), (tokens(1109, 92, 25088, 0, 535), 0))
        # ...y lo de los mensajes del asistente por modelo (sin el título): por eso suma menos.
        self.assertEqual(modelos, {"opencode/big-pickle": {"tokens": tokens(615, 76, 25088, 0, 126), "cost_usd": 0}})
        self.assertEqual(result_mod.opencode_conversation_numbers(conv), (
            "Creé `hola.txt` con “hola mundo” y confirmé su contenido con `cat hola.txt`.", 2, 5621))

    def test_con_subagentes_suma_la_principal_y_las_hijas(self):
        conv = leer_caso("opencode_subagentes")
        t, coste, modelos = result_mod.opencode_metrics(conv.main.info, conv)
        self.assertEqual(t, tokens(140, 30, 35, 4, 7))
        self.assertAlmostEqual(coste, 0.0143)
        self.assertEqual(list(modelos), ["opencode/big-pickle", "openrouter/openai/gpt-6.3-astra"])
        self.assertEqual(modelos["opencode/big-pickle"]["tokens"], tokens(100, 20, 30, 4, 5))
        self.assertAlmostEqual(modelos["opencode/big-pickle"]["cost_usd"], 0.009)
        self.assertEqual(modelos["openrouter/openai/gpt-6.3-astra"], {"tokens": tokens(40, 10, 5, 0, 2), "cost_usd": 0.002})
        # texto final, turnos (3 mensajes del asistente) y tiempo (1000 + 900 + 3900 ms)
        self.assertEqual(result_mod.opencode_conversation_numbers(conv), ("Hay 2 ficheros en el proyecto.", 3, 5800))

    def test_una_hija_sin_su_sesion_suma_lo_de_sus_mensajes(self):
        conv = leer_caso("opencode_subagentes")
        conv.children[0].info = None
        t, coste, _ = result_mod.opencode_metrics(conv.main.info, conv)
        self.assertEqual((t, round(coste, 4)), (tokens(140, 30, 35, 4, 7), 0.0143))

    def test_sin_export_la_principal_usa_la_sesion_que_dio_la_api(self):
        conv = leer_caso("opencode_herramientas")
        sesion = conv.main.info
        conv.main.info = None
        self.assertEqual(result_mod.opencode_metrics(sesion, conv)[0], tokens(1109, 92, 25088, 0, 535))

    def test_sin_conversacion_solo_la_sesion(self):
        sesion = {"model": {"id": "big-pickle", "providerID": "opencode"}, "cost": 0.5,
                  "tokens": {"input": 1, "output": 2, "reasoning": 3, "cache": {"read": 4, "write": 5}}}
        self.assertEqual(result_mod.opencode_metrics(sesion, None), (
            tokens(1, 2, 4, 5, 3), 0.5, {"opencode/big-pickle": {"tokens": tokens(1, 2, 4, 5, 3), "cost_usd": 0.5}}))
        self.assertEqual(result_mod.opencode_metrics(None, None), (None, None, None))
        self.assertEqual(result_mod.opencode_conversation_numbers(None), (None, None, None))

    def test_los_mensajes_sin_tokens_ni_tiempos_dejan_null(self):
        conv = leer_caso("opencode_herramientas")
        for m in conv.main.messages:
            for campo in ("tokens", "cost"):
                m.pop(campo, None)
            if m["type"] == "assistant":
                m["time"] = {"created": 1}
        conv.main.info["tokens"] = None
        conv.main.info["cost"] = None
        t, coste, modelos = result_mod.opencode_metrics(None, conv)
        self.assertEqual((t, coste), (None, None))
        self.assertEqual(modelos, {"opencode/big-pickle": {"tokens": tokens(None, None, None, None, None), "cost_usd": None}})
        self.assertEqual(result_mod.opencode_conversation_numbers(conv)[2], None)

    def test_el_tiempo_de_un_mensaje(self):
        f = opencode_native.message_api_ms
        self.assertEqual(f({"time": {"created": 1000, "streamed": 4600, "completed": 4700}}), 3600)
        self.assertEqual(f({"time": {"created": 1000, "completed": 4700}}), 3700)  # sin `streamed`
        self.assertIsNone(f({"time": {"created": 1000}}))
        self.assertIsNone(f({"time": {"created": 2000, "streamed": 1000}}))
        self.assertIsNone(f({}))

    def test_el_texto_final_es_el_ultimo_texto_del_agente(self):
        conv = leer_caso("opencode_subagentes")
        self.assertEqual(opencode_native.final_message(conv.main), "Hay 2 ficheros en el proyecto.")
        self.assertIsNone(opencode_native.final_message(leer_caso("opencode_cuota").main))
        conv.main.messages = conv.main.messages[:3]  # sin la respuesta de después del subagente: el texto de antes
        self.assertEqual(opencode_native.final_message(conv.main), "Lanzo un subagente para contar.")


# --- recoger por la API -----------------------------------------------------------------------------------------


class RecogerTest(test_opencode.RunnerBase):
    def recoger(self, steps=None, opciones=None, hint=(), apagar=False, **kw):
        o = self.lanzar(steps or [{"say": "Miro."}, {"say": "Hecho."}], opciones=opciones, **kw)
        if apagar:
            self.r.shutdown()
        self.info = opencode_native.collect_native(self.r.api, self.r.ctx, self.r.session_id, hint_children=hint)
        return o

    def native(self, *partes):
        return os.path.join(self.out, "native", *partes)

    def json(self, *partes):
        with open(self.native(*partes), encoding="utf-8") as f:
            return json.load(f)

    def test_guarda_el_export_y_los_mensajes_de_la_sesion(self):
        self.recoger()
        self.assertIsNone(self.info.error)
        self.assertEqual((self.info.files, self.info.dest), (2, self.native()))
        export = self.json("opencode-export.json")["data"]
        self.assertEqual(export["info"]["id"], self.r.session_id)
        self.assertEqual([m["type"] for m in export["messages"]], ["user", "assistant", "idle"])
        self.assertEqual(self.json("opencode-messages.json")["data"], export["messages"])
        self.assertEqual(sorted(os.listdir(self.native())), [
            "opencode-events.jsonl", "opencode-export.json", "opencode-messages.json", "opencode-server.log"])
        conv = opencode_native.load_conversation(self.native(), self.r.session_id)
        self.assertEqual(conv.main.messages[1]["content"], [{"type": "text", "text": "Miro."}, {"type": "text", "text": "Hecho."}])

    def test_las_peticiones_son_las_de_la_api(self):
        self.recoger()
        rutas = [(p["method"], p["path"]) for p in self.fake.opencode_requests()][-5:]
        sid = self.r.session_id
        self.assertEqual(rutas, [
            ("GET", "/api/experimental/session/%s/export" % sid), ("GET", "/api/session/%s/message?order=asc" % sid),
            ("GET", "/api/session/%s/message?cursor=p1" % sid), ("GET", "/api/session"), ("GET", "/api/session?cursor=p1")])

    def test_las_hijas_se_recogen_aparte(self):
        self.recoger([{"say": "Lanzo."}, {"subagent": "explore", "for": 0.4}, {"say": "Fin."}])
        self.assertIsNone(self.info.error)
        hija = [n for n in os.listdir(self.native()) if n.startswith("opencode-export-")]
        self.assertEqual(len(hija), 1)
        child = hija[0][len("opencode-export-"):-len(".json")]
        self.assertEqual(self.info.files, 4)
        self.assertEqual(self.json("opencode-export-%s.json" % child)["data"]["info"]["parentID"], self.r.session_id)
        self.assertTrue(os.path.isfile(self.native("opencode-messages-%s.json" % child)))
        conv = opencode_native.load_conversation(self.native(), self.r.session_id)
        self.assertEqual([c.id for c in conv.children], [child])

    def test_el_runner_sabe_las_hijas_que_vio_crear_en_los_eventos(self):
        self.recoger([{"say": "Lanzo."}, {"subagent": "explore", "for": 0.3}, {"say": "Fin."}])
        child = self.r.formatter.children()
        self.assertEqual(len(child), 1)
        self.assertEqual(list(child.values()), ["explore"])

    def test_los_id_raros_de_hijas_no_se_piden(self):
        self.recoger(hint=["../etc/passwd", "a b", "", None])
        self.assertIsNone(self.info.error)
        self.assertEqual(self.info.files, 2)
        self.assertFalse([p for p in self.fake.opencode_requests() if "passwd" in p["path"] or "a b" in p["path"]])

    def test_pagina_los_mensajes_hasta_el_final_sin_repetir(self):
        self.recoger([{"say": "uno"}, {"tool": "shell", "input": {"command": "ls"}, "output": "a"}, {"say": "dos"}],
                     opciones={"page_size": 1})
        self.assertIsNone(self.info.error)
        mensajes = self.json("opencode-messages.json")["data"]
        self.assertEqual([m["type"] for m in mensajes], ["user", "assistant", "idle"])
        self.assertEqual(len({m["id"] for m in mensajes}), 3)
        paginas = [p["path"] for p in self.fake.opencode_requests("GET", "/message")]
        self.assertEqual(len(paginas), 4)  # tres con mensajes y la vacía del final
        self.assertTrue(all("order" not in p for p in paginas[1:]))  # con `cursor` no va `order` (da 400 en OpenCode)

    def test_sin_export_quedan_los_mensajes_y_se_avisa(self):
        self.recoger(opciones={"no_export": True})
        self.assertEqual(self.info.files, 1)
        self.assertIn("No se recogió el export de la sesión principal", self.info.error)
        self.assertIn("404", self.info.error)
        self.assertFalse(os.path.exists(self.native("opencode-export.json")))
        conv = opencode_native.load_conversation(self.native(), self.r.session_id)
        self.assertEqual(len(conv.main.messages), 3)

    def test_sin_mensajes_queda_el_export(self):
        self.recoger(opciones={"no_messages": True})
        self.assertEqual(self.info.files, 1)
        self.assertIn("No se recogieron los mensajes de la sesión principal", self.info.error)
        self.assertTrue(os.path.exists(self.native("opencode-export.json")))
        self.assertFalse(os.path.exists(self.native("opencode-messages.json")))

    def test_un_export_que_no_es_un_export_no_se_guarda(self):
        self.recoger(opciones={"export_error": [200, {"data": {"info": {}}}]})
        self.assertIn("no tiene mensajes", self.info.error)
        self.assertFalse(os.path.exists(self.native("opencode-export.json")))

    def test_si_la_api_no_responde_se_deja_de_intentar_con_un_solo_aviso(self):
        api = unittest.mock.Mock()
        api.export.side_effect = opencode.ConnectionRefused("curl GET /api/experimental/session/x/export ha fallado con el código 7")
        info = opencode_native.collect_native(api, self.ctx_falso(), "ses_x")
        self.assertEqual(info.files, 0)
        self.assertEqual(info.error.count("OpenCode no responde"), 1)
        self.assertTrue(info.error.startswith("No se recogió la conversación de OpenCode"))
        api.messages.assert_not_called()
        api.sessions.assert_not_called()

    def ctx_falso(self):
        return unittest.mock.Mock(output=self.out)

    def test_un_id_de_sesion_que_no_vale_no_se_pide(self):
        self.lanzar([{"say": "x"}])
        info = opencode_native.collect_native(self.r.api, self.r.ctx, "../mala")
        self.assertIn("id que no vale", info.error)
        self.assertEqual(info.files, 0)


# --- Execution de punta a punta ---------------------------------------------------------------------------------


class Ejecucion(test_result.RunBase):
    def setUp(self):
        super().setUp()
        self.fake.set_version("sbx version v0.55.0 abc (build 1)")

    def ejecucion(self, ctx=None, **kw):
        kw.setdefault("model", MODELO)
        opciones = dict(poll_s=0.02, api_poll_s=0.05, confirm_s=0.2, settle_s=1.5, question_poll_s=0.05, form_poll_s=0.3)
        return execution.Execution(ctx or self.ctx(agent="opencode", **kw), terminal=io.StringIO(), runner_kwargs=opciones)

    def correr_opencode(self, steps, opciones=None, **ctx):
        self.fake.opencode(steps=steps, **(opciones or {}))
        self.ex = self.ejecucion(**ctx)
        return self.correr(self.ex)

    def transcript(self):
        with open(self.res("transcript.jsonl"), encoding="utf-8") as f:
            return [json.loads(l) for l in f.read().splitlines()]

    def eventos(self, tipo=None):
        return [e for e in self.transcript() if tipo is None or e["type"] == tipo]


class CompletadaTest(Ejecucion):
    STEPS = [
        {"say": "Miro."},
        {"tool": "write", "input": {"path": "/p/hola.txt", "content": "hola"}, "output": "Created",
         "writes": {}},
        {"say": "Hecho."},
    ]

    def correr_completa(self):
        self.STEPS[1]["writes"] = {os.path.join(self.proyecto, "hola.txt"): "hola"}
        return self.correr_opencode(self.STEPS)

    def test_result_json_con_cada_campo(self):
        self.assertEqual(self.correr_completa(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual(list(r), CAMPOS)
        self.assertEqual((r["status"], r["exit_code"], r["agent_exit_code"], r["error"]), ("completed", 0, None, None))
        self.assertEqual((r["agent"], r["agent_version"], r["model_requested"]), ("opencode", "2.5.1", MODELO))
        self.assertEqual(r["models_used"], [MODELO])
        self.assertEqual(r["final_message"], "Hecho.")
        self.assertEqual(r["tokens"], tokens(100, 20, 30, 0, 5))  # los de la sesión
        self.assertEqual(r["cost_usd"], 0.0123)
        self.assertEqual(r["models"], {MODELO: {"tokens": tokens(10, 5, 3, 0, 1), "cost_usd": 0.001}})  # los de los mensajes
        self.assertEqual(r["turns"], 1)
        self.assertIsInstance(r["duration_api_ms"], int)
        self.assertGreaterEqual(r["duration_api_ms"], 0)
        self.assertEqual((r["subagents"], r["tool_calls"]), (0, {"write": 1}))
        for campo in ("result_subtype", "is_error", "agent_duration_ms", "permission_denials", "agent_subagents"):
            self.assertIsNone(r[campo], campo)
        self.assertEqual((r["questions"], r["questions_supported"], r["waiting_ms"]), (0, True, 0))
        self.assertTrue(r["session_id"].startswith("ses_"))
        self.assertEqual((r["files_changed"], r["sbx_version"]), (1, "v0.55.0"))
        self.assertIn("Estado: completed", self.stdout)
        self.assertIn("Hecho.", self.stdout)

    def test_native_y_transcript(self):
        self.assertEqual(self.correr_completa(), 0, self.stderr)
        self.assertEqual(sorted(os.listdir(self.res("native"))), [
            "opencode-events.jsonl", "opencode-export.json", "opencode-messages.json", "opencode-server.log"])
        self.assertEqual([e["type"] for e in self.transcript()], [
            "user_message", "assistant_message", "tool_call", "tool_result", "assistant_message"])
        self.assertEqual([e["seq"] for e in self.transcript()], [1, 2, 3, 4, 5])
        self.assertEqual(self.transcript()[0]["content"], {"text": "haz algo"})
        self.sin_vm()
        self.assertEqual(test_opencode.hijos_del_falso(), [])

    def test_la_recogida_va_antes_de_borrar_la_vm_y_result_json_es_lo_ultimo(self):
        escritos = []
        real = os.replace

        def replace(origen, destino, *a, **kw):
            escritos.append(os.path.basename(destino))
            return real(origen, destino, *a, **kw)

        self.STEPS[1]["writes"] = {os.path.join(self.proyecto, "hola.txt"): "hola"}
        with unittest.mock.patch("os.replace", replace):
            self.assertEqual(self.correr_opencode(self.STEPS), 0, self.stderr)
        orden = [n for n in escritos if n in ("opencode-export.json", "opencode-messages.json", "transcript.jsonl", "changes.patch", "result.json")]
        self.assertEqual(orden, ["opencode-export.json", "opencode-messages.json", "transcript.jsonl", "changes.patch", "result.json"])
        llamadas = self.fake.calls()
        export = [n for n, c in enumerate(llamadas) if c.command == "exec" and "/export" in " ".join(c.exec["argv"])]
        borrado = [n for n, c in enumerate(llamadas) if c.command == "rm"]
        self.assertEqual(len(export), 1)
        self.assertLess(export[0], borrado[0])

    def test_mismos_ficheros_y_campos_que_con_claude(self):
        self.assertEqual(self.correr_completa(), 0, self.stderr)
        del_opencode = sorted(os.listdir(self.out))
        campos_opencode = list(self.resultado())
        otra = os.path.join(self.root, "res-claude")
        self.fake.claude(match=test_result.CLAUDE, steps=[{"say": "Miro."}], session_id="1e7d7157", result={"result": "Hecho."})
        self.fake.projects_tar(test_result.CONVERSACION)
        self.assertEqual(self.correr(execution.Execution(self.ctx(agent="claude", output=otra), terminal=io.StringIO())), 0, self.stderr)
        self.assertEqual(sorted(os.listdir(otra)), del_opencode)
        self.assertEqual(list(output_json(otra, "result.json")), campos_opencode)
        self.assertEqual(sorted(output_json(otra, "status.json")), sorted(output_json(self.out, "status.json")))


def output_json(carpeta, nombre):
    return out.read_json(os.path.join(carpeta, nombre))


class SubagentesTest(Ejecucion):
    def test_los_subagentes_cuentan_en_result_json_y_en_el_transcript(self):
        self.assertEqual(self.correr_opencode([{"say": "Lanzo."}, {"subagent": "explore", "for": 0.4}, {"say": "Fin."}]), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["subagents"], r["turns"]), ("completed", 1, 2))
        self.assertEqual(r["tool_calls"], {"subagent": 1})
        self.assertEqual(r["tokens"], tokens(140, 30, 35, 0, 7))  # la principal y la hija
        self.assertAlmostEqual(r["cost_usd"], 0.0143)
        self.assertEqual(r["models_used"], [MODELO])
        self.assertEqual(r["models"][MODELO]["tokens"], tokens(20, 10, 6, 0, 2))
        self.assertEqual(r["final_message"], "Fin.")
        eventos = self.transcript()
        hijas = {e["source"] for e in eventos if e["source"] != "main"}
        self.assertEqual(len(hijas), 1)
        fuente = hijas.pop()
        self.assertTrue(fuente.startswith("subagent:ses_"))
        self.assertEqual([e["type"] for e in eventos if e["source"] == fuente], ["subagent_start", "user_message", "assistant_message", "subagent_end"])
        inicio = self.eventos("subagent_start")[0]["content"]
        self.assertEqual((inicio["subagent_type"], inicio["description"]), ("explore", "tarea"))
        self.assertEqual([e["seq"] for e in eventos], list(range(1, len(eventos) + 1)))
        self.assertTrue(any(n.startswith("opencode-export-ses_") for n in os.listdir(self.res("native"))))
        self.sin_vm()
        self.assertEqual(test_opencode.hijos_del_falso(), [])


class EstadosDeEjecucionTest(Ejecucion):
    def test_cuota_agotada(self):
        codigo = self.correr_opencode([], {"outcome": "failed", "error": {"type": "provider.free-limit", "message": "Free usage limit reached"}})
        self.assertEqual(codigo, status_mod.EXIT_CODES["quota_exhausted"])
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), ("quota_exhausted", codigo))
        self.assertIn("agotó su cuota", r["error"])
        self.assertIn("provider.free-limit: Free usage limit reached", r["error"])
        errores = self.eventos("error")
        self.assertEqual([e["content"]["message"] for e in errores], ["provider.free-limit: Free usage limit reached"])
        self.assertIn("Estado: quota_exhausted", self.stdout)

    def test_error_del_modelo_es_failed_y_sale_una_sola_vez_en_el_transcript(self):
        codigo = self.correr_opencode([{"say": "Voy."}], {"outcome": "failed", "error": {"type": "provider.auth", "message": "Incorrect API key", "status": 401}})
        self.assertEqual(codigo, status_mod.EXIT_CODES["failed"])
        r = self.resultado()
        self.assertEqual(r["status"], "failed")
        self.assertIn("provider.auth: Incorrect API key", r["error"])
        self.assertEqual(len(self.eventos("error")), 1)  # el del mensaje del asistente y el del `idle` son el mismo
        self.assertEqual(r["final_message"], "Voy.")
        self.assertEqual(r["tokens"], tokens(100, 20, 30, 0, 5))

    def test_error_solo_en_el_idle_sin_mensaje_del_asistente(self):
        self.correr_opencode([], {"outcome": "failed", "error": {"type": "provider.no-route", "message": "Model unavailable: opencode/x"},
                                  "assistant_error": False})
        self.assertEqual(self.resultado()["status"], "failed")
        self.assertEqual([e["content"]["message"] for e in self.eventos("error")], ["provider.no-route: Model unavailable: opencode/x"])
        self.assertEqual((self.resultado()["turns"], self.resultado()["final_message"]), (0, None))

    def test_el_error_de_failed_sin_evento_sale_del_idle_recogido(self):
        # `session.execution.failed` no llegó por los eventos: el `error` se toma del `idle` de lo recogido para saber que fue de cuota.
        original = opencode_runner_exec_error()
        with original:
            codigo = self.correr_opencode([], {"outcome": "failed", "error": {"type": "provider.go-limit", "message": "Go limit"}})
        self.assertEqual(self.resultado()["status"], "quota_exhausted")
        self.assertEqual(codigo, status_mod.EXIT_CODES["quota_exhausted"])

    def test_una_sesion_interrumpida_sin_pedirlo_es_failed(self):
        # Cancelar el form (el último recurso cuando no se puede contestar) termina el turno entero con `interrupted`.
        self.fake.opencode(steps=[{"ask": test_asking.DOS}, {"say": "nunca"}], reject_reply=[500, {"_tag": "Boom"}])
        ex = self.ejecucion(answerer=test_asking.Base.script(self, test_opencode_asking.CONTESTA_DOS))
        ex.runner_kwargs.update(reply_retry_s=0.02, reply_attempts=2)
        self.assertEqual(self.correr(ex), status_mod.EXIT_CODES["failed"], self.stderr)
        r = self.resultado()
        self.assertEqual(r["status"], "failed")
        self.assertIn("sin que lo pidiera agent-sandbox", r["error"])
        self.assertFalse(r["questions_supported"])
        tipos_ = [e["type"] for e in self.transcript()]
        self.assertIn("question", tipos_)
        self.assertIn("question_not_supported", tipos_)

    def test_stopped_recoge_lo_que_habia(self):
        self.fake.opencode(steps=[{"say": "empiezo"}, {"tool": "shell", "input": {"command": "ls"}, "output": "a"}, {"sleep": 60, "say": "nunca"}])
        ex = self.ejecucion()

        def parar():
            for _ in range(500):
                if ex.runner is not None and "shell: ls" in ex.terminal.getvalue():
                    return ex.runner.request_stop("SIGTERM")
                time.sleep(0.02)

        threading.Thread(target=parar, daemon=True).start()
        self.assertEqual(self.correr(ex), status_mod.EXIT_CODES["stopped"])
        r = self.resultado()
        self.assertEqual((r["status"], r["error"]), ("stopped", "Parado (SIGTERM)."))
        self.assertEqual([e["type"] for e in self.transcript()][:4], ["user_message", "assistant_message", "tool_call", "tool_result"])
        self.assertEqual(r["tool_calls"], {"shell": 1})
        self.assertEqual(r["final_message"], "empiezo")
        self.assertTrue(os.path.exists(self.res("native", "opencode-export.json")))
        self.sin_vm()

    def test_timeout_del_host_recoge_lo_que_habia(self):
        self.fake.opencode(steps=[{"say": "empiezo"}, {"sleep": 120, "say": "nunca"}])
        ex = self.ejecucion(timeout_s=1)
        ex.host_limit_s = 2.5
        self.assertEqual(self.correr(ex), status_mod.EXIT_CODES["timeout"])
        r = self.resultado()
        self.assertEqual(r["status"], "timeout")
        self.assertEqual(r["final_message"], "empiezo")
        self.assertTrue(os.path.exists(self.res("transcript.jsonl")))
        self.sin_vm()

    def test_infra_error_si_falla_la_api(self):
        self.fake.opencode(steps=[], reject={"POST /api/session": [500, {"_tag": "UnknownError", "message": "boom"}]})
        self.assertEqual(self.correr(self.ejecucion()), status_mod.EXIT_CODES["infra_error"])
        r = self.resultado()
        self.assertEqual(r["status"], "infra_error")
        self.assertIsNone(r["session_id"])
        # No llegó a haber sesión: la recogida no tiene nada que hacer y el transcript queda vacío.
        self.assertEqual((r["tool_calls"], r["subagents"], r["final_message"], r["turns"]), ({}, 0, None, None))
        with open(self.res("transcript.jsonl"), encoding="utf-8") as f:
            self.assertEqual(f.read(), "")
        self.sin_vm()


def opencode_runner_exec_error():
    """Hace que el runner no apunte el `error` de `session.execution.failed` (como si el evento se hubiera perdido)."""
    from agent_sandbox import opencode_runner

    original = opencode_runner.OpenCodeRunner._handle_event

    def sin_error(self, evento):
        if evento.get("type") == opencode.EVENT_EXEC_FAILED:
            return None
        return original(self, evento)

    return unittest.mock.patch.object(opencode_runner.OpenCodeRunner, "_handle_event", sin_error)


class RecogidaQueFallaTest(Ejecucion):
    def test_sin_export_ni_mensajes_no_hay_transcript_y_el_estado_no_cambia(self):
        codigo = self.correr_opencode([{"say": "Hecho."}], opciones={"no_export": True, "no_messages": True})
        self.assertEqual(codigo, 0, self.stderr)
        r = self.resultado()
        self.assertEqual(r["status"], "completed")
        self.assertIn("No se recogió la conversación de OpenCode", r["error"])
        self.assertEqual((r["tool_calls"], r["subagents"], r["final_message"], r["turns"], r["duration_api_ms"]), (None, None, None, None, None))
        self.assertFalse(os.path.exists(self.res("transcript.jsonl")))
        self.assertEqual(r["tokens"], tokens(100, 20, 30, 0, 5))  # lo de la sesión, que no depende de la recogida
        self.assertEqual(list(r["models"]), [MODELO])
        self.assertIn("Aviso: No se recogió la conversación de OpenCode", self.stderr)
        self.sin_vm()

    def test_sin_export_el_transcript_sale_de_los_mensajes(self):
        self.assertEqual(self.correr_opencode([{"say": "Hecho."}], opciones={"no_export": True}), 0, self.stderr)
        r = self.resultado()
        self.assertIn("No se recogió el export", r["error"])
        self.assertEqual(r["final_message"], "Hecho.")
        self.assertEqual([e["type"] for e in self.transcript()], ["user_message", "assistant_message"])

    def test_una_hija_que_no_se_pudo_recoger_no_tumba_la_principal(self):
        original = opencode_native.collect_native

        def sin_hijas(api, ctx, session_id, *, hint_children=()):
            info = original(api, ctx, session_id, hint_children=hint_children)
            for n in os.listdir(os.path.join(ctx.output, "native")):
                if n.startswith(("opencode-export-ses", "opencode-messages-ses")):
                    os.unlink(os.path.join(ctx.output, "native", n))
            return info

        with unittest.mock.patch.object(opencode_native, "collect_native", sin_hijas):
            self.correr_opencode([{"say": "Lanzo."}, {"subagent": "explore", "for": 0.3}, {"say": "Fin."}])
        r = self.resultado()
        self.assertEqual((r["status"], r["subagents"], r["final_message"]), ("completed", 0, "Fin."))

    def test_una_senal_que_corta_la_recogida_no_deja_transcript(self):
        def corta(*a, **kw):
            raise execution.StopRequested("SIGINT")

        with unittest.mock.patch.object(opencode_native, "collect_native", corta):
            self.assertEqual(self.correr_opencode([{"say": "Hecho."}]), 0, self.stderr)
        r = self.resultado()
        self.assertIn("No se recogió la conversación de OpenCode: se interrumpió la recogida (SIGINT)", r["error"])
        self.assertFalse(os.path.exists(self.res("transcript.jsonl")))
        self.assertEqual((r["tool_calls"], r["final_message"]), (None, None))
        self.sin_vm()


class PreguntasEnElTranscriptTest(Ejecucion):
    def test_la_pregunta_contestada_se_mezcla_con_la_herramienta_question(self):
        self.fake.opencode(steps=[{"ask": test_asking.DOS}, {"say": "Hecho."}])
        ex = self.ejecucion(answerer=test_asking.Base.script(self, test_opencode_asking.CONTESTA_DOS))
        self.assertEqual(self.correr(ex), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["questions"], r["questions_supported"]), (1, True))
        self.assertEqual(r["tool_calls"], {"question": 1})
        eventos = self.transcript()
        self.assertEqual([e["type"] for e in eventos], ["user_message", "tool_call", "question", "answer", "tool_result", "assistant_message"])
        pregunta = next(e for e in eventos if e["type"] == "question")
        self.assertEqual(pregunta["content"]["id"], "001")
        self.assertEqual(next(e for e in eventos if e["type"] == "answer")["content"]["answered_by"], "answerer")
        llamada = next(e for e in eventos if e["type"] == "tool_call")
        self.assertEqual(llamada["content"]["name"], "question")
        self.assertEqual(len(llamada["content"]["input"]["questions"]), 2)
        self.assertIn("User has answered your questions", next(e for e in eventos if e["type"] == "tool_result")["content"]["output"])
        self.assertEqual([e["seq"] for e in eventos], list(range(1, len(eventos) + 1)))
        self.assertEqual([e["ts"] for e in eventos], sorted(e["ts"] for e in eventos))

    def test_sin_api_de_forms_queda_question_not_supported_y_la_llamada(self):
        self.fake.opencode(steps=[{"tool": "question", "input": test_opencode_asking.HERRAMIENTA, "output": "x"}, {"say": "Uso H2."}],
                           forms_api=False)
        self.assertEqual(self.correr(self.ejecucion()), 0, self.stderr)
        r = self.resultado()
        self.assertFalse(r["questions_supported"])
        eventos = self.transcript()
        self.assertEqual(sum(1 for e in eventos if e["type"] == "question_not_supported"), 1)
        self.assertEqual(next(e for e in eventos if e["type"] == "question_not_supported")["content"]["decision"], "Uso H2.")
        self.assertEqual(r["tool_calls"], {"question": 1})


if __name__ == "__main__":
    unittest.main()
