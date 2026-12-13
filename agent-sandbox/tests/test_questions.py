"""Ficheros de preguntas y respuestas (questions.py): numeración, validación, publicar sin pisar y lo que recibe Claude."""

import json
import os
import tempfile
import threading
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)

from agent_sandbox import claude, questions as q

ENTRADA = {
    "questions": [
        {
            "question": "¿Qué base de datos uso?",
            "header": "BD",
            "multiSelect": False,
            "options": [
                {"label": "H2", "description": "En memoria."},
                {"label": "PostgreSQL", "description": "En un contenedor."},
            ],
        },
        {
            "question": "¿Qué extras?",
            "header": "Extras",
            "multiSelect": True,
            "options": [{"label": "Docs", "description": ""}, {"label": "CI", "description": ""}],
        },
    ],
    "metadata": {"source": "x"},
}
P1 = ENTRADA["questions"][0]["question"]
P2 = ENTRADA["questions"][1]["question"]


def leer(ruta, mode="r"):
    """El contenido de un fichero (texto o bytes con `mode="rb"`), cerrándolo."""
    with open(ruta, mode, **({} if "b" in mode else {"encoding": "utf-8"})) as f:
        return f.read()


def una(selected=None, text=None, question=P1):
    return {"question": question, "selected": selected or [], "text": text}


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.output = os.path.realpath(self.tmp.name)
        self.qdir = q.questions_dir(self.output)

    def ask(self, entrada=ENTRADA, source="main"):
        return q.write_question(self.qdir, entrada, source)

    def valida(self, pregunta, by=q.HUMAN):
        return q.build_answer(pregunta, [una(["H2"]), una(["Docs", "CI"], question=P2)], by)

    def escribe_a_mano(self, number, contenido, antiguo=True):
        """Deja `NNN.answer.json` con ese texto, como un programa externo (con `mv -n`: atómico)."""
        ruta = q.answer_path(self.qdir, number)
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(contenido if isinstance(contenido, str) else json.dumps(contenido))
        if antiguo:
            viejo = time.time() - 60
            os.utime(ruta, (viejo, viejo))
        return ruta


class QuestionFiles(Base):
    def test_numeracion_seguida_desde_001(self):
        self.assertEqual(q.next_number(self.qdir), 1)  # la carpeta ni existe
        ids = [self.ask()["id"] for _ in range(3)]
        self.assertEqual(ids, ["001", "002", "003"])
        self.assertEqual(sorted(os.listdir(self.qdir)), ["001.question.json", "002.question.json", "003.question.json"])
        self.assertEqual(q.list_ids(self.qdir), ["001", "002", "003"])
        self.assertEqual(q.next_number(self.qdir), 4)

    def test_la_numeracion_no_cuenta_temporales_ni_apartados_y_si_las_respuestas(self):
        self.ask()
        for name in (".002.answer.json.tmp-1-ab", "007.answer.json.invalid-ab", "x.question.json", "5.question.json"):
            open(os.path.join(self.qdir, name), "w").close()
        self.assertEqual(q.next_number(self.qdir), 2)
        open(os.path.join(self.qdir, "004.answer.json"), "w").close()
        self.assertEqual(q.next_number(self.qdir), 5)

    def test_contenido_de_la_pregunta(self):
        data = self.ask(source="subagent:a1b2")
        escrito = json.loads(leer(os.path.join(self.qdir, "001.question.json")))
        self.assertEqual(escrito, data)
        self.assertEqual(list(escrito)[:4], ["schema_version", "id", "asked_at", "source"])
        self.assertEqual(escrito["schema_version"], 1)
        self.assertEqual(escrito["source"], "subagent:a1b2")
        self.assertRegex(escrito["asked_at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertEqual(escrito["questions"], ENTRADA["questions"])  # sin el «metadata» que no es del contrato
        self.assertEqual(q.read_question(self.qdir, "001"), data)
        self.assertEqual(q.read_question(self.qdir, 1), data)

    def test_completa_lo_que_falta(self):
        data = self.ask({"questions": [{"question": "¿Sí?", "options": ["Sí", {"label": "No"}]}]})
        self.assertEqual(data["questions"], [{
            "question": "¿Sí?", "header": "", "multiSelect": False,
            "options": [{"label": "Sí", "description": ""}, {"label": "No", "description": ""}],
        }])

    def test_entrada_que_no_vale(self):
        for entrada in ({}, {"questions": []}, {"questions": ["x"]}, {"questions": [{"header": "h"}]},
                        {"questions": [{"question": "a", "options": [{"description": "d"}]}]}, None):
            with self.assertRaises(q.InvalidQuestion):
                q.write_question(self.qdir, entrada)
        self.assertFalse(os.path.exists(self.qdir))

    def test_pregunta_pendiente(self):
        self.assertIsNone(q.pending_question(self.qdir))
        p1 = self.ask()
        self.assertEqual(q.pending_question(self.qdir), p1)
        self.assertEqual(q.publish_answer(self.qdir, "001", self.valida(p1)).state, q.WON)
        self.assertIsNone(q.pending_question(self.qdir))
        p2 = self.ask()
        self.assertEqual(q.pending_question(self.qdir)["id"], "002")
        # una respuesta no válida no cierra la pregunta
        self.escribe_a_mano("002", "{roto")
        self.assertEqual(q.pending_question(self.qdir), p2)


class ValidateAnswers(Base):
    def setUp(self):
        super().setUp()
        self.pregunta = self.ask()

    def lee(self, contenido):
        self.escribe_a_mano("001", contenido)
        return q.read_answer(self.qdir, "001")

    def test_sin_fichero(self):
        r = q.read_answer(self.qdir, "001")
        self.assertEqual(r.state, q.MISSING)
        self.assertIsNone(r.answer)

    def test_respuesta_valida(self):
        r = self.lee({
            "schema_version": 1, "id": "001", "answered_at": "2026-12-12T14:53:02Z", "answered_by": "human",
            "answers": [una(["H2"]), una(["Docs", "CI"], question=P2)],
        })
        self.assertEqual(r.state, q.VALID, r.reason)
        self.assertEqual(r.answered_by, "human")
        self.assertEqual(r.answer["answers"][1]["selected"], ["Docs", "CI"])
        self.assertIsNotNone(r.signature)

    def test_sin_answered_by_cuenta_como_file(self):
        r = self.lee({"answers": [una(text="SQLite"), una(["CI"], question=P2)]})
        self.assertEqual(r.state, q.VALID, r.reason)
        self.assertEqual(r.answered_by, q.FILE)
        self.assertIsNone(r.answer["answered_at"])
        self.assertEqual(r.answer["answers"][0], {"question": P1, "selected": [], "text": "SQLite"})

    def test_text_y_selected_pueden_faltar_si_hay_uno(self):
        r = self.lee({"answers": [{"question": P1, "text": "SQLite"}, {"question": P2, "selected": ["CI"]}]})
        self.assertEqual(r.state, q.VALID, r.reason)

    def test_wait_expired_con_answers_vacio(self):
        r = self.lee({"answered_by": "wait_expired", "answers": []})
        self.assertEqual(r.state, q.VALID, r.reason)
        self.assertEqual(r.answer["answers"], [])

    def test_no_validas(self):
        buenas = [una(["H2"]), una(["Docs"], question=P2)]
        casos = {
            "json roto": "{\"answers\": [",
            "vacío": "",
            "solo blancos": "  \n",
            "no es un objeto": "[1, 2]",
            "no es utf-8": b"\xff\xfe",
            "sin answers": {"answered_by": "human"},
            "answers no es lista": {"answers": "H2"},
            "faltan respuestas": {"answers": buenas[:1]},
            "sobran respuestas": {"answers": buenas + [una(["H2"])]},
            "otra pregunta": {"answers": [una(["H2"], question="otra"), buenas[1]]},
            "orden cambiado": {"answers": [buenas[1], buenas[0]]},
            "opción que no existe": {"answers": [una(["Mongo"]), buenas[1]]},
            "dos opciones sin multiSelect": {"answers": [una(["H2", "PostgreSQL"]), buenas[1]]},
            "vacía": {"answers": [una(), buenas[1]]},
            "texto en blanco": {"answers": [una(text="  "), buenas[1]]},
            "texto que no es texto": {"answers": [una(text=5), buenas[1]]},
            "selected no es lista": {"answers": [{"question": P1, "selected": "H2"}, buenas[1]]},
            "entrada que no es objeto": {"answers": ["H2", buenas[1]]},
            "wait_expired con respuestas": {"answered_by": "wait_expired", "answers": buenas},
            "answered_by raro": {"answered_by": "robot", "answers": buenas},
            "id de otra pregunta": {"id": "002", "answers": buenas},
            "schema_version raro": {"schema_version": 2, "answers": buenas},
        }
        for nombre, contenido in casos.items():
            with self.subTest(nombre):
                ruta = q.answer_path(self.qdir, "001")
                with open(ruta, "wb") as f:
                    f.write(contenido if isinstance(contenido, bytes) else
                            (contenido if isinstance(contenido, str) else json.dumps(contenido)).encode("utf-8"))
                r = q.read_answer(self.qdir, "001")
                self.assertEqual(r.state, q.INVALID)
                self.assertTrue(r.reason)
                self.assertIsNone(r.answer)
                os.unlink(ruta)

    def test_leer_no_toca_el_fichero_no_valido(self):
        ruta = self.escribe_a_mano("001", "{roto")
        self.assertEqual(q.read_answer(self.qdir, "001").state, q.INVALID)
        self.assertEqual(leer(ruta), "{roto")

    def test_temporal_a_medias_no_cuenta(self):
        tmp = os.path.join(self.qdir, ".001.answer.json.tmp-123-ab")
        with open(tmp, "w") as f:
            f.write('{"answers": [')
        self.assertEqual(q.read_answer(self.qdir, "001").state, q.MISSING)
        # ni un temporal completo y válido
        with open(tmp, "w") as f:
            json.dump({"answers": [una(["H2"]), una(["CI"], question=P2)]}, f)
        self.assertEqual(q.read_answer(self.qdir, "001").state, q.MISSING)
        self.assertEqual(q.pending_question(self.qdir)["id"], "001")
        self.assertEqual(q.list_ids(self.qdir, "answer"), [])

    def test_leer_sin_pregunta_falla(self):
        with self.assertRaises(FileNotFoundError):
            q.read_answer(self.qdir, "009")

    def test_build_answer_y_expired(self):
        a = self.valida(self.pregunta, q.ANSWERER)
        self.assertEqual((a["id"], a["answered_by"], a["schema_version"]), ("001", "answerer", 1))
        self.assertRegex(a["answered_at"], r"Z$")
        with self.assertRaises(q.InvalidAnswer):
            q.build_answer(self.pregunta, [una(["Mongo"])], q.HUMAN)
        e = q.expired_answer(self.pregunta)
        self.assertEqual((e["answered_by"], e["answers"]), ("wait_expired", []))

    def test_salida_del_answerer(self):
        texto = json.dumps({"answers": [una(["PostgreSQL"]), una(text="nada", question=P2)]})
        a = q.parse_answerer_output(texto, self.pregunta)
        self.assertEqual(a["answered_by"], "answerer")
        self.assertEqual(a["answers"][0]["selected"], ["PostgreSQL"])
        for malo in ("no es json", "[]", "{}", json.dumps({"answers": [una(["Mongo"])]}), ""):
            with self.assertRaises(q.InvalidAnswer, msg=malo):
                q.parse_answerer_output(malo, self.pregunta)
        # el answerer no puede decir quién es: lo pone agent-sandbox
        a = q.parse_answerer_output(json.dumps({"answered_by": "human", "answers": a["answers"]}), self.pregunta)
        self.assertEqual(a["answered_by"], "answerer")


class Publish(Base):
    def setUp(self):
        super().setUp()
        self.pregunta = self.ask()

    def test_publica_y_no_deja_temporales(self):
        r = q.publish_answer(self.qdir, "001", self.valida(self.pregunta))
        self.assertTrue(r.won)
        self.assertEqual(r.state, q.WON)
        self.assertEqual(sorted(os.listdir(self.qdir)), ["001.answer.json", "001.question.json"])
        lectura = q.read_answer(self.qdir, "001")
        self.assertEqual(lectura.state, q.VALID)
        self.assertEqual(lectura.answer, r.answer)
        escrito = json.loads(leer(q.answer_path(self.qdir, "001")))
        self.assertEqual(list(escrito), ["schema_version", "id", "answered_at", "answered_by", "answers"])

    def test_rellena_la_fecha_si_falta(self):
        r = q.publish_answer(self.qdir, "001", {"answers": [una(["H2"]), una(["CI"], question=P2)]})
        self.assertTrue(r.won)
        self.assertEqual(r.answered_by, q.FILE)
        self.assertRegex(r.answer["answered_at"], r"Z$")

    def test_segunda_respuesta_no_pisa(self):
        primera = self.valida(self.pregunta, q.ANSWERER)
        segunda = q.build_answer(self.pregunta, [una(text="otra"), una(["CI"], question=P2)], q.HUMAN)
        self.assertTrue(q.publish_answer(self.qdir, "001", primera).won)
        antes = leer(q.answer_path(self.qdir, "001"), "rb")
        r = q.publish_answer(self.qdir, "001", segunda)
        self.assertFalse(r.won)
        self.assertEqual(r.state, q.LOST)
        self.assertEqual(r.answered_by, "answerer")
        self.assertEqual(leer(q.answer_path(self.qdir, "001"), "rb"), antes)
        self.assertEqual(sorted(os.listdir(self.qdir)), ["001.answer.json", "001.question.json"])  # sin temporales

    def test_wait_expired_no_pisa_a_una_respuesta(self):
        self.assertTrue(q.publish_answer(self.qdir, "001", self.valida(self.pregunta)).won)
        r = q.publish_answer(self.qdir, "001", q.expired_answer(self.pregunta))
        self.assertEqual((r.state, r.answered_by), (q.LOST, "human"))

    def test_respuesta_propia_no_valida_no_escribe_nada(self):
        with self.assertRaises(q.InvalidAnswer):
            q.publish_answer(self.qdir, "001", {"answers": [una(["Mongo"])]})
        self.assertEqual(os.listdir(self.qdir), ["001.question.json"])

    def test_dos_escritores_a_la_vez_gana_uno(self):
        for ronda in range(15):
            pregunta = self.ask()
            n = pregunta["id"]
            hilos = 8
            barrera = threading.Barrier(hilos)
            resultados = [None] * hilos

            def escribe(i):
                a = q.build_answer(pregunta, [una(text="de %d" % i), una(["CI"], question=P2)], q.HUMAN)
                barrera.wait()
                resultados[i] = q.publish_answer(self.qdir, n, a)

            ts = [threading.Thread(target=escribe, args=(i,)) for i in range(hilos)]
            for t in ts:
                t.start()
            for t in ts:
                t.join()
            ganadores = [i for i, r in enumerate(resultados) if r.won]
            self.assertEqual(len(ganadores), 1, "ronda %d: %s" % (ronda, resultados))
            escrito = q.read_answer(self.qdir, n).answer
            self.assertEqual(escrito["answers"][0]["text"], "de %d" % ganadores[0])
            for r in resultados:  # los demás se enteran, y de quién fue
                if not r.won:
                    self.assertEqual(r.state, q.LOST)
                    self.assertEqual(r.answer, escrito)
            self.assertEqual(
                [n_ for n_ in os.listdir(self.qdir) if n_.startswith(".")], [], "quedó algún temporal")

    def test_mv_n_de_un_programa_externo_y_publish_se_enteran_entre_si(self):
        # el programa externo publica con un temporal + os.link (lo que hace `mv -n`)
        tmp = os.path.join(self.qdir, ".001.answer.json.tmp-9-zz")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"answers": [una(["H2"]), una(["CI"], question=P2)]}, f)
        os.link(tmp, q.answer_path(self.qdir, "001"))
        os.unlink(tmp)
        r = q.publish_answer(self.qdir, "001", self.valida(self.pregunta))
        self.assertEqual((r.state, r.answered_by), (q.LOST, q.FILE))

    def test_fichero_no_valido_y_viejo_se_aparta(self):
        self.escribe_a_mano("001", "{roto", antiguo=True)
        r = q.publish_answer(self.qdir, "001", self.valida(self.pregunta))
        self.assertTrue(r.won)
        nombres = sorted(os.listdir(self.qdir))
        self.assertEqual(nombres[0], "001.answer.json")
        self.assertTrue(nombres[1].startswith("001.answer.json.invalid-"))
        self.assertEqual(q.list_ids(self.qdir, "answer"), ["001"])  # el apartado no cuenta
        self.assertEqual(leer(os.path.join(self.qdir, nombres[1])), "{roto")

    def test_fichero_no_valido_reciente_bloquea_sin_tocarlo(self):
        ruta = self.escribe_a_mano("001", '{"answers": [', antiguo=False)
        r = q.publish_answer(self.qdir, "001", self.valida(self.pregunta))
        self.assertEqual(r.state, q.BLOCKED)
        self.assertFalse(r.won)
        self.assertTrue(r.reason)
        self.assertEqual(leer(ruta), '{"answers": [')
        self.assertEqual(sorted(os.listdir(self.qdir)), ["001.answer.json", "001.question.json"])
        # al hacerse viejo, se aparta y se publica
        viejo = time.time() - 60
        os.utime(ruta, (viejo, viejo))
        self.assertTrue(q.publish_answer(self.qdir, "001", self.valida(self.pregunta)).won)

    def test_quarantine_no_aparta_lo_valido_ni_lo_que_no_existe(self):
        self.assertIsNone(q.quarantine_invalid(self.qdir, "001"))
        q.publish_answer(self.qdir, "001", self.valida(self.pregunta))
        self.assertIsNone(q.quarantine_invalid(self.qdir, "001"))
        self.assertEqual(q.read_answer(self.qdir, "001").state, q.VALID)

    def test_sin_enlaces_duros_publica_igual_sin_pisar(self):
        with unittest.mock.patch("os.link", side_effect=OSError(__import__("errno").ENOTSUP, "no soportado")):
            r = q.publish_answer(self.qdir, "001", self.valida(self.pregunta))
            self.assertTrue(r.won)
            self.assertEqual(q.read_answer(self.qdir, "001").state, q.VALID)
            r2 = q.publish_answer(self.qdir, "001", q.expired_answer(self.pregunta))
            self.assertEqual((r2.state, r2.answered_by), (q.LOST, "human"))
        self.assertEqual(sorted(os.listdir(self.qdir)), ["001.answer.json", "001.question.json"])

    def test_otro_error_de_link_se_propaga_y_borra_el_temporal(self):
        with unittest.mock.patch("os.link", side_effect=OSError(__import__("errno").ENOSPC, "lleno")):
            with self.assertRaises(OSError):
                q.publish_answer(self.qdir, "001", self.valida(self.pregunta))
        self.assertEqual(os.listdir(self.qdir), ["001.question.json"])


class ToClaude(Base):
    def setUp(self):
        super().setUp()
        self.pregunta = self.ask()

    def test_etiquetas_y_texto(self):
        a = q.build_answer(self.pregunta, [una(["PostgreSQL"]), una(["Docs", "CI"], question=P2)], q.HUMAN)
        r = q.claude_response(ENTRADA, a)
        self.assertEqual(r["behavior"], "allow")
        self.assertEqual(r["updatedInput"]["answers"], {P1: "PostgreSQL", P2: "Docs, CI"})
        # parte de la entrada original, con todo lo suyo
        self.assertEqual(r["updatedInput"]["questions"], ENTRADA["questions"])
        self.assertEqual(r["updatedInput"]["metadata"], {"source": "x"})
        self.assertNotIn("answers", ENTRADA)  # sin tocar la original

    def test_texto_libre(self):
        a = q.build_answer(self.pregunta, [una(text="SQLite, si puede ser"), una(["CI"], question=P2)], q.FILE)
        self.assertEqual(q.claude_answers(a), {P1: "SQLite, si puede ser", P2: "CI"})

    def test_etiquetas_y_texto_a_la_vez(self):
        a = q.build_answer(self.pregunta, [una(["H2"], "mejor sin contenedor"), una(["CI"], question=P2)], q.HUMAN)
        self.assertEqual(q.claude_answers(a)[P1], "H2, mejor sin contenedor")

    def test_wait_expired_es_deny(self):
        r = q.claude_response(ENTRADA, q.expired_answer(self.pregunta))
        self.assertEqual(r, {"behavior": "deny", "message": claude.WAIT_EXPIRED_MESSAGE})
        self.assertEqual(r, claude.deny(claude.WAIT_EXPIRED_MESSAGE))

    def test_control_response_completa(self):
        a = self.valida(self.pregunta)
        linea = claude.control_response("req-1", q.claude_response(ENTRADA, a))
        data = json.loads(linea)
        interior = data["response"]["response"]
        self.assertEqual(data["response"]["request_id"], "req-1")
        self.assertEqual(interior["behavior"], "allow")
        self.assertEqual(interior["updatedInput"]["answers"], {P1: "H2", P2: "Docs, CI"})


if __name__ == "__main__":
    unittest.main()
