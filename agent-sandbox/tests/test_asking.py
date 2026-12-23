"""Las preguntas del agente mientras el vigilante espera (asking.py, human.py y su uso desde runner.py/execution.py),
con el claude falso del sbx falso. Las respuestas salen del `--answerer`, de una «terminal» falsa o de ficheros."""

import json
import os
import queue
import re
import shlex
import signal
import sys
import threading
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import test_artifacts
import test_runner
import test_signals

from agent_sandbox import claude, execution, human, output, questions, result as result_mod, runner

CLAUDE = test_runner.CLAUDE
P1 = "¿Qué base de datos uso?"
P2 = "¿Qué extras?"
PREGUNTA = [{
    "question": P1, "header": "BD", "multiSelect": False,
    "options": [{"label": "H2", "description": "En memoria."}, {"label": "PostgreSQL", "description": "En un contenedor."}],
}]
DOS = PREGUNTA + [{
    "question": P2, "header": "Extras", "multiSelect": True,
    "options": [{"label": "Docs", "description": ""}, {"label": "CI", "description": ""}, {"label": "Lint", "description": ""}],
}]
EOF = object()


def una(selected=None, text=None, question=P1):
    return {"question": question, "selected": selected or [], "text": text}


class FalsaTerminal:
    """Una terminal de mentira: `read_line(cancel)` saca lo que el test `escribe` y se despierta si se cancela."""

    def __init__(self, *lineas):
        self.lines = queue.Queue()
        for linea in lineas:
            self.lines.put(linea)
        self.reads = 0
        self.cancelled = threading.Event()

    def type(self, texto):
        self.lines.put(texto)

    def close(self):
        self.lines.put(EOF)

    def read_line(self, cancel=None):
        self.reads += 1
        while True:
            try:
                item = self.lines.get(timeout=0.02)
            except queue.Empty:
                if cancel is not None and cancel.is_set():
                    self.cancelled.set()
                    return None
                continue
            if item is EOF:
                raise EOFError
            return item


class HumanTest(unittest.TestCase):
    """human.py: cómo se enseña una pregunta y cómo se entiende lo que escribe la persona."""

    def entrada(self, multi=False, opciones=("H2", "PostgreSQL", "Oracle")):
        return {"question": P1, "header": "BD", "multiSelect": multi, "options": [{"label": o, "description": ""} for o in opciones]}

    def test_una_opcion(self):
        r, motivo = human.parse_reply("2", self.entrada())
        self.assertEqual((r, motivo), ({"question": P1, "selected": ["PostgreSQL"], "text": None}, None))

    def test_varias_en_las_de_seleccion_multiple(self):
        for texto in ("1 3", "1,3", " 3 ; 1 ", "1  3 3"):
            with self.subTest(texto=texto):
                r, _ = human.parse_reply(texto, self.entrada(multi=True))
                self.assertEqual(sorted(r["selected"]), ["H2", "Oracle"])

    def test_varias_donde_solo_cabe_una_se_pregunta_otra_vez(self):
        r, motivo = human.parse_reply("1 2", self.entrada())
        self.assertIsNone(r)
        self.assertIn("solo admite una", motivo)

    def test_numero_que_no_existe_se_pregunta_otra_vez(self):
        r, motivo = human.parse_reply("4", self.entrada())
        self.assertIsNone(r)
        self.assertIn("No existe la opción 4", motivo)
        self.assertIsNone(human.parse_reply("0", self.entrada())[0])

    def test_vacio_se_pregunta_otra_vez(self):
        self.assertIsNone(human.parse_reply("   ", self.entrada())[0])

    def test_texto_libre_y_etiqueta_escrita(self):
        r, _ = human.parse_reply("Con SQLite, mejor", self.entrada())
        self.assertEqual(r, {"question": P1, "selected": [], "text": "Con SQLite, mejor"})
        r, _ = human.parse_reply("postgresql", self.entrada())
        self.assertEqual(r["selected"], ["PostgreSQL"])
        self.assertIsNone(r["text"])

    def test_sin_opciones_un_numero_es_texto(self):
        r, _ = human.parse_reply("42", {"question": "¿Cuántos?", "options": []})
        self.assertEqual((r["selected"], r["text"]), ([], "42"))

    def test_se_enseña_numerada(self):
        lineas = human.render_question(self.entrada(opciones=("H2", "PG")) | {"options": [
            {"label": "H2", "description": "En memoria."}, {"label": "PG", "description": ""}]})
        self.assertEqual(lineas, ["[BD] ¿Qué base de datos uso?", "  1) H2 - En memoria.", "  2) PG"])
        self.assertIn("(2 de 3)", human.render_question(self.entrada(), 2, 3)[0])

    def test_ask_pregunta_cada_una_y_repite_si_no_vale(self):
        entradas = iter(["9", "", "2", "1, 3"])
        salida = []
        pregunta = {"id": "001", "source": "main", "questions": [
            self.entrada(), self.entrada(multi=True) | {"question": P2}]}
        resp = human.ask(pregunta, lambda cancel: next(entradas), salida.append)
        self.assertEqual([r["selected"] for r in resp], [["PostgreSQL"], ["H2", "Oracle"]])
        texto = "".join(salida)
        self.assertIn("Pregunta 001 (main)", texto)
        self.assertIn("No existe la opción 9", texto)
        self.assertIn("Escribe un número", texto)
        self.assertIn("(1 de 2)", texto)
        self.assertIn("varios números", texto)

    def test_ask_cancelada_devuelve_none(self):
        pregunta = {"id": "001", "source": "main", "questions": [self.entrada()]}
        self.assertIsNone(human.ask(pregunta, lambda cancel: None, lambda t: None))

    def test_lector_de_la_terminal_con_un_tubo(self):
        r, w = os.pipe()
        self.addCleanup(os.close, r)

        class Flujo:
            def fileno(self):
                return r

        lector = human.StdinReader(Flujo())
        cancel = threading.Event()
        os.write(w, "hola ñ\r\nsegunda".encode("utf-8"))
        self.assertEqual(lector.read_line(cancel), "hola ñ")  # el \r de Windows no cuenta
        threading.Timer(0.3, cancel.set).start()
        t = time.monotonic()
        self.assertIsNone(lector.read_line(cancel))  # la segunda no tiene salto: espera, y se cancela
        self.assertLess(time.monotonic() - t, 3)
        cancel.clear()
        os.write(w, b" parte\n")
        self.assertEqual(lector.read_line(cancel), "segunda parte")
        os.close(w)
        with self.assertRaises(EOFError):
            lector.read_line(cancel)

    def test_sin_terminal_no_hay_lector(self):
        class Flujo:
            def isatty(self):
                return False

        self.assertIsNone(human.default_reader(Flujo()))
        with open(os.devnull) as f:
            self.assertIsNone(human.default_reader(f))


class Base(test_runner.Base):
    def setUp(self):
        super().setUp()
        self.qdir = os.path.join(self.out, "questions")
        self.hilos = []
        self.addCleanup(self._esperar_hilos)

    def _esperar_hilos(self):
        for h in self.hilos:
            h.join(timeout=10)

    def go(self, steps, *, ctx=None, claude_opts=None, antes=None, **kw):
        """Lanza el runner (con el claude falso) y devuelve el `RunOutcome`. Apunta en `self.estados` los cambios
        de `status.json`. `antes(runner)`: se llama antes de `run()`."""
        self.fake.claude(steps=steps, match=CLAUDE, **(claude_opts or {}))
        kw.setdefault("question_poll_s", 0.05)
        r = self.runner(ctx, **kw)
        self.r = r
        self.estados = []
        original = r.status.update

        def update(state, **k):
            self.estados.append((state, k.get("pending_question")))
            return original(state, **k)

        r.status.update = update
        if antes:
            antes(r)
        t = time.monotonic()
        try:
            return r.run()
        finally:
            self.duracion = time.monotonic() - t

    def respuestas(self):
        return [m for m in self.exec_call().stdin_messages() if m.get("type") == "control_response"]

    def sin_hilos(self):
        vivos = [t.name for t in threading.enumerate() if t.name.startswith("agent-sandbox-")]
        self.assertEqual(vivos, [])

    def respuesta_json(self, n="001"):
        return output.read_json(os.path.join(self.qdir, "%s.answer.json" % n))

    def esperar(self, condicion, limite=20):
        fin = time.monotonic() + limite
        while time.monotonic() < fin:
            if condicion():
                return True
            time.sleep(0.02)
        return False

    def en_hilo(self, funcion, *args):
        """Lanza `funcion` en un hilo (que el test espera al acabar); si falla, el test falla."""
        errores = []

        def correr():
            try:
                funcion(*args)
            except BaseException as e:  # noqa: BLE001
                errores.append(e)

        hilo = threading.Thread(target=correr, daemon=True)
        hilo.start()
        self.hilos.append(hilo)
        self.addCleanup(lambda: self.assertEqual(errores, []))
        return hilo

    def escribir_fichero(self, n, respuestas, by=None, esperar_a=None, retraso=0.0):
        """Como un programa externo: espera a que exista la pregunta `n` (y a `esperar_a()`) y publica la respuesta
        sin pisar. Sin `by`, el JSON no lleva `answered_by` (cuenta como `file`)."""
        def escribir():
            self.assertTrue(self.esperar(lambda: os.path.isfile(questions.question_path(self.qdir, n))))
            if esperar_a:
                self.assertTrue(self.esperar(esperar_a))
            time.sleep(retraso)
            pregunta = questions.read_question(self.qdir, n)
            datos = {"schema_version": 1, "id": n, "answers": respuestas}
            if by:
                datos["answered_by"] = by
            questions.publish_answer(self.qdir, n, datos, pregunta)

        return self.en_hilo(escribir)

    def progreso_con(self, texto):
        def hay():
            try:
                return texto in self.leer("progress.log")
            except OSError:
                return False
        return hay

    def script(self, cuerpo):
        """Un script de python para `--answerer` (en la carpeta temporal del test); devuelve la orden de shell."""
        ruta = os.path.join(self.root, "answerer-%d.py" % len(os.listdir(self.root)))
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("import json, os, sys, time\nR = %r\n%s\n" % (self.root, cuerpo))
        return "%s %s" % (shlex.quote(sys.executable), shlex.quote(ruta))

    def pid_muerto(self, ruta):
        with open(ruta) as f:
            pid = int(f.read())

        def muerto():
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                return True
            return False

        return self.esperar(muerto, 5)


CONTESTA_PG = """
data = sys.stdin.read()
open(os.path.join(R, "entrada.json"), "w").write(data)
open(os.path.join(R, "cwd.txt"), "w").write(os.getcwd())
q = json.loads(data)
print(json.dumps({"answers": [{"question": e["question"], "selected": [e["options"][1]["label"]]} for e in q["questions"][:1]]}))
"""


class AnswererTest(Base):
    def test_contesta_el_answerer(self):
        ctx = self.ctx(answerer=self.script(CONTESTA_PG))
        out = self.go([{"ask": PREGUNTA}, {"say": "Uso PostgreSQL."}], ctx=ctx)
        self.assertEqual(out.stop, runner.FINISHED)
        self.assertTrue(claude.result_ok(out.result))
        # La pregunta y la respuesta son ficheros.
        pregunta = output.read_json(os.path.join(self.qdir, "001.question.json"))
        self.assertEqual((pregunta["id"], pregunta["source"], pregunta["questions"][0]["question"]), ("001", "main", P1))
        resp = self.respuesta_json()
        self.assertEqual((resp["answered_by"], resp["answers"]), ("answerer", [una(["PostgreSQL"])]))
        # La orden recibió el fichero tal cual, en la carpeta del proyecto.
        with open(os.path.join(self.root, "entrada.json"), encoding="utf-8") as f, \
                open(os.path.join(self.qdir, "001.question.json"), encoding="utf-8") as g:
            self.assertEqual(f.read(), g.read())
        with open(os.path.join(self.root, "cwd.txt")) as f:
            self.assertEqual(f.read(), self.proyecto)
        # Claude recibió el allow con las respuestas y siguió en la misma sesión.
        enviadas = self.respuestas()
        self.assertEqual(len(enviadas), 1)
        interior = enviadas[0]["response"]["response"]
        self.assertEqual(interior["behavior"], "allow")
        self.assertEqual(interior["updatedInput"]["answers"], {P1: "PostgreSQL"})
        self.assertEqual(interior["updatedInput"]["questions"], PREGUNTA)
        self.assertIn("PostgreSQL", self.leer("native", "claude-stream.jsonl").split("have been answered")[1])
        # Estados, progreso, eventos y cuentas.
        self.assertEqual(self.estados, [("running", None), ("waiting_answer", "001"), ("running", None)])
        lineas = self.progreso()
        self.assertTrue(any(re.search(r"\[main\] \? Pregunta 001: %s$" % re.escape(P1), l) for l in lineas), lineas)
        self.assertTrue(any(re.search(r"\[main\] ✓ Respuesta 001 \(answerer\): PostgreSQL$", l) for l in lineas), lineas)
        tipos = [(e["type"], e["source"], e["content"]["id"]) for e in self.r.asker.events]
        self.assertEqual(tipos, [("question", "main", "001"), ("answer", "main", "001")])
        self.assertEqual(self.r.asker.events[1]["content"]["answered_by"], "answerer")
        self.assertEqual(self.r.asker.count, 1)
        self.assertGreater(self.r.asker.waiting_ms, 0)
        self.assertEqual(datos_status(self.out)["pending_question"], None)
        self.sin_hilos()

    def fallo_y_fichero(self, cuerpo, esperado, limite=None):
        """El answerer falla (el motivo sale en el progreso) y contesta un fichero."""
        ctx = self.ctx(answerer=self.script(cuerpo))
        self.escribir_fichero("001", [una(["H2"])], esperar_a=self.progreso_con("El answerer no ha contestado"), retraso=0.1)
        kw = {} if limite is None else {"answerer_timeout_s": limite}
        out = self.go([{"ask": PREGUNTA}, {"say": "Uso H2."}], ctx=ctx, **kw)
        self.assertTrue(claude.result_ok(out.result))
        resp = self.respuesta_json()
        self.assertEqual((resp["answered_by"], resp["answers"]), ("file", [una(["H2"])]))
        self.assertTrue(any(re.search(r"\[main\] ! El answerer no ha contestado la pregunta 001 \(%s" % esperado, l)
                            for l in self.progreso()), self.progreso())
        self.assertTrue(any("✓ Respuesta 001 (file): H2" in l for l in self.progreso()))
        self.assertEqual(self.respuestas()[0]["response"]["response"]["updatedInput"]["answers"], {P1: "H2"})
        self.sin_hilos()

    def test_el_answerer_falla_y_contesta_un_fichero(self):
        self.fallo_y_fichero("sys.stdin.read(); sys.stderr.write('boom\\nsegunda\\n'); sys.exit(3)", r"salió con código 3; stderr: boom")
        with open(os.path.join(self.out, "native", "answerer-001.stderr.log"), encoding="utf-8") as f:
            self.assertEqual(f.read(), "boom\nsegunda\n")

    def test_el_answerer_escribe_json_roto(self):
        self.fallo_y_fichero("sys.stdin.read(); print('no es json')", r"el answerer no escribió un JSON válido")

    def test_el_answerer_contesta_algo_que_no_casa(self):
        self.fallo_y_fichero(
            "sys.stdin.read(); print(json.dumps({'answers': [{'question': 'otra', 'selected': ['H2']}]}))",
            r"respuesta 1: «question»")
        self.assertFalse(os.path.exists(os.path.join(self.out, "native", "answerer-001.stderr.log")))

    def test_el_answerer_que_no_existe(self):
        ctx = self.ctx(answerer="/no/existe/nada-de-nada")
        self.escribir_fichero("001", [una(["H2"])], esperar_a=self.progreso_con("El answerer no ha contestado"))
        self.go([{"ask": PREGUNTA}], ctx=ctx)
        self.assertIn("código 127", self.leer("progress.log"))  # `sh -c` no la encuentra

    def test_el_answerer_se_pasa_del_limite_y_se_mata_su_grupo(self):
        pidfile = os.path.join(self.root, "pid")
        cuerpo = "open(%r, 'w').write(str(os.getpid())); sys.stdin.read(); time.sleep(60)" % pidfile
        self.fallo_y_fichero(cuerpo, r"pasó del límite de 0.5 s", limite=0.5)
        self.assertTrue(self.pid_muerto(pidfile))

    def test_el_grupo_de_procesos_entero_muere(self):
        pidfile = os.path.join(self.root, "pid-sleep")
        ctx = self.ctx(answerer="echo $$ > %s; sleep 60 & wait" % shlex.quote(pidfile), wait_s=0.8)
        out = self.go([{"ask": PREGUNTA}, {"say": "x"}], ctx=ctx)
        self.assertTrue(claude.result_ok(out.result))
        self.assertTrue(self.pid_muerto(pidfile))  # el `sh`; el `sleep` es de su mismo grupo
        self.sin_hilos()

    def test_si_contesta_el_answerer_no_se_pregunta_a_la_persona(self):
        terminal = FalsaTerminal()
        self.go([{"ask": PREGUNTA}], ctx=self.ctx(answerer=self.script(CONTESTA_PG)), terminal_input=terminal)
        self.assertEqual(terminal.reads, 0)
        self.assertNotIn("Elige un número", self.terminal.getvalue())

    def test_la_persona_no_ve_la_pregunta_hasta_que_el_answerer_falla(self):
        terminal = FalsaTerminal("2")
        out = self.go([{"ask": PREGUNTA}, {"say": "x"}], terminal_input=terminal,
                      ctx=self.ctx(answerer=self.script("sys.stdin.read(); time.sleep(0.8); sys.exit(1)")))
        self.assertTrue(claude.result_ok(out.result))
        lineas = self.progreso()
        indice = lambda texto: next(i for i, l in enumerate(lineas) if texto in l)  # noqa: E731
        self.assertLess(indice("El answerer no ha contestado"), indice("✓ Respuesta 001 (human): PostgreSQL"))
        self.assertGreaterEqual(self.duracion, 0.8)
        self.assertEqual(self.respuesta_json()["answered_by"], "human")


def datos_status(out):
    return output.read_json(os.path.join(out, "status.json"))


class TerminalTest(Base):
    def test_contesta_la_persona(self):
        terminal = FalsaTerminal("2")
        out = self.go([{"ask": PREGUNTA}, {"say": "Uso PostgreSQL."}], terminal_input=terminal)
        self.assertTrue(claude.result_ok(out.result))
        texto = self.terminal.getvalue()
        self.assertIn("Pregunta 001 (main) del agente:", texto)
        self.assertIn("[BD] %s" % P1, texto)
        self.assertIn("  1) H2 - En memoria.", texto)
        self.assertIn("  2) PostgreSQL - En un contenedor.", texto)
        self.assertIn("Elige un número", texto)
        resp = self.respuesta_json()
        self.assertEqual((resp["answered_by"], resp["answers"]), ("human", [una(["PostgreSQL"])]))
        self.assertTrue(any("✓ Respuesta 001 (human): PostgreSQL" in l for l in self.progreso()))
        self.assertNotIn("ya está contestada", texto)  # la suya no es «otra»
        self.sin_hilos()

    def test_varias_preguntas_y_texto_libre(self):
        terminal = FalsaTerminal("7", "H2", "1 3")
        self.go([{"ask": DOS}, {"say": "x"}], terminal_input=terminal)
        resp = self.respuesta_json()
        self.assertEqual(resp["answers"], [una(["H2"]), una(["Docs", "Lint"], question=P2)])
        self.assertIn("No existe la opción 7", self.terminal.getvalue())
        enviado = self.respuestas()[0]["response"]["response"]["updatedInput"]["answers"]
        self.assertEqual(enviado, {P1: "H2", P2: "Docs, Lint"})

    def test_texto_libre(self):
        terminal = FalsaTerminal("Mejor SQLite")
        self.go([{"ask": PREGUNTA}], terminal_input=terminal)
        resp = self.respuesta_json()
        self.assertEqual(resp["answers"], [una(text="Mejor SQLite")])
        self.assertEqual(self.respuestas()[0]["response"]["response"]["updatedInput"]["answers"], {P1: "Mejor SQLite"})

    def test_un_fichero_contesta_mientras_la_terminal_espera(self):
        terminal = FalsaTerminal()
        self.escribir_fichero("001", [una(["H2"])], esperar_a=lambda: terminal.reads > 0, retraso=0.2)
        out = self.go([{"ask": PREGUNTA}, {"say": "Uso H2."}], terminal_input=terminal)
        self.assertTrue(claude.result_ok(out.result))
        resp = self.respuesta_json()
        self.assertEqual((resp["answered_by"], resp["answers"]), ("file", [una(["H2"])]))
        self.assertTrue(terminal.cancelled.is_set())  # la lectura de la terminal se canceló
        self.assertIn("La pregunta 001 ya está contestada (file): no se escribe tu respuesta.", self.terminal.getvalue())
        self.assertEqual(self.estados[-1], ("running", None))
        self.assertEqual(os.listdir(self.qdir).count("001.answer.json"), 1)
        self.sin_hilos()

    def test_la_persona_llega_tarde_y_no_pisa_la_respuesta(self):
        """La persona contesta justo después que un fichero: pierde, se le dice y no se escribe nada."""
        terminal = FalsaTerminal()

        def tarde(runner_):
            ganadora = {"schema_version": 1, "id": "001", "answers": [una(["H2"])], "answered_by": "file"}
            real = questions.publish_answer
            primera = threading.Event()

            def publicar(qdir, n, answer, question=None):
                if answer["answered_by"] == "human" and not primera.is_set():
                    primera.set()
                    real(qdir, n, ganadora, question)  # gana otro justo antes de publicar la persona
                return real(qdir, n, answer, question)

            patch = unittest.mock.patch.object(questions, "publish_answer", publicar)
            patch.start()
            self.addCleanup(patch.stop)
            threading.Timer(0.3, terminal.type, args=("2",)).start()

        self.go([{"ask": PREGUNTA}, {"say": "x"}], terminal_input=terminal, antes=tarde)
        self.assertEqual(self.respuesta_json()["answers"], [una(["H2"])])
        self.assertEqual(self.respuesta_json()["answered_by"], "file")
        self.assertEqual(self.terminal.getvalue().count("ya está contestada (file)"), 1)

    def test_la_terminal_cerrada_deja_los_ficheros(self):
        terminal = FalsaTerminal()
        terminal.close()
        self.escribir_fichero("001", [una(["H2"])], esperar_a=lambda: terminal.reads > 0)
        out = self.go([{"ask": PREGUNTA}, {"say": "x"}], terminal_input=terminal)
        self.assertTrue(claude.result_ok(out.result))
        self.assertIn("Se cerró la entrada de la terminal", self.terminal.getvalue())
        self.assertEqual(self.respuesta_json()["answered_by"], "file")

    def test_sin_terminal_ni_answerer_se_espera_un_fichero(self):
        self.escribir_fichero("001", [una(["H2"])], by="human", retraso=0.3)
        out = self.go([{"ask": PREGUNTA}, {"say": "x"}])
        self.assertTrue(claude.result_ok(out.result))
        self.assertGreaterEqual(self.duracion, 0.3)
        self.assertEqual(self.estados, [("running", None), ("waiting_answer", "001"), ("running", None)])
        self.assertEqual(self.terminal.getvalue().count("Elige"), 0)

    def test_una_respuesta_no_valida_se_apunta_una_vez_y_se_sigue_esperando(self):
        ruta = os.path.join(self.qdir, "001.answer.json")

        def mala_y_buena():
            self.assertTrue(self.esperar(lambda: os.path.isfile(questions.question_path(self.qdir, "001"))))
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("{esto no es json")
            self.assertTrue(self.esperar(self.progreso_con("no vale")))
            time.sleep(0.4)  # varios sondeos más con el mismo fichero
            os.unlink(ruta)
            pregunta = questions.read_question(self.qdir, "001")
            questions.publish_answer(self.qdir, "001", {"id": "001", "answers": [una(["H2"])]}, pregunta)

        self.en_hilo(mala_y_buena)
        out = self.go([{"ask": PREGUNTA}, {"say": "x"}])
        self.assertTrue(claude.result_ok(out.result))
        self.assertEqual(self.leer("progress.log").count("no vale"), 1)
        self.assertEqual(self.respuesta_json()["answered_by"], "file")


class WaitTest(Base):
    def test_vence_wait_sin_nadie(self):
        out = self.go([{"ask": PREGUNTA}, {"say": "Decido yo."}], ctx=self.ctx(wait_s=0.5))
        self.assertTrue(claude.result_ok(out.result))
        self.assertGreaterEqual(self.duracion, 0.5)
        resp = self.respuesta_json()
        self.assertEqual((resp["answered_by"], resp["answers"]), ("wait_expired", []))
        self.assertEqual(self.respuestas()[0]["response"]["response"], {"behavior": "deny", "message": claude.WAIT_EXPIRED_MESSAGE})
        self.assertIn("Nadie ha contestado a tiempo", self.leer("native", "claude-stream.jsonl"))
        self.assertTrue(any(re.search(r"\[main\] ✓ Respuesta 001 \(wait_expired\)", l) for l in self.progreso()))
        self.assertEqual(self.r.asker.events[1]["content"], {"id": "001", "answered_by": "wait_expired", "answers": []})
        self.assertEqual(self.estados[-1], ("running", None))
        self.assertTrue(500 <= self.r.asker.waiting_ms < 5000, self.r.asker.waiting_ms)
        self.sin_hilos()

    def test_wait_cuenta_el_answerer_dentro_y_lo_mata(self):
        pidfile = os.path.join(self.root, "pid")
        cuerpo = "open(%r, 'w').write(str(os.getpid())); sys.stdin.read(); time.sleep(60)" % pidfile
        out = self.go([{"ask": PREGUNTA}, {"say": "x"}], ctx=self.ctx(answerer=self.script(cuerpo), wait_s=0.8))
        self.assertTrue(claude.result_ok(out.result))
        self.assertEqual(self.respuesta_json()["answered_by"], "wait_expired")
        self.assertLess(self.duracion, 8)  # no se esperó a los 5 minutos del answerer
        self.assertNotIn("El answerer no ha contestado", self.leer("progress.log"))  # no es un fallo suyo
        self.assertTrue(self.pid_muerto(pidfile))
        self.sin_hilos()

    def test_wait_espera_al_hilo_del_answerer_que_tarda_en_morir(self):
        # La pregunta ya está contestada (`--wait`) cuando el runner cierra: `close()` tiene que esperar igualmente al
        # hilo del answerer, que ignora SIGTERM y tarda 2 s en morir.
        pidfile = os.path.join(self.root, "pid")
        cuerpo = ("import signal; signal.signal(signal.SIGTERM, signal.SIG_IGN); "
                  "open(%r, 'w').write(str(os.getpid())); sys.stdin.read(); time.sleep(60)" % pidfile)
        self.go([{"ask": PREGUNTA}, {"say": "x"}], ctx=self.ctx(answerer=self.script(cuerpo), wait_s=0.5))
        self.assertEqual(self.respuesta_json()["answered_by"], "wait_expired")
        self.sin_hilos()

    def test_wait_con_la_terminal_esperando(self):
        terminal = FalsaTerminal()
        self.go([{"ask": PREGUNTA}, {"say": "x"}], ctx=self.ctx(wait_s=0.5), terminal_input=terminal)
        self.assertTrue(terminal.cancelled.is_set())
        self.assertIn("Se acabó el tiempo de espera (--wait 0.5 s): la pregunta 001 la decide el agente.", self.terminal.getvalue())
        self.assertEqual(self.respuesta_json()["answered_by"], "wait_expired")

    def test_una_respuesta_anterior_gana_a_wait(self):
        self.escribir_fichero("001", [una(["H2"])], retraso=0.2)
        self.go([{"ask": PREGUNTA}, {"say": "x"}], ctx=self.ctx(wait_s=5))
        self.assertEqual(self.respuesta_json()["answered_by"], "file")
        self.assertLess(self.duracion, 4)

    def test_wait_no_pisa_una_respuesta_que_llega_a_la_vez(self):
        """Si al vencer ya había una respuesta publicada, vale esa (y no se escribe `wait_expired`)."""

        def sordo(qdir, number, question=None):  # el sondeo no ve el fichero: solo lo encuentra `publish_answer`
            from agent_sandbox.questions import AnswerRead, MISSING
            return AnswerRead(MISSING)

        def antes(r):
            patch = unittest.mock.patch.object(questions, "read_answer", sordo)
            patch.start()
            self.addCleanup(patch.stop)

        self.escribir_fichero("001", [una(["H2"])])
        self.go([{"ask": PREGUNTA}, {"say": "x"}], ctx=self.ctx(wait_s=0.4), antes=antes)
        resp = self.respuesta_json()
        self.assertEqual((resp["answered_by"], resp["answers"]), ("file", [una(["H2"])]))
        self.assertEqual(self.respuestas()[0]["response"]["response"]["behavior"], "allow")


class ParadaTest(Base):
    def test_vence_el_limite_del_host_esperando(self):
        pidfile = os.path.join(self.root, "pid")
        cuerpo = "open(%r, 'w').write(str(os.getpid())); sys.stdin.read(); time.sleep(60)" % pidfile
        terminal = FalsaTerminal()
        out = self.go([{"ask": PREGUNTA}, {"say": "no llega"}], ctx=self.ctx(answerer=self.script(cuerpo)),
                      host_limit_s=1.0, terminal_input=terminal)
        self.assertEqual((out.stop, out.killed), (runner.HOST_TIMEOUT, True))
        self.assertEqual(result_mod.classify(out)[0], "timeout")
        self.assertLess(self.duracion, 15)
        self.assertGreaterEqual(self.r.asker.waiting_ms, 900)
        self.assertEqual(self.r.asker.count, 1)
        self.assertFalse(os.path.exists(os.path.join(self.qdir, "001.answer.json")))  # sin respuesta
        self.assertEqual(datos_status(self.out)["state"], "waiting_answer")  # el estado final lo escribe Execution
        self.assertTrue(self.pid_muerto(pidfile))
        self.sin_hilos()

    def test_ctrl_c_esperando_la_terminal_y_el_answerer(self):
        pidfile = os.path.join(self.root, "pid")
        cuerpo = "open(%r, 'w').write(str(os.getpid())); sys.stdin.read(); time.sleep(60)" % pidfile
        self.fake.claude(steps=[{"ask": PREGUNTA}], match=CLAUDE)
        r = self.runner(self.ctx(answerer=self.script(cuerpo)), terminal_input=FalsaTerminal(), question_poll_s=0.05)
        threading.Timer(1.0, r.request_stop, args=("SIGINT",)).start()
        t = time.monotonic()
        out = r.run()
        self.assertLess(time.monotonic() - t, 15)
        self.assertEqual((out.stop, out.stop_detail, out.killed), (runner.STOPPED, "SIGINT", True))
        self.assertEqual(result_mod.classify(out)[0], "stopped")
        self.assertTrue(self.pid_muerto(pidfile))
        self.assertGreaterEqual(r.asker.waiting_ms, 500)
        self.sin_hilos()

    def test_ctrl_c_con_la_persona_leyendo(self):
        terminal = FalsaTerminal()
        self.fake.claude(steps=[{"ask": PREGUNTA}], match=CLAUDE)
        r = self.runner(terminal_input=terminal, question_poll_s=0.05)
        threading.Timer(0.6, r.request_stop, args=("SIGINT",)).start()
        out = r.run()
        self.assertEqual(out.stop, runner.STOPPED)
        self.assertGreater(terminal.reads, 0)
        self.assertTrue(terminal.cancelled.is_set())
        self.sin_hilos()


class VariasTest(Base):
    SUB = {"parent_tool_use_id": "toolu_01ArNG", "agent_id": "a8d7c3a382cd1588b", "subagent_type": "Explore"}

    def pasos(self):
        def pedido(tool_use, request, preguntas, extra=None):
            return [
                {"emit": dict({"type": "assistant", "message": {"content": [
                    {"type": "tool_use", "id": tool_use, "name": "AskUserQuestion", "input": {"questions": preguntas}}]}}, **(extra or {}))},
                {"emit": {"type": "control_request", "request_id": request, "request": {
                    "subtype": "can_use_tool", "tool_name": "AskUserQuestion", "tool_use_id": tool_use,
                    "input": {"questions": preguntas}}}},
            ]
        otra = [{"question": "¿Sí?", "options": [{"label": "Sí"}, {"label": "No"}]}]
        return pedido("toolu_a", "rq1", PREGUNTA) + pedido("toolu_b", "rq2", otra, self.SUB) + [
            {"wait_stdin": True}, {"wait_stdin": True}, {"say": "Sigo."}]

    def test_dos_preguntas_a_la_vez_cada_una_con_su_numero(self):
        # La 002 (de un subagente) se contesta antes que la 001.
        self.escribir_fichero("002", [una(["No"], question="¿Sí?")], by="human", esperar_a=lambda: os.path.isfile(
            questions.question_path(self.qdir, "001")))
        self.escribir_fichero("001", [una(["H2"])], by="human", esperar_a=lambda: os.path.isfile(
            os.path.join(self.qdir, "002.answer.json")), retraso=0.3)
        out = self.go(self.pasos())
        self.assertTrue(claude.result_ok(out.result))
        self.assertEqual(self.estados, [
            ("running", None), ("waiting_answer", "001"), ("waiting_answer", "001"),  # llegan la 001 y la 002
            ("waiting_answer", "001"),  # se contesta la 002: sigue la 001
            ("running", None),
        ])
        q1 = output.read_json(os.path.join(self.qdir, "001.question.json"))
        q2 = output.read_json(os.path.join(self.qdir, "002.question.json"))
        self.assertEqual((q1["source"], q2["source"]), ("main", "subagent:a8d7c3a382cd1588b"))
        enviadas = {m["response"]["request_id"]: m["response"]["response"] for m in self.respuestas()}
        self.assertEqual(enviadas["rq1"]["updatedInput"]["answers"], {P1: "H2"})
        self.assertEqual(enviadas["rq2"]["updatedInput"]["answers"], {"¿Sí?": "No"})
        # Se contestaron en el orden en que llegaron las respuestas: primero la 002.
        orden = [(e["type"], e["content"]["id"], e["source"]) for e in self.r.asker.events]
        self.assertEqual(orden, [
            ("question", "001", "main"), ("question", "002", "subagent:a8d7c3a382cd1588b"),
            ("answer", "002", "subagent:a8d7c3a382cd1588b"), ("answer", "001", "main"),
        ])
        lineas = self.progreso()
        self.assertTrue(any(re.search(r"\[Explore a8d7\] \? Pregunta 002: ¿Sí\?", l) for l in lineas), lineas)
        self.assertEqual(self.r.asker.count, 2)
        # El tiempo con alguna pregunta pendiente no se cuenta dos veces.
        self.assertLess(self.r.asker.waiting_ms, self.duracion * 1000 + 50)
        self.sin_hilos()

    def test_la_persona_las_contesta_una_a_una(self):
        terminal = FalsaTerminal("2", "1")
        out = self.go(self.pasos(), terminal_input=terminal)
        self.assertTrue(claude.result_ok(out.result))
        self.assertEqual(self.respuesta_json("001")["answers"], [una(["PostgreSQL"])])
        self.assertEqual(self.respuesta_json("002")["answers"], [una(["Sí"], question="¿Sí?")])
        texto = self.terminal.getvalue()
        self.assertLess(texto.index("Pregunta 001 (main)"), texto.index("Pregunta 002 (subagent:a8d7c3a382cd1588b)"))

    def test_una_pregunta_sin_texto_no_se_atiende(self):
        out = self.go([
            {"emit": {"type": "control_request", "request_id": "rq", "request": {
                "subtype": "can_use_tool", "tool_name": "AskUserQuestion", "tool_use_id": "toolu_x", "input": {"questions": []}}}},
            {"wait_stdin": True}, {"say": "Decido."},
        ])
        self.assertTrue(claude.result_ok(out.result))
        self.assertEqual(self.respuestas()[0]["response"]["response"]["behavior"], "deny")
        self.assertIn("No se puede atender la pregunta", self.leer("progress.log"))
        self.assertFalse(os.path.exists(self.qdir))
        self.assertEqual(self.r.asker.count, 0)


class NoAskTest(Base):
    def test_se_rechaza_al_momento_y_no_se_apunta(self):
        terminal = FalsaTerminal("2")
        out = self.go([{"ask": PREGUNTA}, {"say": "Decido yo."}], ctx=self.ctx(no_ask=True), terminal_input=terminal)
        self.assertTrue(claude.result_ok(out.result))
        self.assertEqual([m["response"]["response"] for m in self.respuestas()],
                         [{"behavior": "deny", "message": claude.WAIT_EXPIRED_MESSAGE}])
        self.assertFalse(os.path.exists(self.qdir))
        self.assertEqual((self.r.asker.count, self.r.asker.waiting_ms, self.r.asker.events), (0, 0, []))
        self.assertTrue(self.r.asker.questions_supported)
        self.assertEqual(self.estados, [("running", None)])
        self.assertNotIn("Pregunta 001", self.terminal.getvalue())
        self.assertTrue(any(re.search(r"\[main\] ! Pregunta rechazada \(--no-ask\)", l) for l in self.progreso()))
        self.sin_hilos()

    def test_la_de_un_subagente_tambien_y_las_demas_herramientas_se_permiten(self):
        def pedido(request, tool, entrada):
            return {"emit": {"type": "control_request", "request_id": request, "request": {
                "subtype": "can_use_tool", "tool_name": tool, "tool_use_id": "toolu_" + request, "input": entrada}}}

        out = self.go([
            pedido("rq1", "AskUserQuestion", {"questions": PREGUNTA}), {"wait_stdin": True},
            pedido("rq2", "AskUserQuestion", {"questions": []}), {"wait_stdin": True},
            pedido("rq3", "Bash", {"command": "ls"}), {"wait_stdin": True},
            {"say": "Sigo."},
        ], ctx=self.ctx(no_ask=True))
        self.assertTrue(claude.result_ok(out.result))
        enviadas = {m["response"]["request_id"]: m["response"]["response"] for m in self.respuestas()}
        self.assertEqual({k: v["behavior"] for k, v in enviadas.items()}, {"rq1": "deny", "rq2": "deny", "rq3": "allow"})
        self.assertFalse(os.path.exists(self.qdir))


class EjecucionTest(test_artifacts.Base):
    """`run` de punta a punta: `questions`, `waiting_ms`, el transcript y el estado final."""

    def setUp(self):
        super().setUp()
        patch = unittest.mock.patch.object(human, "default_reader", return_value=None)
        patch.start()
        self.addCleanup(patch.stop)
        self.fake.set_version("sbx version v0.55.0 abc (build 1)")

    def tipos(self):
        with open(self.res("transcript.jsonl"), encoding="utf-8") as f:
            return [json.loads(l) for l in f.read().splitlines()]

    def test_wait_vence_y_queda_en_result_y_transcript(self):
        self.fake.claude(match=CLAUDE, steps=[{"ask": PREGUNTA}, {"say": "Uso H2."}], session_id=test_artifacts.SID)
        codigo = self.lanzar("--wait", "1")
        self.assertEqual(codigo, 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["questions"], r["questions_supported"]), ("completed", 1, True))
        self.assertTrue(1000 <= r["waiting_ms"] < 10000, r["waiting_ms"])
        self.assertEqual(datos_status(self.out), dict(datos_status(self.out), state="completed", pending_question=None))
        self.assertEqual(self.respuesta()["answered_by"], "wait_expired")
        eventos = self.tipos()
        preguntas = [e for e in eventos if e["type"] == "question"]
        respuestas = [e for e in eventos if e["type"] == "answer"]
        self.assertEqual(len(preguntas), 1)
        self.assertEqual(preguntas[0]["content"], {"id": "001", "questions": questions.normalize_questions({"questions": PREGUNTA})})
        self.assertEqual(preguntas[0]["source"], "main")
        self.assertEqual(respuestas[0]["content"], {"id": "001", "answered_by": "wait_expired", "answers": []})
        self.assertLess(preguntas[0]["seq"], respuestas[0]["seq"])
        self.assertEqual([e["seq"] for e in eventos], list(range(1, len(eventos) + 1)))
        self.assertIn("✓ Respuesta 001 (wait_expired)", self.stdout)

    def test_no_ask_no_cuenta_preguntas_ni_espera(self):
        self.fake.claude(match=CLAUDE, steps=[{"ask": PREGUNTA}, {"say": "Uso H2."}], session_id=test_artifacts.SID)
        codigo = self.lanzar("--no-ask")
        self.assertEqual(codigo, 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["questions"], r["waiting_ms"], r["questions_supported"]),
                         ("completed", 0, 0, True))
        self.assertTrue(output.read_json(self.res("request.json"))["no_ask"])
        self.assertFalse(os.path.exists(os.path.join(self.out, "questions", "001.question.json")))
        self.assertEqual([e for e in self.tipos() if e["type"] in ("question", "answer")], [])

    def respuesta(self):
        return output.read_json(self.res("questions", "001.answer.json"))

    def test_answerer_por_la_orden_run(self):
        ruta = os.path.join(self.root, "a.py")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("import json,sys\nq=json.load(sys.stdin)\nprint(json.dumps({'answers':[{'question':q['questions'][0]['question'],'selected':['H2']}]}))\n")
        self.fake.claude(match=CLAUDE, steps=[{"ask": PREGUNTA}, {"say": "Uso H2."}], session_id=test_artifacts.SID)
        codigo = self.lanzar("--answerer", "%s %s" % (shlex.quote(sys.executable), shlex.quote(ruta)))
        self.assertEqual(codigo, 0, self.stderr)
        self.assertEqual(self.respuesta()["answered_by"], "answerer")
        self.assertEqual(self.resultado()["questions"], 1)
        self.assertGreater(self.resultado()["waiting_ms"], 0)
        self.assertEqual([e["type"] for e in self.tipos() if e["type"] in ("question", "answer")], ["question", "answer"])

    def test_vence_timeout_esperando(self):
        self.fake.claude(match=CLAUDE, steps=[{"ask": PREGUNTA}], session_id=test_artifacts.SID)
        with unittest.mock.patch.object(execution, "HOST_MARGIN_S", 0):  # el límite del host, sin margen
            t = time.monotonic()
            codigo = self.lanzar("--timeout", "1")
        self.assertLess(time.monotonic() - t, 30)
        self.assertEqual(codigo, 3, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"], r["questions"]), ("timeout", 3, 1))
        self.assertGreaterEqual(r["waiting_ms"], 500)  # el límite de 1 s cuenta también la creación de la VM
        datos = datos_status(self.out)
        self.assertEqual((datos["state"], datos["pending_question"]), ("timeout", None))
        # La pregunta queda sin respuesta, también en el transcript.
        self.assertFalse(os.path.exists(os.path.join(self.out, "questions", "001.answer.json")))
        self.assertEqual([e["type"] for e in self.tipos() if e["type"] in ("question", "answer")], ["question"])
        self.sin_vm()
        self.assertEqual([t.name for t in threading.enumerate() if t.name.startswith("agent-sandbox-")], [])


class SenalesTest(test_signals.SubprocesoBase):
    """Ctrl+C y SIGTERM de verdad con el agente esperando una respuesta (sin terminal ni answerer)."""

    def setUp(self):
        super().setUp()
        self.fake.projects_tar(test_signals.CONVERSACION)
        self.fake.claude(match=CLAUDE, steps=[{"ask": PREGUNTA}], session_id="1e7d7157")

    def esperando(self):
        try:
            return datos_status(self.out)["state"] == "waiting_answer"
        except (OSError, ValueError):
            return False

    def comprobar(self, senal):
        self.lanzar()
        self.esperar(self.esperando, "estado waiting_answer")
        self.assertEqual(datos_status(self.out)["pending_question"], "001")
        time.sleep(0.5)
        self.proc.send_signal(senal)
        codigo = self.terminar()
        self.assertEqual(codigo, 4, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"], r["questions"]), ("stopped", 4, 1))
        self.assertGreaterEqual(r["waiting_ms"], 400)
        datos = datos_status(self.out)
        self.assertEqual((datos["state"], datos["pending_question"]), ("stopped", None))
        self.assertTrue(os.path.isfile(self.res("questions", "001.question.json")))
        self.assertFalse(os.path.exists(self.res("questions", "001.answer.json")))
        with open(self.res("transcript.jsonl"), encoding="utf-8") as f:
            self.assertIn('"type": "question"', f.read())
        self.sin_vm()

    def test_ctrl_c_esperando_una_respuesta(self):
        self.comprobar(signal.SIGINT)

    def test_sigterm_esperando_una_respuesta(self):
        self.comprobar(signal.SIGTERM)

    def test_un_fichero_contesta_a_un_run_de_verdad(self):
        """Otro proceso escribe la respuesta (con `link`, sin pisar) y el `run` sigue y acaba."""
        self.lanzar()
        self.esperar(self.esperando, "estado waiting_answer")
        qdir = self.res("questions")
        pregunta = questions.read_question(qdir, "001")
        publicado = questions.publish_answer(qdir, "001", {"id": "001", "answers": [una(["H2"])]}, pregunta)
        self.assertTrue(publicado.won)
        codigo = self.terminar()
        self.assertEqual(codigo, 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["questions"]), ("completed", 1))
        self.assertIn("✓ Respuesta 001 (file): H2", self.stdout)
        self.sin_vm()


if __name__ == "__main__":
    unittest.main()
