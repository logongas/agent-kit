"""transcript.jsonl desde la conversación nativa de Claude (transcript.py).

Las conversaciones de `tests/data/` salen de ejecuciones reales (Claude Code 2.1.346, Haiku), recortadas y
saneadas: `claude_herramientas` (un Read y un Bash que falla), `claude_subagentes` (un `Explore` en
segundo plano con un Bash y un Read), `claude_error` (un modelo que no existe) y `claude_linea_rara` (la
primera con líneas que no se entienden). El resto de los casos se montan al vuelo con líneas sintéticas.
"""

import json
import os
import shutil
import tempfile
import unittest
from unittest import mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)

from agent_sandbox import output as out, transcript

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
SID = "647bddbd-697d-4042-920b-030801dced42"
SID_SUB = "54824df0-bb4b-484c-9e97-4069a172af7a"
AGENT = "a564bbf83cdafb1a6"


def data_native(case):
    return os.path.join(DATA, case, "claude-projects")


def kinds(res):
    return [e["type"] for e in res.events]


def of_type(res, tipo):
    return [e for e in res.events if e["type"] == tipo]


class Montaje(unittest.TestCase):
    """Una carpeta temporal donde montar conversaciones nativas a mano."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.native = os.path.join(self.root, "native", "claude-projects")

    def session(self, lines, sid="sess-1", project="-p", raw=False):
        """Escribe `<native>/<project>/<sid>.jsonl` con `lines` (dicts, o textos si `raw`) y devuelve su ruta."""
        ruta = os.path.join(self.native, project, sid + ".jsonl")
        self.write(ruta, lines, raw)
        return ruta

    def subagent(self, ruta_sesion, agent_id, lines, meta=None):
        base = os.path.splitext(ruta_sesion)[0]
        ruta = os.path.join(base, "subagents", "agent-%s.jsonl" % agent_id)
        self.write(ruta, lines)
        if meta is not None:
            with open(os.path.join(base, "subagents", "agent-%s.meta.json" % agent_id), "w", encoding="utf-8") as f:
                json.dump(meta, f)
        return ruta

    def write(self, ruta, lines, raw=False):
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            for linea in lines:
                f.write((linea if raw else json.dumps(linea, ensure_ascii=False)) + "\n")


def user(content, ts="2026-12-12T10:00:00.000Z", **extra):
    return {"type": "user", "timestamp": ts, "message": {"role": "user", "content": content}, **extra}


def assistant(blocks, ts="2026-12-12T10:00:01.000Z", model="claude-haiku-5-5", **extra):
    return {"type": "assistant", "timestamp": ts, "message": {"model": model, "role": "assistant", "content": blocks}, **extra}


def tool_use(identificador, name="Bash", entrada=None):
    return {"type": "tool_use", "id": identificador, "name": name, "input": entrada if entrada is not None else {}}


def tool_result(identificador, content="ok", is_error=None):
    bloque = {"type": "tool_result", "tool_use_id": identificador, "content": content}
    if is_error is not None:
        bloque["is_error"] = is_error
    return bloque


class DatosRealesTest(unittest.TestCase):
    """Las conversaciones de `tests/data/`."""

    def test_herramientas(self):
        res = transcript.build_transcript(data_native("claude_herramientas"), SID)
        self.assertEqual(kinds(res), [
            "user_message", "tool_call", "tool_result", "tool_call", "tool_result", "assistant_message",
        ])
        self.assertEqual(res.events_written, 6)
        self.assertEqual(res.skipped_lines, 0)
        self.assertEqual(res.warnings, [])
        self.assertEqual(res.tool_calls, {"Read": 1, "Bash": 1})
        self.assertEqual(res.subagents, 0)
        self.assertEqual(res.session_id, SID)
        e = res.events
        self.assertEqual([x["seq"] for x in e], [1, 2, 3, 4, 5, 6])
        self.assertTrue(all(x["source"] == "main" and x["schema_version"] == 1 for x in e))
        self.assertTrue(e[0]["content"]["text"].startswith("Lee el fichero notas.txt"))
        self.assertEqual(e[0]["ts"], "2026-12-12T16:49:57Z")
        # tool_call / tool_result casados por id
        self.assertEqual(e[1]["content"]["name"], "Read")
        self.assertEqual(e[1]["content"]["input"], {"file_path": "/work/proyecto/notas.txt"})
        self.assertEqual(e[2]["content"], {"id": e[1]["content"]["id"], "is_error": False, "output": "1\thola mundo\n2\t"})
        self.assertEqual(e[3]["content"]["name"], "Bash")
        self.assertEqual(e[4]["content"]["id"], e[3]["content"]["id"])
        self.assertTrue(e[4]["content"]["is_error"])
        self.assertIn("No such file or directory", e[4]["content"]["output"])
        self.assertEqual(e[5]["content"]["model"], "claude-haiku-5-5")
        self.assertIn("hola mundo", e[5]["content"]["text"])
        # contabilidad de Claude: ignorada sin contarla como línea que no se entiende
        self.assertIn("queue-operation", res.ignored_types)

    def test_thinking_vacio_no_da_reasoning(self):
        res = transcript.build_transcript(data_native("claude_subagentes"), SID_SUB)
        self.assertEqual(of_type(res, "reasoning"), [])

    def test_subagentes(self):
        res = transcript.build_transcript(data_native("claude_subagentes"), SID_SUB)
        self.assertEqual(res.subagents, 1)
        self.assertEqual(res.tool_calls, {"Agent": 1, "Bash": 1, "Read": 1})  # cuenta los del subagente
        fuente = "subagent:" + AGENT
        self.assertEqual([x["seq"] for x in res.events], list(range(1, len(res.events) + 1)))
        # el inicio y el fin rodean todo lo del subagente
        inicio = [i for i, x in enumerate(res.events) if x["type"] == "subagent_start"]
        fin = [i for i, x in enumerate(res.events) if x["type"] == "subagent_end"]
        self.assertEqual((len(inicio), len(fin)), (1, 1))
        propios = [i for i, x in enumerate(res.events) if x["source"] == fuente]
        self.assertEqual((propios[0], propios[-1]), (inicio[0], fin[0]))
        self.assertTrue(all(res.events[i]["source"] == fuente for i in propios))
        self.assertEqual(res.events[inicio[0]]["content"], {"id": AGENT, "subagent_type": "Explore", "description": "Mirar notas"})
        self.assertEqual(res.events[fin[0]]["content"], {"id": AGENT})
        # el prompt del subagente es su primer mensaje
        self.assertEqual(res.events[inicio[0] + 1]["type"], "user_message")
        self.assertTrue(res.events[inicio[0] + 1]["content"]["text"].startswith("Lee el fichero app.py"))
        # la llamada que lo lanzó es de la sesión principal, anterior a su inicio
        agente = of_type(res, "tool_call")[0]
        self.assertEqual((agente["source"], agente["content"]["name"]), ("main", "Agent"))
        self.assertLess(agente["seq"], res.events[inicio[0]]["seq"])
        # sus herramientas
        sub_calls = [x["content"]["name"] for x in res.events if x["source"] == fuente and x["type"] == "tool_call"]
        self.assertEqual(sub_calls, ["Bash", "Read"])
        # fechas en orden
        self.assertEqual([x["ts"] for x in res.events], sorted(x["ts"] for x in res.events))
        # el <task-notification> y el recordatorio `isMeta` los mete Claude: no son de la persona
        mensajes = [x["content"]["text"] for x in of_type(res, "user_message") if x["source"] == "main"]
        self.assertEqual(len(mensajes), 1)
        self.assertNotIn("task-notification", json.dumps(res.events))
        self.assertNotIn("tools-used-before-summary", json.dumps(res.events))
        # sus mensajes los dos agentes
        self.assertEqual(len([x for x in of_type(res, "assistant_message") if x["source"] == "main"]), 2)

    def test_error_de_la_api(self):
        res = transcript.build_transcript(data_native("claude_error"))
        self.assertEqual(kinds(res), ["user_message", "error"])
        error = res.events[1]
        self.assertEqual(list(error["content"]), ["message"])
        self.assertIn("claude-inexistente-9", error["content"]["message"])
        self.assertEqual(of_type(res, "assistant_message"), [])  # el mensaje sintético no es una respuesta
        self.assertEqual(res.tool_calls, {})

    def test_linea_rara(self):
        limpio = transcript.build_transcript(data_native("claude_herramientas"), SID)
        res = transcript.build_transcript(data_native("claude_linea_rara"), SID)
        # no es JSON, un array, un objeto sin type, un mensaje que no es un objeto y una línea cortada a medias
        self.assertEqual(res.skipped_lines, 5)
        self.assertEqual(len(res.warnings), 1)
        self.assertIn("5", res.warnings[0])
        self.assertIn("no se entienden", res.warnings[0])
        # lo demás sale igual (un type desconocido se ignora sin contarse)
        self.assertEqual(res.events, limpio.events)
        self.assertIn("tool_use_en_la_raiz", res.ignored_types)

    def test_sin_session_id_vale_el_unico(self):
        res = transcript.build_transcript(data_native("claude_herramientas"))
        self.assertEqual(res.session_id, SID)
        self.assertEqual(res.warnings, [])
        self.assertEqual(res.events_written, 6)


class SesionTest(Montaje):
    def test_sin_carpeta_native_el_transcript_queda_vacio(self):
        res = transcript.build_transcript(os.path.join(self.root, "no-existe"), "x")
        self.assertEqual((res.events, res.events_written, res.skipped_lines, res.subagents), ([], 0, 0, 0))
        self.assertEqual((res.tool_calls, res.warnings, res.session_id), ({}, [], None))

    def test_carpeta_vacia_sin_aviso(self):
        os.makedirs(os.path.join(self.native, "-p", "memory"))
        for sid in ("x", None):
            res = transcript.build_transcript(self.native, sid)
            self.assertEqual((res.events_written, res.warnings), (0, []))

    def test_session_id_que_no_esta_avisa(self):
        self.session([user("hola")], sid="otra")
        res = transcript.build_transcript(self.native, "buscada")
        self.assertEqual(res.events_written, 0)
        self.assertEqual(len(res.warnings), 1)
        self.assertIn("buscada", res.warnings[0])

    def test_session_id_con_ruta_no_se_sigue(self):
        self.session([user("hola")], sid="otra")
        for sid in ("../otra", "-p/otra", ".."):
            self.assertEqual(transcript.build_transcript(self.native, sid).events_written, 0)

    def test_session_id_elige_su_fichero(self):
        self.session([user("a")], sid="uno")
        self.session([user("b")], sid="dos", project="-q")
        res = transcript.build_transcript(self.native, "uno")
        self.assertEqual(res.events[0]["content"]["text"], "a")

    def test_sin_session_id_la_mas_reciente(self):
        vieja = self.session([user("vieja")], sid="vieja")
        self.session([user("nueva")], sid="nueva", project="-q")
        os.utime(vieja, (1000, 1000))
        res = transcript.build_transcript(self.native)
        self.assertEqual(res.session_id, "nueva")
        self.assertEqual(res.events[0]["content"]["text"], "nueva")
        self.assertEqual(len(res.warnings), 1)  # y avisa de que había dos

    def test_los_jsonl_de_subagentes_no_son_sesiones(self):
        ruta = self.session([user("hola")], sid="s")
        self.subagent(ruta, "abc", [user("prompt")], meta={"agentType": "Plan", "description": "d"})
        res = transcript.build_transcript(self.native)  # solo `s.jsonl` es una sesión
        self.assertEqual(res.session_id, "s")
        self.assertEqual(res.warnings, [])


class EventosTest(Montaje):
    def build(self, lines, **kw):
        self.session(lines)
        return transcript.build_transcript(self.native, "sess-1", **kw)

    def test_formato_de_cada_evento(self):
        res = self.build([
            user("hola"),
            assistant([{"type": "thinking", "thinking": "pienso", "signature": "x"}, {"type": "text", "text": "dime"}]),
        ])
        e = res.events
        self.assertEqual(list(e[0]), ["schema_version", "seq", "ts", "source", "type", "content"])
        self.assertEqual(e[0]["content"], {"text": "hola"})
        self.assertEqual(e[1]["type"], "reasoning")
        self.assertEqual(e[1]["content"], {"text": "pienso"})
        self.assertEqual(e[2]["content"], {"text": "dime", "model": "claude-haiku-5-5"})

    def test_thinking_vacio_o_solo_firma_no_da_evento(self):
        res = self.build([assistant([{"type": "thinking", "thinking": "", "signature": "abc"}]),
                          assistant([{"type": "thinking", "signature": "abc"}]),
                          assistant([{"type": "redacted_thinking", "data": "zzz"}]),
                          assistant([{"type": "text", "text": "   "}])])
        self.assertEqual((res.events, res.skipped_lines), ([], 0))

    def test_un_bloque_por_linea_con_el_mismo_message_id(self):
        # Claude escribe una línea por bloque, todas con el mismo message.id: cada una es su evento
        mensaje = {"model": "m", "id": "msg_1", "role": "assistant"}
        res = self.build([
            {"type": "assistant", "timestamp": "2026-12-12T10:00:01.000Z", "uuid": "u1",
             "message": {**mensaje, "content": [{"type": "text", "text": "voy"}]}},
            {"type": "assistant", "timestamp": "2026-12-12T10:00:01.100Z", "uuid": "u2",
             "message": {**mensaje, "content": [tool_use("t1", "Read", {"file_path": "/a"})]}},
            {"type": "assistant", "timestamp": "2026-12-12T10:00:01.200Z", "uuid": "u3",
             "message": {**mensaje, "content": [tool_use("t2", "Read", {"file_path": "/b"})]}},
        ])
        self.assertEqual(kinds(res), ["assistant_message", "tool_call", "tool_call"])
        self.assertEqual(res.tool_calls, {"Read": 2})

    def test_varios_bloques_en_una_linea(self):
        res = self.build([
            assistant([{"type": "text", "text": "a"}, tool_use("t1"), tool_use("t2", "Edit")]),
            user([tool_result("t1", "uno"), tool_result("t2", "dos", True), {"type": "text", "text": "y sigue"}]),
        ])
        self.assertEqual(kinds(res), ["assistant_message", "tool_call", "tool_call", "tool_result", "tool_result", "user_message"])
        self.assertEqual([x["content"]["id"] for x in of_type(res, "tool_result")], ["t1", "t2"])
        self.assertEqual([x["content"]["is_error"] for x in of_type(res, "tool_result")], [False, True])
        self.assertEqual(res.events[-1]["content"], {"text": "y sigue"})
        self.assertEqual(res.tool_calls, {"Bash": 1, "Edit": 1})

    def test_tool_result_con_lista_de_bloques_se_aplana(self):
        res = self.build([
            user([tool_result("t1", [{"type": "text", "text": "línea 1"}, {"type": "text", "text": "línea 2"}])]),
            user([tool_result("t2", [{"type": "text", "text": "x"}, {"type": "image", "source": {}}])]),
            user([tool_result("t3", None)]),
            user([tool_result("t4", "")]),
        ])
        salidas = [x["content"]["output"] for x in of_type(res, "tool_result")]
        self.assertEqual(salidas, ["línea 1\nlínea 2", "x\n[imagen]", "", ""])

    def test_tool_result_sin_su_llamada_tambien_sale(self):
        res = self.build([user([tool_result("huerfano", "x")])])
        self.assertEqual(kinds(res), ["tool_result"])

    def test_tool_result_sin_id_se_cuenta_como_linea_rara(self):
        res = self.build([user([{"type": "tool_result", "content": "x"}])])
        self.assertEqual((res.events, res.skipped_lines), ([], 1))

    def test_texto_de_la_persona_en_lista_de_bloques(self):
        res = self.build([user([{"type": "text", "text": "uno"}, {"type": "text", "text": "dos"},
                                {"type": "image", "source": {}}])])
        self.assertEqual(res.events[0]["content"], {"text": "uno\ndos"})

    def test_lo_que_mete_claude_no_es_de_la_persona(self):
        res = self.build([
            user("<system-reminder>x</system-reminder>", isMeta=True),
            user("resumen de la conversación", isCompactSummary=True),
            user("<task-notification>x</task-notification>", origin={"kind": "task-notification"}),
            user("de la persona", origin={"kind": "human"}),
            user(""),
            user("   "),
        ])
        self.assertEqual([x["content"]["text"] for x in res.events], ["de la persona"])
        self.assertEqual(res.skipped_lines, 0)

    def test_error_de_la_api_y_system_ignorado(self):
        res = self.build([
            assistant([{"type": "text", "text": "API Error: 529 overloaded"}], model="<synthetic>",
                      isApiErrorMessage=True, error="unknown"),
            assistant([{"type": "text", "text": "Not logged in"}], model="<synthetic>", isApiErrorMessage=True),
            assistant([], isApiErrorMessage=True, error="rate_limit"),
            {"type": "system", "subtype": "api_error", "timestamp": "2026-12-12T10:00:02Z", "error": {"x": 1}},
        ])
        self.assertEqual(kinds(res), ["error", "error", "error"])
        self.assertEqual([x["content"]["message"] for x in res.events],
                         ["API Error: 529 overloaded", "Not logged in", "rate_limit"])

    def test_herramientas_del_servidor(self):
        res = self.build([
            assistant([{"type": "server_tool_use", "id": "s1", "name": "web_search", "input": {"query": "q"}},
                       {"type": "web_search_tool_result", "tool_use_id": "s1", "content": [{"type": "text", "text": "r"}]}]),
        ])
        self.assertEqual(kinds(res), ["tool_call", "tool_result"])
        self.assertEqual(res.tool_calls, {"web_search": 1})

    def test_lineas_que_no_se_entienden(self):
        # las líneas sueltas se escriben en crudo
        ruta = os.path.join(self.native, "-p", "sess-1.jsonl")
        self.write(ruta, [
            "{ no es json", "[]", "3", "null", json.dumps({"sin": "tipo"}), json.dumps({"type": 3}),
            json.dumps({"type": "assistant"}),
            json.dumps({"type": "assistant", "message": {"content": 5}}),
            json.dumps({"type": "assistant", "message": {"content": ["texto suelto"]}}),
            json.dumps({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "X"}]}}),
            json.dumps({"type": "user", "message": {"content": 5}}),
            "", "   ",
            json.dumps(user("la buena")),
        ], raw=True)
        res = transcript.build_transcript(self.native, "sess-1")
        self.assertEqual([x["content"]["text"] for x in res.events], ["la buena"])
        self.assertEqual(res.skipped_lines, 11)
        self.assertEqual(len(res.warnings), 1)

    def test_una_linea_con_un_bloque_malo_no_tumba_a_las_demas(self):
        res = self.build([assistant([{"type": "text", "text": "a"}]), assistant([42]), assistant([{"type": "text", "text": "b"}])])
        self.assertEqual([x["content"]["text"] for x in res.events], ["a", "b"])
        self.assertEqual(res.skipped_lines, 1)

    def test_la_misma_linea_dos_veces_cuenta_una(self):
        linea = assistant([tool_use("t1")], uuid="u1")
        res = self.build([linea, linea])
        self.assertEqual((kinds(res), res.tool_calls), (["tool_call"], {"Bash": 1}))


class VariasSesionesTest(Montaje):
    """`every_session` (`run --terminal`): todas las conversaciones de la ejecución."""

    def build(self, **kw):
        return transcript.build_transcript(self.native, every_session=True, **kw)

    def at(self, minuto):
        return "2026-12-12T10:%02d:00.000Z" % minuto

    def turno(self, minuto, texto):
        return [user(texto, ts=self.at(minuto)), assistant([{"type": "text", "text": texto.upper()}], ts=self.at(minuto + 1))]

    def test_una_sola_sesion(self):
        ruta = self.session(self.turno(0, "hola"), sid="s1")
        res = self.build()
        self.assertEqual([(e["type"], e["session_id"]) for e in res.events], [("user_message", "s1"), ("assistant_message", "s1")])
        self.assertEqual((res.session_id, res.session_file), ("s1", ruta))
        self.assertEqual([c.session_id for c in res.conversations], ["s1"])
        self.assertEqual(res.warnings, [])

    def test_la_respuesta_final_es_el_ultimo_texto_de_la_sesion_principal_de_la_ultima(self):
        self.session(sid="a", lines=[user("uno", ts="2026-12-12T10:00:00.000Z"),
                                     assistant([{"type": "text", "text": "de la primera"}], ts="2026-12-12T10:00:01.000Z")])
        self.session(sid="b", lines=[
            user("dos", ts="2026-12-12T11:00:00.000Z"),
            assistant([{"type": "text", "text": "antes"}], ts="2026-12-12T11:00:01.000Z"),
            assistant([{"type": "text", "text": "la buena"}], ts="2026-12-12T11:00:02.000Z"),
            assistant([{"type": "text", "text": "No response requested."}], ts="2026-12-12T11:00:03.000Z",
                      model="<synthetic>"),
        ])
        hijo = os.path.join(self.native, "-p", "b", "subagents", "agent-x.jsonl")
        os.makedirs(os.path.dirname(hijo))
        with open(hijo, "w", encoding="utf-8") as f:
            f.write(json.dumps(assistant([{"type": "text", "text": "del subagente"}], ts="2026-12-12T11:00:09.000Z")) + "\n")
        self.assertEqual(self.build().final_message, "la buena")

    def test_sin_every_session_los_eventos_no_llevan_session_id(self):
        self.session(self.turno(0, "hola"), sid="s1")
        res = transcript.build_transcript(self.native, "s1")
        self.assertTrue(all("session_id" not in e for e in res.events))

    def test_varias_en_orden_cronologico_con_sus_subagentes(self):
        # `a` se reanuda después de `b` (`/resume`): se intercalan y la última es `a`, aunque `b` empezó más tarde y
        # su fichero es el de `mtime` más nuevo. `c` (`/clear` y `/exit`) no tiene respuesta.
        a = self.session(self.turno(0, "uno") + self.turno(20, "tres"), sid="a")
        b = self.session(self.turno(10, "dos") + [assistant([tool_use("t1", "Agent")], ts=self.at(12))], sid="b")
        self.subagent(b, "x1", [assistant([tool_use("t2", "Read")], ts=self.at(13))])
        self.subagent(a, "x2", [assistant([tool_use("t3", "Read")], ts=self.at(22))])
        self.session([user("<command-name>/clear</command-name>", ts=self.at(30))], sid="c")
        os.utime(a, (1, 1))
        res = self.build()
        textos = [(e["content"]["text"], e["session_id"]) for e in res.events
                  if e["source"] == "main" and e["type"] == "user_message"]
        self.assertEqual(textos, [("uno", "a"), ("dos", "b"), ("tres", "a"), ("<command-name>/clear</command-name>", "c")])
        self.assertEqual([e["seq"] for e in res.events], list(range(1, len(res.events) + 1)))
        self.assertEqual([e["ts"] for e in res.events], sorted(e["ts"] for e in res.events))
        self.assertEqual({(e["source"], e["session_id"]) for e in res.events if e["source"] != "main"},
                         {("subagent:x1", "b"), ("subagent:x2", "a")})
        self.assertEqual(res.tool_calls, {"Agent": 1, "Read": 2})
        self.assertEqual(res.subagents, 2)
        self.assertEqual(res.session_id, "a")
        self.assertEqual([c.session_id for c in res.conversations], ["c", "b", "a"])
        self.assertEqual([len(c.subagent_paths) for c in res.conversations], [0, 1, 1])
        self.assertEqual(res.warnings, [])

    def test_un_meta_sin_su_jsonl_no_es_un_subagente(self):
        ruta = self.session(self.turno(0, "hola"), sid="s1")
        meta = os.path.join(os.path.splitext(ruta)[0], "subagents", "agent-x.meta.json")
        self.write(meta, [{"agentType": "Explore"}])
        self.assertEqual(self.build().subagents, 0)

    def test_una_ilegible_se_avisa_y_se_sigue_con_las_demas(self):
        self.session(self.turno(0, "uno"), sid="a")
        mala = self.session(self.turno(10, "dos"), sid="b")
        abrir = open

        def falla(ruta, *args, **kw):
            if ruta == mala:
                raise PermissionError(13, "Permiso denegado")
            return abrir(ruta, *args, **kw)

        with mock.patch.object(transcript, "open", falla, create=True):
            res = self.build()
        self.assertEqual({e["session_id"] for e in res.events}, {"a"})
        self.assertEqual(res.session_id, "a")
        self.assertEqual(res.warnings, ["No se pudo leer b.jsonl: Permiso denegado."])
        self.assertEqual({c.session_id: c.readable for c in res.conversations}, {"a": True, "b": False})

    def test_una_que_no_se_entiende_se_cuenta_y_se_sigue_con_las_demas(self):
        self.session(self.turno(0, "uno"), sid="a")
        self.session(["esto no es JSON", "{roto"], sid="b", raw=True)
        res = self.build()
        self.assertEqual(res.events_written, 2)
        self.assertEqual(res.session_id, "a")
        self.assertEqual(res.skipped_lines, 2)
        self.assertEqual(len(res.warnings), 1)

    def test_sin_conversaciones_queda_vacio(self):
        res = self.build()
        self.assertEqual((res.events, res.session_id, res.conversations), ([], None, []))


class OrdenTest(Montaje):
    def test_orden_por_fecha_y_seq_seguido(self):
        sesion = self.session([
            user("a", ts="2026-12-12T10:00:00.000Z"),
            assistant([{"type": "text", "text": "b"}], ts="2026-12-12T10:00:05.000Z"),
        ])
        self.subagent(sesion, "x1", [
            user("p", ts="2026-12-12T10:00:02.000Z"),
            assistant([{"type": "text", "text": "c"}], ts="2026-12-12T10:00:03.000Z"),
        ], meta={"agentType": "Plan", "description": "d"})
        res = transcript.build_transcript(self.native, "sess-1")
        self.assertEqual([(x["seq"], x["source"], x["type"]) for x in res.events], [
            (1, "main", "user_message"),
            (2, "subagent:x1", "subagent_start"),
            (3, "subagent:x1", "user_message"),
            (4, "subagent:x1", "assistant_message"),
            (5, "subagent:x1", "subagent_end"),
            (6, "main", "assistant_message"),
        ])

    def test_dos_subagentes_se_mezclan_por_fecha(self):
        sesion = self.session([user("a", ts="2026-12-12T10:00:00.000Z")])
        self.subagent(sesion, "b", [user("pb", ts="2026-12-12T10:00:03.000Z"), user("pb2", ts="2026-12-12T10:00:06.000Z")],
                      meta={"agentType": "Plan", "description": "B"})
        self.subagent(sesion, "a", [user("pa", ts="2026-12-12T10:00:04.000Z"), user("pa2", ts="2026-12-12T10:00:05.000Z")],
                      meta={"agentType": "Explore", "description": "A"})
        res = transcript.build_transcript(self.native, "sess-1")
        self.assertEqual(res.subagents, 2)
        self.assertEqual([(x["source"][-1], x["type"]) for x in res.events[1:]], [
            ("b", "subagent_start"), ("b", "user_message"), ("a", "subagent_start"), ("a", "user_message"),
            ("a", "user_message"), ("a", "subagent_end"), ("b", "user_message"), ("b", "subagent_end"),
        ])

    def test_una_fecha_hacia_atras_no_cambia_el_orden_del_fichero(self):
        self.session([user("1", ts="2026-12-12T10:00:05.000Z"), user("2", ts="2026-12-12T10:00:01.000Z"),
                      user("3", ts="2026-12-12T10:00:07.000Z")])
        res = transcript.build_transcript(self.native, "sess-1")
        self.assertEqual([x["content"]["text"] for x in res.events], ["1", "2", "3"])
        self.assertEqual([x["ts"] for x in res.events][1], "2026-12-12T10:00:01Z")  # su fecha, la que traía

    def test_sin_fecha_la_de_la_linea_anterior_o_la_de_ahora(self):
        from datetime import datetime, timezone
        ahora = datetime(2030, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
        sin = {"type": "user", "message": {"role": "user", "content": "x"}}
        self.session([dict(sin), user("y", ts="2026-12-12T10:00:00.250Z"), dict(sin), {**sin, "timestamp": "basura"}])
        res = transcript.build_transcript(self.native, "sess-1", now=ahora)
        self.assertEqual([x["ts"] for x in res.events], [
            "2030-01-02T03:04:05Z", "2026-12-12T10:00:00Z", "2026-12-12T10:00:00Z", "2026-12-12T10:00:00Z",
        ])
        self.assertEqual([x["seq"] for x in res.events], [1, 2, 3, 4])

    def test_fechas_con_zona_y_sin_milesimas(self):
        self.session([user("a", ts="2026-12-12T12:00:00+02:00"), user("b", ts="2026-12-12T10:00:00.5Z"),
                      user("c", ts="2026-12-12 10:00:01")])
        res = transcript.build_transcript(self.native, "sess-1")
        self.assertEqual([x["ts"] for x in res.events], ["2026-12-12T10:00:00Z"] * 2 + ["2026-12-12T10:00:01Z"])

    def test_extra_events_se_mezclan_por_fecha(self):
        self.session([user("a", ts="2026-12-12T10:00:00Z"), user("b", ts="2026-12-12T10:00:10Z")])
        res = transcript.build_transcript(self.native, "sess-1", extra_events=[
            {"ts": "2026-12-12T10:00:05Z", "source": "main", "type": "question", "content": {"id": "001", "questions": []}},
        ])
        self.assertEqual(kinds(res), ["user_message", "question", "user_message"])
        self.assertEqual([x["seq"] for x in res.events], [1, 2, 3])


class SubagentesTest(Montaje):
    def test_sin_meta_el_tipo_y_la_descripcion_son_null(self):
        sesion = self.session([user("a")])
        self.subagent(sesion, "zz", [user("p")])
        res = transcript.build_transcript(self.native, "sess-1")
        self.assertEqual(of_type(res, "subagent_start")[0]["content"],
                         {"id": "zz", "subagent_type": None, "description": None})

    def test_meta_rota_o_con_tipos_raros(self):
        sesion = self.session([user("a")])
        self.subagent(sesion, "zz", [user("p")])
        with open(os.path.join(os.path.dirname(sesion), "sess-1", "subagents", "agent-zz.meta.json"), "w") as f:
            f.write("{ roto")
        self.subagent(sesion, "yy", [user("p")], meta={"agentType": 5, "description": ["x"]})
        res = transcript.build_transcript(self.native, "sess-1")
        self.assertEqual([x["content"] for x in of_type(res, "subagent_start")],
                         [{"id": "yy", "subagent_type": None, "description": None},
                          {"id": "zz", "subagent_type": None, "description": None}])

    def test_subagente_sin_eventos_se_fecha_con_la_llamada_que_lo_lanzo(self):
        sesion = self.session([assistant([tool_use("tu1", "Agent", {"description": "d"})], ts="2026-12-12T10:00:07.000Z")])
        self.subagent(sesion, "vacio", [], meta={"agentType": "Plan", "description": "d", "toolUseId": "tu1"})
        res = transcript.build_transcript(self.native, "sess-1")
        self.assertEqual(kinds(res), ["tool_call", "subagent_start", "subagent_end"])
        self.assertEqual([x["ts"] for x in res.events], ["2026-12-12T10:00:07Z"] * 3)
        self.assertEqual(res.subagents, 1)

    def test_subagente_anidado_y_conteo_de_herramientas(self):
        sesion = self.session([assistant([tool_use("t1", "Agent")], ts="2026-12-12T10:00:00Z")])
        self.subagent(sesion, "a1", [assistant([tool_use("t2", "Agent"), tool_use("t3", "Read")], ts="2026-12-12T10:00:01Z")],
                      meta={"agentType": "general-purpose", "description": "uno"})
        self.subagent(sesion, "a2", [assistant([tool_use("t4", "Read")], ts="2026-12-12T10:00:02Z")],
                      meta={"agentType": "Explore", "description": "dos", "toolUseId": "t2"})
        res = transcript.build_transcript(self.native, "sess-1")
        self.assertEqual(res.subagents, 2)
        self.assertEqual(res.tool_calls, {"Agent": 2, "Read": 2})

    def test_otros_ficheros_de_la_carpeta_de_subagentes_no_cuentan(self):
        sesion = self.session([user("a")])
        self.subagent(sesion, "a1", [user("p")], meta={})
        self.write(os.path.join(os.path.dirname(sesion), "sess-1", "subagents", "otra-cosa.jsonl"), [user("x")])
        self.write(os.path.join(os.path.dirname(sesion), "sess-1", "subagents", "agent-a1.txt"), [user("x")])
        res = transcript.build_transcript(self.native, "sess-1")
        self.assertEqual(res.subagents, 1)


class EscrituraTest(Montaje):
    def output(self):
        """Una carpeta de resultados con `native/claude-projects/` copiada de `tests/data/`."""
        salida = os.path.join(self.root, "out")
        shutil.copytree(data_native("claude_subagentes"), os.path.join(salida, "native", "claude-projects"))
        return salida

    def test_write_transcript(self):
        salida = self.output()
        res = transcript.write_transcript(salida, SID_SUB)
        ruta = os.path.join(salida, "transcript.jsonl")
        self.assertEqual(ruta, os.path.join(salida, out.TRANSCRIPT))
        self.assertEqual(res.path, ruta)
        with open(ruta, encoding="utf-8") as f:
            texto = f.read()
        self.assertTrue(texto.endswith("\n"))
        eventos = [json.loads(l) for l in texto.splitlines()]
        self.assertEqual(len(eventos), res.events_written)
        self.assertEqual(res.events_written, 13)
        self.assertEqual([e["seq"] for e in eventos], list(range(1, 14)))
        self.assertEqual(list(eventos[0]), ["schema_version", "seq", "ts", "source", "type", "content"])
        self.assertEqual(res.events, [])  # ya están en el fichero
        self.assertEqual((res.subagents, res.tool_calls), (1, {"Agent": 1, "Bash": 1, "Read": 1}))
        # nada a medias: ni temporales de la escritura atómica
        self.assertEqual(sorted(n for n in os.listdir(salida) if n.startswith(".")), [])
        self.assertIn("transcript.jsonl", os.listdir(salida))

    def test_sin_sesion_escribe_un_fichero_vacio(self):
        salida = os.path.join(self.root, "out")
        os.makedirs(salida)
        res = transcript.write_transcript(salida, "no-hay")
        self.assertEqual((res.events_written, res.skipped_lines, res.warnings), (0, 0, []))
        self.assertEqual(os.path.getsize(os.path.join(salida, "transcript.jsonl")), 0)

    def test_sobrescribe_el_anterior(self):
        salida = self.output()
        with open(os.path.join(salida, "transcript.jsonl"), "w") as f:
            f.write("viejo\n")
        transcript.write_transcript(salida, SID_SUB)
        with open(os.path.join(salida, "transcript.jsonl"), encoding="utf-8") as f:
            self.assertNotIn("viejo", f.read())

    def test_unicode_tal_cual_y_sustitutos_escapados(self):
        salida = os.path.join(self.root, "out")
        nativa = os.path.join(salida, "native", "claude-projects", "-p")
        os.makedirs(nativa)
        with open(os.path.join(nativa, "s.jsonl"), "w", encoding="utf-8") as f:
            f.write(json.dumps(user("ñandú ✓ 日本")) + "\n")
            f.write('{"type": "user", "message": {"role": "user", "content": "roto \\ud800 fin"}}\n')
        res = transcript.write_transcript(salida, "s")
        with open(os.path.join(salida, "transcript.jsonl"), encoding="utf-8") as f:
            lineas = f.read().splitlines()
        self.assertEqual(res.events_written, 2)
        self.assertIn("ñandú ✓ 日本", lineas[0])  # sin escapar
        self.assertEqual(json.loads(lineas[1])["content"]["text"], "roto \ud800 fin")

    def test_no_se_puede_escribir_es_oserror(self):
        with self.assertRaises(OSError):
            transcript.write_transcript(os.path.join(self.root, "no-existe"), "x")


class ParseTsTest(unittest.TestCase):
    def test_formatos(self):
        p = transcript.parse_ts
        self.assertEqual(p("2026-12-12T16:49:57.559Z").isoformat(), "2026-12-12T16:49:57.559000+00:00")
        self.assertEqual(p("2026-12-12T16:49:57Z").isoformat(), "2026-12-12T16:49:57+00:00")
        self.assertEqual(p("2026-12-12T18:49:57+0200").isoformat(), "2026-12-12T16:49:57+00:00")
        self.assertEqual(p("2026-12-12T16:49:57.1234567891Z").microsecond, 123456)
        self.assertEqual(p("2026-12-12T16:49:57").isoformat(), "2026-12-12T16:49:57+00:00")
        for malo in (None, 5, "", "ayer", "2026-13-45T00:00:00Z"):
            self.assertIsNone(p(malo))


if __name__ == "__main__":
    unittest.main()
