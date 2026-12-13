"""`answer <dir>` (answering.py): contesta la pregunta pendiente desde otra terminal, sin sandboxes ni VM."""

import contextlib
import io
import json
import os
import queue
import tempfile
import threading
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
from test_asking import DOS, EOF, P1, P2, PREGUNTA, FalsaTerminal

from agent_sandbox import answering, cli, output, questions, status as status_mod

POLL = 0.05


def una(selected):
    return {"question": P1, "selected": selected, "text": None}


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.output = os.path.realpath(self.tmp.name)
        self.qdir = questions.questions_dir(self.output)

    def escribe_status(self, state="waiting_answer", pending="001", **extra):
        data = {"state": state, "updated_at": output.utc_now(), "pending_question": pending, **extra}
        output.write_json_atomic(os.path.join(self.output, output.STATUS), data)

    def pregunta(self, entrada=PREGUNTA):
        return questions.write_question(self.qdir, {"questions": entrada}, "main")

    def contesta(self, pregunta, selected, by=questions.FILE, question=P1):
        resp = questions.build_answer(pregunta, [{"question": question, "selected": selected, "text": None}], by)
        return questions.publish_answer(self.qdir, pregunta["id"], resp, pregunta)

    def lanza(self, *lineas, reader=None, poll_s=POLL):
        out, err = io.StringIO(), io.StringIO()
        reader = reader or FalsaTerminal(*lineas)
        codigo = answering.answer_run(self.output, stdout=out, stderr=err, reader=reader, poll_s=poll_s)
        return codigo, out.getvalue(), err.getvalue()

    def bytes_de(self, number="001"):
        with open(questions.answer_path(self.qdir, number), "rb") as f:
            return f.read()

    def respuesta(self, number="001"):
        return output.read_json(questions.answer_path(self.qdir, number))


class NoEsUnaEjecucion(Base):
    def assertUso(self, ruta):
        with self.assertRaises(cli.UsageError) as cm:
            answering.answer_run(ruta, reader=FalsaTerminal())
        self.assertIn("no es una carpeta de resultados de agent-sandbox", str(cm.exception))

    def test_carpeta_que_no_existe(self):
        self.assertUso(os.path.join(self.output, "nada"))

    def test_un_fichero(self):
        ruta = os.path.join(self.output, "f")
        open(ruta, "w").close()
        self.assertUso(ruta)

    def test_sin_status(self):
        self.assertUso(self.output)

    def test_status_roto_o_sin_campos(self):
        ruta = os.path.join(self.output, output.STATUS)
        for contenido in ("{roto", "[]", '{"state": "running"}', '{"schema_version": 1}', '{"schema_version": 1, "state": 3}'):
            with self.subTest(contenido=contenido):
                with open(ruta, "w", encoding="utf-8") as f:
                    f.write(contenido)
                self.assertUso(self.output)

    def test_por_la_linea_de_ordenes_es_el_codigo_2(self):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.assertEqual(cli.main(["answer", self.output]), 2)
        self.assertIn("no es una carpeta de resultados", err.getvalue())


class SinPregunta(Base):
    def test_en_marcha_sin_preguntas(self):
        self.escribe_status("running", None)
        codigo, out, err = self.lanza()
        self.assertEqual(codigo, 1)
        self.assertIn("No hay ninguna pregunta pendiente", err)
        self.assertEqual(out, "")

    def test_pregunta_ya_contestada(self):
        p = self.pregunta()
        self.contesta(p, ["H2"], by=questions.ANSWERER)
        self.escribe_status("waiting_answer", "001")  # status desfasado
        antes = self.bytes_de()
        codigo, out, err = self.lanza("1")
        self.assertEqual(codigo, 1)
        self.assertIn("No hay ninguna pregunta pendiente", err)
        self.assertEqual(self.bytes_de(), antes)

    def test_ejecucion_acabada(self):
        self.escribe_status("completed", None)
        codigo, _, err = self.lanza()
        self.assertEqual(codigo, 1)
        self.assertIn("ya acabó (completed)", err)

    def test_ejecucion_acabada_con_una_pregunta_sin_respuesta(self):
        self.pregunta()
        self.escribe_status("stopped", None)
        codigo, _, err = self.lanza("1")
        self.assertEqual(codigo, 1)
        self.assertIn("ya acabó (stopped)", err)
        self.assertEqual(questions.list_ids(self.qdir, "answer"), [])


class Contestar(Base):
    def test_contesta_con_un_numero(self):
        self.pregunta()
        self.escribe_status()
        codigo, out, err = self.lanza("2")
        self.assertEqual((codigo, err), (0, ""))
        self.assertIn("Pregunta 001 (main) del agente:", out)  # como la enseña el vigilante
        self.assertIn("  1) H2", out)
        self.assertIn("✓ Respuesta 001 (human): PostgreSQL", out)
        r = self.respuesta()
        self.assertEqual(r["answered_by"], "human")
        self.assertEqual(r["answers"], [{"question": P1, "selected": ["PostgreSQL"], "text": None}])

    def test_texto_libre_y_varias_preguntas(self):
        self.pregunta(DOS)
        self.escribe_status()
        codigo, out, _ = self.lanza("lo que sea", "1 3")
        self.assertEqual(codigo, 0)
        self.assertEqual(self.respuesta()["answers"], [
            {"question": P1, "selected": [], "text": "lo que sea"},
            {"question": P2, "selected": ["Docs", "Lint"], "text": None},
        ])

    def test_una_respuesta_que_no_vale_vuelve_a_preguntar(self):
        self.pregunta()
        self.escribe_status()
        codigo, out, _ = self.lanza("9", "", "1")
        self.assertEqual(codigo, 0)
        self.assertIn("No existe la opción 9", out)
        self.assertEqual(self.respuesta()["answers"][0]["selected"], ["H2"])

    def test_no_deja_temporales(self):
        self.pregunta()
        self.escribe_status()
        self.lanza("1")
        self.assertEqual(sorted(os.listdir(self.qdir)), ["001.answer.json", "001.question.json"])

    def test_con_varias_pendientes_contesta_la_mas_antigua_y_luego_la_siguiente(self):
        self.pregunta()
        self.pregunta()
        self.escribe_status(pending="001")
        self.assertEqual(self.lanza("1")[0], 0)
        self.assertEqual(questions.list_ids(self.qdir, "answer"), ["001"])
        self.escribe_status(pending="002")
        codigo, out, _ = self.lanza("2")
        self.assertEqual(codigo, 0)
        self.assertIn("Pregunta 002", out)
        self.assertEqual(self.respuesta("002")["answers"][0]["selected"], ["PostgreSQL"])
        self.assertEqual(self.lanza("1")[0], 1)  # ya no queda ninguna

    def test_status_desfasado_usa_la_pregunta_pendiente_de_questions(self):
        self.pregunta()
        self.pregunta()
        self.contesta(questions.read_question(self.qdir, "001"), ["H2"])
        self.escribe_status("waiting_answer", "001")  # dice la 001, que ya está contestada
        codigo, out, _ = self.lanza("2")
        self.assertEqual(codigo, 0)
        self.assertIn("Pregunta 002", out)

    def test_status_running_con_pregunta_sin_contestar_tambien_se_contesta(self):
        self.pregunta()
        self.escribe_status("running", None)
        self.assertEqual(self.lanza("1")[0], 0)

    def test_una_respuesta_no_valida_previa_no_cierra_la_pregunta(self):
        self.pregunta()
        self.escribe_status()
        ruta = questions.answer_path(self.qdir, "001")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("{roto")
        os.utime(ruta, (1, 1))  # vieja: se aparta y se publica
        self.assertEqual(self.lanza("1")[0], 0)
        self.assertEqual(self.respuesta()["answered_by"], "human")


class Carreras(Base):
    def test_otra_via_contesta_mientras_se_espera(self):
        p = self.pregunta()
        self.escribe_status()
        term = FalsaTerminal()
        res = {}

        def correr():
            res["r"] = self.lanza(reader=term)

        hilo = threading.Thread(target=correr)
        hilo.start()
        time.sleep(0.3)
        self.contesta(p, ["PostgreSQL"], by=questions.ANSWERER)
        hilo.join(10)
        self.assertFalse(hilo.is_alive(), "answer se quedó esperando la entrada")
        codigo, out, err = res["r"]
        self.assertEqual(codigo, 1)
        self.assertIn("ya está contestada (answerer)", err)
        self.assertTrue(term.cancelled.is_set())
        self.assertEqual(self.respuesta()["answered_by"], "answerer")  # sigue siendo la primera

    def test_otra_via_contesta_a_medias_de_varias_preguntas(self):
        p = self.pregunta(DOS)
        self.escribe_status()
        term = FalsaTerminal("1")  # la primera sí; la segunda se queda esperando
        res = {}
        hilo = threading.Thread(target=lambda: res.setdefault("r", self.lanza(reader=term)))
        hilo.start()
        time.sleep(0.3)
        questions.publish_answer(self.qdir, "001", questions.expired_answer(p), p)
        hilo.join(10)
        self.assertFalse(hilo.is_alive())
        codigo, _, err = res["r"]
        self.assertEqual(codigo, 1)
        self.assertIn("la decide el agente", err)
        self.assertEqual(self.respuesta()["answered_by"], "wait_expired")

    def test_gana_otra_justo_antes_de_publicar(self):
        p = self.pregunta()
        self.escribe_status()
        original = questions.publish_answer

        def con_carrera(qdir, number, answer, question=None):
            ajena = questions.build_answer(p, [una(["H2"])], questions.FILE)
            original(qdir, number, ajena, question)  # otra vía se adelanta
            return original(qdir, number, answer, question)

        with unittest.mock.patch.object(questions, "publish_answer", con_carrera):
            codigo, out, err = self.lanza("2")
        self.assertEqual(codigo, 1)
        self.assertIn("ya está contestada (file)", err)
        self.assertNotIn("✓", out)
        self.assertEqual(self.respuesta()["answered_by"], "file")
        self.assertEqual(sorted(os.listdir(self.qdir)), ["001.answer.json", "001.question.json"])

    def test_la_ejecucion_acaba_mientras_se_espera(self):
        self.pregunta()
        self.escribe_status()
        term = FalsaTerminal()
        res = {}
        hilo = threading.Thread(target=lambda: res.setdefault("r", self.lanza(reader=term)))
        hilo.start()
        time.sleep(0.3)
        self.escribe_status("stopped", None)
        hilo.join(10)
        self.assertFalse(hilo.is_alive())
        codigo, _, err = res["r"]
        self.assertEqual(codigo, 1)
        self.assertIn("La ejecución ha acabado (stopped)", err)
        self.assertEqual(questions.list_ids(self.qdir, "answer"), [])

    def test_un_fichero_no_valido_de_otro_no_cancela(self):
        self.pregunta()
        self.escribe_status()
        with open(questions.answer_path(self.qdir, "001"), "w", encoding="utf-8") as f:
            f.write("{roto")  # reciente: no cuenta como respuesta, pero tampoco se pisa
        term = FalsaTerminal()
        res = {}
        hilo = threading.Thread(target=lambda: res.setdefault("r", self.lanza(reader=term)))
        hilo.start()
        time.sleep(0.3)
        self.assertTrue(hilo.is_alive())  # sigue esperando a la persona
        term.type("1")
        hilo.join(15)
        self.assertFalse(hilo.is_alive())
        self.assertEqual(res["r"][0], 0)  # se aparta (pasada la gracia) y se publica
        self.assertEqual(self.respuesta()["answered_by"], "human")


class Cancelar(Base):
    def test_entrada_cerrada_no_escribe_nada(self):
        self.pregunta()
        self.escribe_status()
        codigo, _, err = self.lanza("", reader=FalsaTerminal(EOF))
        self.assertEqual(codigo, 1)
        self.assertIn("Se cerró la entrada", err)
        self.assertEqual(questions.list_ids(self.qdir, "answer"), [])

    def test_ctrl_c_no_escribe_nada(self):
        self.pregunta()
        self.escribe_status()

        class Interrumpida:
            def read_line(self, cancel=None):
                raise KeyboardInterrupt

        codigo, _, err = self.lanza(reader=Interrumpida())
        self.assertEqual(codigo, 1)
        self.assertIn("Cancelado", err)
        self.assertEqual(os.listdir(self.qdir), ["001.question.json"])

    def test_ctrl_c_por_la_linea_de_ordenes_no_sale_con_4(self):
        self.pregunta()
        self.escribe_status()
        with unittest.mock.patch.object(answering.human, "ask", side_effect=KeyboardInterrupt):
            err = io.StringIO()
            with contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()), \
                    unittest.mock.patch("sys.stdin", io.StringIO()):
                codigo = cli.main(["answer", self.output])
        self.assertEqual(codigo, 1)

    def test_no_deja_hilos_colgados(self):
        self.pregunta()
        self.escribe_status()
        antes = threading.active_count()
        self.lanza("1")
        self.lanza("1", reader=FalsaTerminal(EOF))
        time.sleep(0.1)
        self.assertLessEqual(threading.active_count(), antes)


class EntradaReal(Base):
    """Con una tubería de verdad, como `answer <dir> < respuestas.txt` o desde otro proceso."""

    def correr(self, datos):
        r, w = os.pipe()
        self.addCleanup(lambda: [os.close(fd) for fd in (r, w) if fd >= 0 and not self._cerrado(fd)])
        if datos is not None:
            os.write(w, datos.encode("utf-8"))
        stdin = os.fdopen(r, "r")
        out, err = io.StringIO(), io.StringIO()
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err), \
                    unittest.mock.patch("sys.stdin", stdin):
                return cli.main(["answer", self.output]), out.getvalue(), err.getvalue(), w
        finally:
            stdin.close()

    @staticmethod
    def _cerrado(fd):
        try:
            os.fstat(fd)
            return False
        except OSError:
            return True

    def test_lee_de_una_tuberia_que_no_es_una_terminal(self):
        self.pregunta(DOS)
        self.escribe_status()
        codigo, out, err, w = self.correr("2\nCI, y Docs\n")
        os.close(w)
        self.assertEqual((codigo, err), (0, ""))
        self.assertEqual(self.respuesta()["answers"], [
            {"question": P1, "selected": ["PostgreSQL"], "text": None},
            {"question": P2, "selected": [], "text": "CI, y Docs"},
        ])

    def test_tuberia_cerrada_a_medias(self):
        self.pregunta(DOS)
        self.escribe_status()
        r, w = os.pipe()
        os.write(w, b"1\n")
        os.close(w)
        stdin = os.fdopen(r, "r")
        self.addCleanup(stdin.close)
        err = io.StringIO()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(err), \
                unittest.mock.patch("sys.stdin", stdin):
            codigo = cli.main(["answer", self.output])
        self.assertEqual(codigo, 1)
        self.assertIn("Se cerró la entrada", err.getvalue())
        self.assertEqual(questions.list_ids(self.qdir, "answer"), [])


if __name__ == "__main__":
    unittest.main()
