"""Las preguntas de OpenCode (forms): el `Asker` de la fase 3 con `OpenCodeRunner`, con el sbx falso y su OpenCode falso
(tests/fakes/opencode_fake.py). Las respuestas salen del `--answerer`, de una «terminal» falsa o de ficheros."""

import io
import os
import re
import threading
import time
import unittest

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import test_asking
import test_opencode
import test_result

from agent_sandbox import claude, execution, human, opencode, output, questions, runner
from test_asking import DOS, FalsaTerminal, P1, P2, PREGUNTA, una
from test_opencode import MODELO, PASSWORD

DECIDE = claude.WAIT_EXPIRED_MESSAGE
# La pregunta que habría hecho el agente con su herramienta `question` (con `multiple` en lugar de `multiSelect`).
HERRAMIENTA = {"questions": [{
    "question": P1, "header": "BD",
    "options": [{"label": "H2", "description": "En memoria."}, {"label": "PostgreSQL", "description": "En un contenedor."}],
}]}


class Ayudas:
    """Lo de `test_asking.Base` que no depende de Claude (`self.qdir`, `self.hilos`, `self.root`, `self.leer`...)."""

    esperar = test_asking.Base.esperar
    en_hilo = test_asking.Base.en_hilo
    _esperar_hilos = test_asking.Base._esperar_hilos
    escribir_fichero = test_asking.Base.escribir_fichero
    progreso_con = test_asking.Base.progreso_con
    script = test_asking.Base.script
    respuesta_json = test_asking.Base.respuesta_json


class Base(Ayudas, test_opencode.RunnerBase):
    def setUp(self):
        super().setUp()
        self.qdir = os.path.join(self.out, "questions")
        self.hilos = []
        self.addCleanup(self._esperar_hilos)

    def go(self, steps, *, ctx=None, opciones=None, antes=None, **kw):
        """Lanza el runner de OpenCode y devuelve el `RunOutcome`. Apunta en `self.estados` los cambios de `status.json`."""
        self.fake.opencode(steps=steps, **(opciones or {}))
        kw.setdefault("question_poll_s", 0.05)
        kw.setdefault("form_poll_s", 0.3)
        kw.setdefault("reply_retry_s", 0.05)
        r = self.runner(ctx, **kw)
        self.estados = []
        original = r.status.update

        def update(state, **k):
            self.estados.append((state, k.get("pending_question")))
            return original(state, **k)

        r.status.update = update
        if antes:
            antes(r)
        return r.run()

    def respuestas(self):
        """Los cuerpos de los `POST .../reply` que recibió el OpenCode falso."""
        return [p["body"] for p in self.fake.opencode_requests("POST", "/reply")]

    def sin_hilos(self):
        self.r.shutdown()
        vivos = [t.name for t in threading.enumerate() if t.name.startswith("agent-sandbox-")]
        self.assertEqual(vivos, [])
        self.assertEqual(test_opencode.hijos_del_falso(), [])

    def eventos_asker(self):
        return [(e["type"], e["source"]) for e in self.r.asker.events]

    def api(self):
        return opencode.Api(test_opencode.FalsaVm.name, PASSWORD)


# --- funciones puras --------------------------------------------------------------------------------


def campo(clave, tipo="string", titulo="Color", descripcion="¿Qué color?", opciones=("Azul", "Rojo")):
    return {"key": clave, "title": titulo, "description": descripcion, "type": tipo, "custom": True,
            "options": [{"value": o, "label": o, "description": "Es %s." % o.lower()} for o in opciones]}


def form(*campos, sesion="ses_1", id="frm_1"):
    return {"id": id, "sessionID": sesion, "title": "Questions", "metadata": {"kind": "question"}, "fields": list(campos)}


class FormTest(unittest.TestCase):
    def test_traduce_el_form_al_contrato(self):
        entrada, ref = opencode.parse_form(form(campo("q0"), campo("q1", "multiselect", "Extras", "¿Qué extras?", ("Docs", "CI"))))
        self.assertEqual(entrada["questions"], [
            {"question": "¿Qué color?", "header": "Color", "multiSelect": False,
             "options": [{"label": "Azul", "description": "Es azul."}, {"label": "Rojo", "description": "Es rojo."}]},
            {"question": "¿Qué extras?", "header": "Extras", "multiSelect": True,
             "options": [{"label": "Docs", "description": "Es docs."}, {"label": "CI", "description": "Es ci."}]},
        ])
        self.assertEqual((ref.session_id, ref.form_id, ref.keys, ref.multi), ("ses_1", "frm_1", ["q0", "q1"], [False, True]))
        self.assertEqual(ref.questions, entrada["questions"])
        # Lo que sale vale como pregunta del contrato.
        self.assertEqual(questions.normalize_questions(entrada), entrada["questions"])

    def test_lo_que_falta_se_completa(self):
        entrada, _ = opencode.parse_form(form(
            {"key": "q0", "title": "Solo título", "type": "string", "options": [{"value": "x"}, {"label": "", "value": ""}, "raro"]},
            {"key": "q1", "description": "Solo descripción", "options": []},
            {"title": "sin clave"},
        ))
        self.assertEqual(entrada["questions"], [
            {"question": "Solo título", "header": "Solo título", "multiSelect": False, "options": [{"label": "x", "description": ""}]},
            {"question": "Solo descripción", "header": "", "multiSelect": False, "options": []},
        ])

    def test_sin_campos_no_hay_preguntas(self):
        entrada, ref = opencode.parse_form(form())
        self.assertEqual((entrada, ref.keys), ({"questions": []}, []))
        with self.assertRaises(questions.InvalidQuestion):
            questions.normalize_questions(entrada)

    def respuesta(self, *entradas, by="human"):
        return {"answered_by": by, "answers": list(entradas)}

    def test_respuesta_segun_el_tipo_del_campo(self):
        _, ref = opencode.parse_form(form(campo("q0"), campo("q1", "multiselect")))
        cuerpo = opencode.form_answer(ref, self.respuesta(una(["Rojo"]), una(["Azul", "Rojo"])))
        self.assertEqual(cuerpo, {"q0": "Rojo", "q1": ["Azul", "Rojo"]})

    def test_texto_libre_en_cada_tipo(self):
        _, ref = opencode.parse_form(form(campo("q0"), campo("q1", "multiselect")))
        self.assertEqual(opencode.form_answer(ref, self.respuesta(una(text="Verde"), una(text="Naranja"))),
                         {"q0": "Verde", "q1": ["Naranja"]})  # en un multiselect el texto va en un array
        self.assertEqual(opencode.form_answer(ref, self.respuesta(una(["Azul"], text="y verde"), una(["Rojo"], text=" y más "))),
                         {"q0": "Azul, y verde", "q1": ["Rojo", "y más"]})

    def test_wait_expired_es_texto_libre_en_cada_campo(self):
        _, ref = opencode.parse_form(form(campo("q0"), campo("q1", "multiselect")))
        esperado = {"q0": DECIDE, "q1": [DECIDE]}
        self.assertEqual(opencode.form_answer(ref, {"answered_by": "wait_expired", "answers": []}), esperado)
        self.assertEqual(opencode.form_decide_answer(ref), esperado)

    def test_preguntas_de_la_herramienta_question(self):
        self.assertEqual(opencode.tool_questions(HERRAMIENTA), [
            {"question": P1, "header": "BD", "multiSelect": False,
             "options": [{"label": "H2", "description": "En memoria."}, {"label": "PostgreSQL", "description": "En un contenedor."}]}])
        multiple = {"questions": [{"question": "¿Cuáles?", "multiple": True, "options": [{"label": "a"}]}]}
        self.assertTrue(opencode.tool_questions(multiple)[0]["multiSelect"])
        for malo in (None, {}, {"questions": "x"}, {"questions": [{"header": "sin texto"}]}):
            self.assertEqual(opencode.tool_questions(malo), [])


# --- contestar --------------------------------------------------------------------------------------


CONTESTA_PG = test_asking.CONTESTA_PG
CONTESTA_DOS = """
q = json.loads(sys.stdin.read())
print(json.dumps({"answers": [
    {"question": q["questions"][0]["question"], "selected": ["H2"]},
    {"question": q["questions"][1]["question"], "selected": ["Docs", "Lint"]}]}))
"""


class ContestarTest(Base):
    def test_seleccion_unica_por_el_answerer(self):
        ctx = self.ctx(agent="opencode", model=MODELO, answerer=self.script(CONTESTA_PG))
        o = self.go([{"ask": PREGUNTA}, {"say": "Uso PostgreSQL."}], ctx=ctx)
        self.assertEqual((o.stop, o.opencode["outcome"]), (runner.FINISHED, "succeeded"))
        pregunta = output.read_json(os.path.join(self.qdir, "001.question.json"))
        self.assertEqual((pregunta["id"], pregunta["source"], pregunta["schema_version"]), ("001", "main", 1))
        self.assertEqual(pregunta["questions"], [{
            "question": P1, "header": "BD", "multiSelect": False,
            "options": [{"label": "H2", "description": "En memoria."}, {"label": "PostgreSQL", "description": "En un contenedor."}]}])
        resp = self.respuesta_json()
        self.assertEqual((resp["answered_by"], resp["answers"]), ("answerer", [una(["PostgreSQL"])]))
        # OpenCode recibió una sola respuesta, con la etiqueta, para el campo q0 del form.
        self.assertEqual(self.respuestas(), [{"answer": {"q0": "PostgreSQL"}}])
        self.assertIn(self.r.session_id, self.fake.opencode_requests("POST", "/reply")[0]["path"])
        self.assertEqual(self.estados, [("running", None), ("waiting_answer", "001"), ("running", None)])
        lineas = self.progreso()
        self.assertTrue(any(re.search(r"\[main\] \? Pregunta 001: %s$" % re.escape(P1), l) for l in lineas), lineas)
        self.assertTrue(any(re.search(r"\[main\] ✓ Respuesta 001 \(answerer\): PostgreSQL$", l) for l in lineas), lineas)
        self.assertEqual(self.eventos_asker(), [("question", "main"), ("answer", "main")])
        self.assertEqual(self.r.asker.events[1]["content"], {"id": "001", "answered_by": "answerer", "answers": [una(["PostgreSQL"])]})
        self.assertEqual((self.r.asker.count, self.r.asker.questions_supported), (1, True))
        self.assertGreater(self.r.asker.waiting_ms, 0)
        self.assertEqual(test_asking.datos_status(self.out)["pending_question"], None)
        self.assertEqual(self.fake.opencode_requests("DELETE", "/form"), [])  # contestar no cancela nada
        self.sin_hilos()

    def test_multiselect_va_como_array(self):
        ctx = self.ctx(agent="opencode", model=MODELO, answerer=self.script(CONTESTA_DOS))
        o = self.go([{"ask": DOS}, {"say": "Hecho."}], ctx=ctx)
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertEqual(self.respuestas(), [{"answer": {"q0": "H2", "q1": ["Docs", "Lint"]}}])
        self.assertEqual(self.respuesta_json()["answers"], [una(["H2"]), una(["Docs", "Lint"], question=P2)])
        # Las dos preguntas del form, en una sola pregunta del contrato.
        pregunta = questions.read_question(self.qdir, "001")
        self.assertEqual([q["multiSelect"] for q in pregunta["questions"]], [False, True])
        self.sin_hilos()

    def test_texto_libre_por_un_fichero(self):
        self.escribir_fichero("001", [una(text="Mejor SQLite"), una(text="Solo CI", question=P2)])
        o = self.go([{"ask": DOS}, {"say": "Hecho."}])
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertEqual(self.respuesta_json()["answered_by"], "file")
        self.assertEqual(self.respuestas(), [{"answer": {"q0": "Mejor SQLite", "q1": ["Solo CI"]}}])
        self.sin_hilos()

    def test_etiqueta_y_texto_a_la_vez(self):
        self.escribir_fichero("001", [una(["H2"], text="pero rápido"), una(["CI"], text="y más", question=P2)])
        self.go([{"ask": DOS}])
        self.assertEqual(self.respuestas(), [{"answer": {"q0": "H2, pero rápido", "q1": ["CI", "y más"]}}])

    def test_contesta_la_persona_en_la_terminal(self):
        o = self.go([{"ask": PREGUNTA}, {"say": "Uso PostgreSQL."}], terminal_input=FalsaTerminal("2"))
        self.assertEqual(o.opencode["outcome"], "succeeded")
        texto = self.terminal.getvalue()
        self.assertIn("Pregunta 001 (main) del agente:", texto)
        self.assertIn("  2) PostgreSQL - En un contenedor.", texto)
        self.assertEqual(self.respuesta_json()["answered_by"], "human")
        self.assertEqual(self.respuestas(), [{"answer": {"q0": "PostgreSQL"}}])
        self.assertTrue(any("✓ Respuesta 001 (human): PostgreSQL" in l for l in self.progreso()))
        self.sin_hilos()

    def test_el_agente_sigue_en_la_misma_sesion_tras_la_respuesta(self):
        self.escribir_fichero("001", [una(["H2"])])
        o = self.go([{"say": "Antes."}, {"ask": PREGUNTA}, {"say": "Después."}])
        self.assertEqual(o.opencode["outcome"], "succeeded")
        lineas = self.progreso()
        orden = [i for i, l in enumerate(lineas) if any(t in l for t in ("Antes.", "? Pregunta 001", "✓ Respuesta 001", "Después."))]
        self.assertEqual(len(orden), 4)
        self.assertEqual(orden, sorted(orden))
        self.assertEqual([p["path"] for p in self.fake.opencode_requests("POST", "/api/session") if p["path"] == "/api/session"], ["/api/session"])

    def test_un_form_que_no_es_de_pregunta_no_se_atiende(self):
        r = self.runner(question_poll_s=0.05)
        r._on_form({"form": {"id": "frm_x", "sessionID": "ses_x", "metadata": {"kind": "permission"}, "fields": [campo("q0")]}})
        r._on_form({"form": {"metadata": {"kind": "question"}}})  # sin id ni sesión
        self.assertEqual((r.asker.count, os.path.exists(self.qdir)), (0, False))

    def test_dos_forms_seguidos_cada_uno_con_su_numero(self):
        ctx = self.ctx(agent="opencode", model=MODELO, answerer=self.script(CONTESTA_PG))
        self.go([{"ask": PREGUNTA}, {"ask": PREGUNTA}, {"say": "Listo."}], ctx=ctx)
        self.assertEqual(questions.list_ids(self.qdir), ["001", "002"])
        self.assertEqual(self.respuestas(), [{"answer": {"q0": "PostgreSQL"}}] * 2)
        self.sin_hilos()


# --- detección: evento y sondeo ----------------------------------------------------------------------------


class DeteccionTest(Base):
    def test_el_sondeo_encuentra_un_form_cuyo_evento_se_perdio(self):
        self.escribir_fichero("001", [una(["H2"])])
        o = self.go([{"ask": PREGUNTA}, {"say": "Hecho."}], opciones={"lose_form_events": True}, form_poll_s=0.1)
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertNotIn("form.created", [e["type"] for e in self.eventos()])
        self.assertEqual(questions.list_ids(self.qdir), ["001"])
        self.assertEqual(self.respuestas(), [{"answer": {"q0": "H2"}}])
        self.assertTrue(self.fake.opencode_requests("GET", "/api/form"))
        self.sin_hilos()

    def test_el_evento_y_el_sondeo_no_duplican_la_pregunta(self):
        # El answerer tarda: el form sigue pendiente varios sondeos mientras el evento ya lo había traído.
        ctx = self.ctx(agent="opencode", model=MODELO, answerer=self.script("time.sleep(1)\n" + CONTESTA_PG))
        o = self.go([{"ask": PREGUNTA}, {"say": "Hecho."}], ctx=ctx, form_poll_s=0.1)
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertEqual(questions.list_ids(self.qdir), ["001"])
        self.assertEqual((self.r.asker.count, len(self.respuestas())), (1, 1))
        self.assertGreater(len(self.fake.opencode_requests("GET", "/api/form")), 3)  # sí que se sondeó

    def test_una_pregunta_de_un_subagente_es_de_su_sesion(self):
        # El form es de una sesión hija: `source` es `subagent:<sessionID>` y el progreso lleva su origen.
        self.escribir_fichero("001", [una(["H2"])])
        o = self.go([{"child_ask": PREGUNTA, "agent": "explore"}, {"say": "Sigo."}])
        self.assertEqual(o.opencode["outcome"], "succeeded")
        pregunta = questions.read_question(self.qdir, "001")
        self.assertRegex(pregunta["source"], r"^subagent:ses_")
        hija = pregunta["source"].split(":", 1)[1]
        self.assertNotEqual(hija, self.r.session_id)
        self.assertEqual(self.eventos_asker(), [("question", pregunta["source"]), ("answer", pregunta["source"])])
        lineas = self.progreso()
        self.assertTrue(any(re.search(r"\[explore %s\] \? Pregunta 001: " % hija[-4:], l) for l in lineas), lineas)
        self.assertTrue(any(re.search(r"\[explore %s\] ✓ Respuesta 001 \(file\): H2" % hija[-4:], l) for l in lineas), lineas)
        self.assertIn(hija, self.fake.opencode_requests("POST", "/reply")[0]["path"])  # se contesta en la sesión hija

    def test_la_pregunta_del_agente_principal_es_main(self):
        self.escribir_fichero("001", [una(["H2"])])
        self.go([{"ask": PREGUNTA}])
        self.assertEqual(questions.read_question(self.qdir, "001")["source"], "main")


# --- wait, 409, fallos ------------------------------------------------------------------------------------


class WaitTest(Base):
    def test_wait_expired_responde_texto_libre_en_cada_campo_sin_cancelar(self):
        ctx = self.ctx(agent="opencode", model=MODELO, wait_s=1)
        t = time.monotonic()
        o = self.go([{"ask": DOS}, {"say": "Decido yo."}], ctx=ctx)
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertGreaterEqual(time.monotonic() - t, 1)
        resp = self.respuesta_json()
        self.assertEqual((resp["answered_by"], resp["answers"]), ("wait_expired", []))
        self.assertEqual(self.respuestas(), [{"answer": {"q0": DECIDE, "q1": [DECIDE]}}])
        self.assertEqual(self.fake.opencode_requests("DELETE", "/form"), [])  # cancelar acabaría con el turno entero
        self.assertEqual(self.fake.opencode_requests("POST", "/interrupt"), [])
        self.assertTrue(any("(wait_expired): nadie ha contestado a tiempo" in l for l in self.progreso()))
        self.assertGreaterEqual(self.r.asker.waiting_ms, 900)
        self.assertTrue(self.r.asker.questions_supported)
        self.assertEqual(self.eventos_asker(), [("question", "main"), ("answer", "main")])
        self.sin_hilos()

    def test_ctrl_c_esperando_la_respuesta(self):
        self.fake.opencode(steps=[{"ask": PREGUNTA}, {"say": "nunca"}])
        r = self.runner(question_poll_s=0.05, form_poll_s=0.3)
        hilo = threading.Thread(target=lambda: setattr(self, "outcome", r.run()))
        hilo.start()
        self.assertTrue(self.esperar(lambda: "? Pregunta 001" in self.terminal.getvalue()))
        self.assertTrue(self.esperar(lambda: test_asking.datos_status(self.out)["state"] == "waiting_answer"))
        r.request_stop("SIGINT")
        hilo.join(30)
        self.assertFalse(hilo.is_alive())
        o = self.outcome
        self.assertEqual((o.stop, o.stop_detail), (runner.STOPPED, "SIGINT"))
        self.assertEqual(len(self.fake.opencode_requests("POST", "/interrupt")), 1)
        self.assertEqual(o.opencode["outcome"], "interrupted")
        self.assertEqual(self.respuestas(), [])  # no se contestó nada
        self.assertFalse(os.path.exists(os.path.join(self.qdir, "001.answer.json")))
        self.assertNotIn("nunca", self.terminal.getvalue())
        self.sin_hilos()

    def test_ctrl_c_con_la_persona_leyendo(self):
        terminal = FalsaTerminal()
        self.fake.opencode(steps=[{"ask": PREGUNTA}])
        r = self.runner(question_poll_s=0.05, terminal_input=terminal)
        hilo = threading.Thread(target=lambda: setattr(self, "outcome", r.run()))
        hilo.start()
        self.assertTrue(self.esperar(lambda: terminal.reads > 0))
        r.request_stop("SIGTERM")
        hilo.join(30)
        self.assertEqual(self.outcome.stop, runner.STOPPED)
        self.assertTrue(terminal.cancelled.is_set())
        self.sin_hilos()

    def test_el_limite_del_host_esperando(self):
        t0 = time.monotonic()
        o = self.go([{"ask": PREGUNTA}], host_limit_s=1.5, started_monotonic=t0)
        self.assertEqual(o.stop, runner.HOST_TIMEOUT)
        self.assertLess(time.monotonic() - t0, 20)
        self.assertEqual(len(self.fake.opencode_requests("POST", "/interrupt")), 1)
        self.sin_hilos()


class Respuesta409Test(Base):
    def test_un_409_es_un_exito_silencioso(self):
        # La primera respuesta (la nuestra) se encuentra con que otra vía ya había contestado: 409. No se reintenta ni
        # es un fallo; solo una nota en el progreso. Luego «la otra vía» (el test) contesta de verdad y sigue la sesión.
        ya = [409, {"_tag": "FormAlreadySettledError", "message": "Form already settled: frm_1"}]
        self.escribir_fichero("001", [una(["H2"])])

        def la_otra_via():
            self.assertTrue(self.esperar(self.progreso_con("ya tenía contestada")))
            f = self.api().pending_forms()[0]
            resp = self.api().reply_form(f["sessionID"], f["id"], {"q0": "H2"})
            self.assertEqual(resp.status, 204)

        self.en_hilo(la_otra_via)
        o = self.go([{"ask": PREGUNTA}, {"say": "Hecho."}], opciones={"reject_reply": ya, "reject_reply_times": 1})
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertEqual(len(self.respuestas()), 2)  # la nuestra (409) y la de la otra vía; sin reintentos
        self.assertTrue(self.r.asker.questions_supported)
        self.assertEqual(self.fake.opencode_requests("DELETE", "/form"), [])
        self.assertFalse(any("no se pudo" in l.lower() or "! " in l for l in self.progreso()), self.progreso())
        self.assertEqual(self.eventos_asker(), [("question", "main"), ("answer", "main")])  # ni un question_not_supported
        self.sin_hilos()


class FalloAlContestarTest(Base):
    MAL = [400, {"_tag": "FormInvalidAnswerError", "message": "Expected string array for form field: q1"}]

    def kw(self):
        return dict(reply_attempts=2, reply_retry_s=0.02)

    def test_un_fallo_suelto_se_reintenta(self):
        self.escribir_fichero("001", [una(["H2"])])
        o = self.go([{"ask": PREGUNTA}, {"say": "Hecho."}], opciones={"reject_reply": [500, {"_tag": "Boom"}], "reject_reply_times": 1}, **self.kw())
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertEqual(len(self.respuestas()), 2)  # el fallo y el reintento, con el mismo cuerpo
        self.assertEqual(self.respuestas()[0], self.respuestas()[1])
        self.assertTrue(self.r.asker.questions_supported)
        self.assertEqual(self.fake.opencode_requests("DELETE", "/form"), [])

    def test_si_solo_vale_el_decide_tu_no_se_admiten_preguntas(self):
        # La respuesta falla las dos veces, pero el texto de «decide tú» sí entra: el agente decide.
        self.escribir_fichero("001", [una(["H2"])])
        o = self.go([{"ask": PREGUNTA}, {"say": "Elijo H2 por mi cuenta."}],
                    opciones={"reject_reply": self.MAL, "reject_reply_times": 2}, **self.kw())
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertEqual(self.respuestas()[-1], {"answer": {"q0": DECIDE}})
        self.assertFalse(self.r.asker.questions_supported)
        self.assertEqual(self.fake.opencode_requests("DELETE", "/form"), [])  # no se cancela: el turno sigue
        self.assertEqual(self.eventos_asker(), [("question", "main"), ("answer", "main"), ("question_not_supported", "main")])
        nota = self.r.asker.events[-1]["content"]
        self.assertEqual(nota["questions"], questions.read_question(self.qdir, "001")["questions"])
        self.assertEqual(nota["decision"], "Elijo H2 por mi cuenta.")
        self.assertTrue(any("El agente no admite preguntas" in l for l in self.progreso()))

    def test_si_nada_funciona_se_cancela_el_form_como_ultimo_recurso(self):
        self.escribir_fichero("001", [una(["H2"])])
        o = self.go([{"ask": PREGUNTA}, {"say": "nunca"}], opciones={"reject_reply": self.MAL}, **self.kw())
        self.assertEqual(len(self.respuestas()), 3)  # dos intentos con la respuesta y uno con «decide tú»
        self.assertEqual(len(self.fake.opencode_requests("DELETE", "/form")), 1)
        self.assertEqual(o.opencode["outcome"], "interrupted")  # cancelar el form termina el turno entero
        self.assertFalse(self.r.asker.questions_supported)
        self.assertEqual([t for t, _ in self.eventos_asker()], ["question", "answer", "question_not_supported"])
        self.assertIsNone(self.r.asker.events[-1]["content"]["decision"])
        self.assertTrue(any("Se cancela el form de OpenCode" in l for l in self.progreso()))
        self.sin_hilos()

    def test_un_form_nuevo_tras_declarar_que_no_se_admiten_preguntas_solo_pide_que_decida(self):
        self.escribir_fichero("001", [una(["H2"])])
        o = self.go([{"ask": PREGUNTA}, {"ask": PREGUNTA}, {"say": "Decido yo."}],
                    opciones={"reject_reply": self.MAL, "reject_reply_times": 2}, **self.kw())
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertEqual(questions.list_ids(self.qdir), ["001"])  # la segunda no se pregunta a nadie
        self.assertEqual(self.respuestas()[-1], {"answer": {"q0": DECIDE}})
        self.assertEqual([t for t, _ in self.eventos_asker()].count("question_not_supported"), 2)


# --- --no-ask ------------------------------------------------------------------------------------------


class NoAskTest(Base):
    def test_cada_form_recibe_decide_tu_y_no_se_apunta_como_pregunta(self):
        ctx = self.ctx(agent="opencode", model=MODELO, no_ask=True)
        o = self.go([{"ask": PREGUNTA}, {"say": "Elijo H2."}, {"ask": PREGUNTA}, {"say": "Otra vez H2."}], ctx=ctx)
        self.assertEqual((o.stop, o.opencode["outcome"]), (runner.FINISHED, "succeeded"))
        self.assertEqual(self.respuestas(), [{"answer": {"q0": DECIDE}}] * 2)
        self.assertEqual(self.fake.opencode_requests("DELETE", "/form"), [])
        self.assertFalse(os.path.exists(self.qdir))
        self.assertEqual((self.r.asker.count, self.r.asker.waiting_ms), (0, 0))
        self.assertEqual(self.estados, [("running", None)])
        self.assertFalse(self.r.asker.questions_supported)
        self.assertEqual(self.eventos_asker(), [("question_not_supported", "main")] * 2)
        self.assertEqual([e["content"]["decision"] for e in self.r.asker.events], ["Elijo H2.", "Otra vez H2."])
        self.sin_hilos()


# --- la API de forms no existe -------------------------------------------------------------------------


class SinApiDeFormsTest(Base):
    def lanzar_sin_api(self, steps, **kw):
        return self.go(steps, opciones={"forms_api": False}, **kw)

    def test_el_agente_decide_y_se_anota_lo_que_habria_preguntado(self):
        o = self.lanzar_sin_api([
            {"tool": "question", "input": HERRAMIENTA, "output": "no se puede preguntar", "is_error": True},
            {"say": "Uso H2, que es lo más simple."},
        ])
        self.assertEqual((o.stop, o.opencode["outcome"]), (runner.FINISHED, "succeeded"))  # no se queda esperando
        self.assertFalse(self.r.asker.questions_supported)
        self.assertEqual(self.r.asker.count, 0)
        self.assertFalse(os.path.exists(self.qdir))
        self.assertEqual(len(self.r.asker.events), 1)
        evento = self.r.asker.events[0]
        self.assertEqual((evento["type"], evento["source"]), ("question_not_supported", "main"))
        self.assertEqual(evento["content"], {
            "questions": [{"question": P1, "header": "BD", "multiSelect": False, "options": [
                {"label": "H2", "description": "En memoria."}, {"label": "PostgreSQL", "description": "En un contenedor."}]}],
            "decision": "Uso H2, que es lo más simple.",
        })
        self.assertRegex(evento["ts"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z$")
        lineas = self.progreso()
        self.assertTrue(any("! El agente no admite preguntas" in l for l in lineas), lineas)
        self.assertTrue(any("Pregunta que OpenCode no puede hacer: %s" % P1 in l for l in lineas), lineas)
        self.assertEqual(self.respuestas(), [])
        self.assertEqual(self.fake.opencode_requests("DELETE", "/form"), [])
        self.assertEqual(test_asking.datos_status(self.out)["state"], "running")
        self.sin_hilos()

    def test_sin_decision_visible_queda_en_null(self):
        self.lanzar_sin_api([{"tool": "question", "input": HERRAMIENTA, "output": ""}])
        self.assertIsNone(self.r.asker.events[0]["content"]["decision"])

    def test_varias_preguntas_cada_una_con_lo_que_dijo_despues(self):
        self.lanzar_sin_api([
            {"tool": "question", "input": HERRAMIENTA, "output": ""}, {"say": "Primero H2."},
            {"tool": "question", "input": HERRAMIENTA, "output": ""}, {"say": "Luego H2 otra vez."},
        ])
        self.assertEqual([e["content"]["decision"] for e in self.r.asker.events], ["Primero H2.", "Luego H2 otra vez."])

    def test_otras_herramientas_no_cuentan(self):
        self.lanzar_sin_api([{"tool": "shell", "input": {"command": "ls"}, "output": "a"}, {"say": "Hecho."}])
        self.assertEqual(self.r.asker.events, [])
        self.assertFalse(self.r.asker.questions_supported)  # lo es por la API, no por haber preguntado

    def test_sin_forms_el_final_de_la_sesion_no_se_atasca(self):
        t = time.monotonic()
        o = self.lanzar_sin_api([{"say": "Nada que preguntar."}])
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertLess(time.monotonic() - t, 15)

    def test_solo_un_404_405_o_501_dice_que_no_hay_api(self):
        r = self.runner()
        for estado in (500, 401, None):
            self.assertFalse(r._forms_api_error(opencode.OpenCodeError("x", status=estado)), estado)
        self.assertTrue(r.asker.questions_supported)  # un fallo puntual no quita las preguntas
        for estado in (404, 405, 501):
            r2 = self.runner()
            self.assertTrue(r2._forms_api_error(opencode.OpenCodeError("x", status=estado)), estado)
            self.assertFalse(r2.asker.questions_supported)


# --- Execution de punta a punta ----------------------------------------------------------------------------------


class EjecucionTest(test_result.RunBase):
    def setUp(self):
        super().setUp()
        self.fake.set_version("sbx version v0.55.0 abc (build 1)")

    def ejecucion(self, **ctx):
        ctx.setdefault("model", MODELO)
        kw = dict(poll_s=0.02, api_poll_s=0.05, confirm_s=0.2, settle_s=1.5, question_poll_s=0.05, form_poll_s=0.3)
        return execution.Execution(self.ctx(agent="opencode", **ctx), terminal=io.StringIO(), runner_kwargs=kw)

    def setUp_human(self):
        import unittest.mock
        patch = unittest.mock.patch.object(human, "default_reader", return_value=None)
        patch.start()
        self.addCleanup(patch.stop)

    def test_una_pregunta_contestada_queda_en_result_json(self):
        self.fake.opencode(steps=[{"ask": DOS}, {"say": "Hecho."}])
        ex = self.ejecucion(answerer=Base.script(self, CONTESTA_DOS))
        self.assertEqual(self.correr(ex), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["questions"], r["questions_supported"]), ("completed", 1, True))
        self.assertGreater(r["waiting_ms"], 0)
        self.assertEqual([e["type"] for e in ex.asker.events], ["question", "answer"])  # la tarea 4 los mezcla en el transcript
        self.assertEqual(output.read_json(self.res("questions", "001.answer.json"))["answered_by"], "answerer")
        self.assertEqual(self.respuesta_final(), {"answer": {"q0": "H2", "q1": ["Docs", "Lint"]}})
        self.sin_vm()
        self.assertEqual(test_opencode.hijos_del_falso(), [])

    def respuesta_final(self):
        return self.fake.opencode_requests("POST", "/reply")[0]["body"]

    def test_wait_vence_y_el_agente_decide(self):
        self.setUp_human()
        self.fake.opencode(steps=[{"ask": PREGUNTA}, {"say": "Uso H2."}])
        self.assertEqual(self.correr(self.ejecucion(wait_s=1)), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["questions"], r["questions_supported"]), (1, True))
        self.assertTrue(1000 <= r["waiting_ms"] < 10000, r["waiting_ms"])
        self.assertEqual(self.respuesta_final(), {"answer": {"q0": DECIDE}})
        with open(self.res("progress.log"), encoding="utf-8") as f:
            self.assertIn("✓ Respuesta 001 (wait_expired)", f.read())

    def test_sin_api_de_forms_el_result_dice_que_no_se_admiten_preguntas(self):
        self.fake.opencode(steps=[{"tool": "question", "input": HERRAMIENTA, "output": ""}, {"say": "Uso H2."}], forms_api=False)
        ex = self.ejecucion()
        self.assertEqual(self.correr(ex), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["questions"], r["questions_supported"]), ("completed", 0, False))
        self.assertEqual(r["waiting_ms"], 0)
        self.assertEqual([e["type"] for e in ex.asker.events], ["question_not_supported"])
        self.assertEqual(ex.asker.events[0]["content"]["decision"], "Uso H2.")

    def test_con_claude_el_campo_sigue_siendo_true(self):
        # Sin preguntas ni fallos, `questions_supported` es `true` también con OpenCode.
        self.fake.opencode(steps=[{"say": "Hecho."}])
        self.assertEqual(self.correr(self.ejecucion()), 0, self.stderr)
        self.assertTrue(self.resultado()["questions_supported"])


if __name__ == "__main__":
    unittest.main()
