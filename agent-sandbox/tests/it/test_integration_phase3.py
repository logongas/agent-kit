"""Tests de integración de la fase 3: las preguntas del agente (`AskUserQuestion`) de un `run` real.

Solo con `AGENT_SANDBOX_IT=1` (cada prueba cuesta unos céntimos y 30-120 s):

    AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it

Igual que en las fases anteriores: repositorio de juguete en una carpeta temporal, Haiku y un prompt corto
que obliga a usar la herramienta `AskUserQuestion` con dos opciones de nombre inventado (`ZEBRA` y `QUOKKA`,
para que el agente no pueda adivinar la elegida sin la respuesta). Se contesta de tres formas:

- con `--answerer` (un script de prueba que elige la segunda opción);
- sin answerer, con `agent-sandbox.sh answer <dir>` desde otro proceso (stdin preparado);
- con un fichero escrito a mano (temporal + `mv -n`), el protocolo del contrato;

y una cuarta vez sin que conteste nadie, con `--wait 5`.

`run` va siempre sin terminal (stdin a `/dev/null` o una tubería), así que la única forma de contestar es una
de esas. Tras cada prueba (`ItCase.tearDown`) no puede quedar ningún sandbox `agent-sandbox-*` ni reglas de red.
"""

import json
import os
import signal
import subprocess
import time
import unittest

import itsupport as it

enabled = unittest.skipUnless(it.IT_ENABLED, it.SKIP_REASON)

OPTION_1 = "ZEBRA"
OPTION_2 = "QUOKKA"
QUESTION = "Which animal do you prefer?"

ASK_PROMPT = (
    "Use the AskUserQuestion tool to ask me: '%s' with the options %s and %s, and do nothing until I "
    "answer. Then reply with just the chosen option, in capital letters, and nothing else." % (QUESTION, OPTION_1, OPTION_2)
)
# Para la prueba sin respuesta: el agente tiene que decidir y decirlo.
ASK_DECIDE_PROMPT = (
    "Use the AskUserQuestion tool to ask me: '%s' with the options %s and %s. If I do not answer, choose "
    "one of them yourself. Then reply with just the option you used, in capital letters, and nothing else."
    % (QUESTION, OPTION_1, OPTION_2)
)

# El answerer de prueba: lee la pregunta de stdin y contesta con la segunda opción de la primera pregunta.
ANSWERER_SCRIPT = """\
import json
import sys

question = json.load(sys.stdin)
first = question["questions"][0]
json.dump({"answers": [{"question": first["question"], "selected": [first["options"][1]["label"]]}]}, sys.stdout)
"""

WAIT_LIMIT_S = 240  # lo que se espera a que el agente pregunte (Haiku + arranque de la VM)


def read_jsonl(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(linea) for linea in f if linea.strip()]


class QuestionsCase(it.ItCase):
    """Base: un `run` en segundo plano (sin terminal) y ayudas para mirar `questions/` y `status.json`."""

    def start_run(self, prompt, project, *, extra=(), output=None):
        """Lanza `run` sin esperar (stdin a /dev/null: no hay terminal). Devuelve `(Popen, carpeta de resultados)`."""
        output = output or self.new_output()
        orden = [it.LAUNCHER, "run", "--output", output, "--prompt", prompt, "--project", project,
                 "--model", it.MODEL, *extra]
        proc = subprocess.Popen(
            orden, cwd=self.tmp, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", errors="replace", start_new_session=True,
        )
        self.addCleanup(self._stop_run, proc)
        return proc, output

    @staticmethod
    def _stop_run(proc):
        """Si el test falla con `run` vivo, lo para como un Ctrl+C (así borra el sandbox) y, si no, lo mata."""
        if proc.poll() is None:
            try:
                os.killpg(proc.pid, signal.SIGINT)
                proc.wait(timeout=60)
            except (OSError, subprocess.TimeoutExpired):
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except OSError:
                    pass
                proc.wait()
        for pipe in (proc.stdout, proc.stderr):
            if pipe is not None:
                pipe.close()

    def finish_run(self, proc, output, timeout=it.RUN_LIMIT_S):
        """Espera a que acabe un `run` lanzado con `start_run` y devuelve su `Run`."""
        try:
            salida, errores = proc.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            self._stop_run(proc)
            self.fail("run no acabó en %s s" % timeout)
        proc.stdout = proc.stderr = None
        done = subprocess.CompletedProcess(proc.args, proc.returncode, salida, errores)
        return it.Run(done, output)

    def wait_until(self, condition, what, proc, limit=WAIT_LIMIT_S):
        """Espera (sondeo cada 0,5 s) a que `condition()` dé algo verdadero; falla si `run` acaba antes."""
        fin = time.monotonic() + limit
        while time.monotonic() < fin:
            valor = condition()
            if valor:
                return valor
            if proc.poll() is not None:
                salida, errores = proc.communicate()
                self.fail("run acabó (código %s) antes de %s\n--- stdout ---\n%s\n--- stderr ---\n%s"
                          % (proc.returncode, what, salida[-3000:], errores[-3000:]))
            time.sleep(0.5)
        self.fail("no ha pasado %s en %s s" % (what, limit))

    @staticmethod
    def read_status(output):
        try:
            return it.read_json(os.path.join(output, "status.json"))
        except (OSError, ValueError):
            return {}

    def wait_for_question(self, proc, output):
        """Espera a `questions/001.question.json` y a `status.json` en `waiting_answer`. Devuelve la pregunta."""
        ruta = os.path.join(output, "questions", "001.question.json")
        self.wait_until(lambda: os.path.exists(ruta), "aparecer 001.question.json", proc)
        self.wait_until(lambda: self.read_status(output).get("state") == "waiting_answer",
                        "pasar a waiting_answer", proc, limit=30)
        return it.read_json(ruta)

    def assert_asked_zebra_quokka(self, question):
        """La pregunta escrita en `questions/` es la del prompt, con sus dos opciones."""
        self.assertEqual("001", question["id"])
        self.assertEqual("main", question["source"])
        self.assertEqual(1, len(question["questions"]), question)
        entrada = question["questions"][0]
        self.assertEqual([OPTION_1, OPTION_2], [o["label"] for o in entrada["options"]], entrada)

    def assert_question_answer_events(self, run, answered_by):
        """El transcript tiene el evento `question` y, después, el `answer` (con quién contestó)."""
        eventos = read_jsonl(run.path("transcript.jsonl"))
        preguntas = [e for e in eventos if e.get("type") == "question"]
        respuestas = [e for e in eventos if e.get("type") == "answer"]
        self.assertEqual(1, len(preguntas), [e.get("type") for e in eventos])
        self.assertEqual(1, len(respuestas), [e.get("type") for e in eventos])
        self.assertEqual("main", preguntas[0]["source"])
        self.assertEqual("001", preguntas[0]["content"]["id"])
        self.assertEqual("001", respuestas[0]["content"]["id"])
        self.assertEqual(answered_by, respuestas[0]["content"]["answered_by"])
        self.assertLess(eventos.index(preguntas[0]), eventos.index(respuestas[0]))
        return preguntas[0], respuestas[0]

    def assert_final_state(self, run, questions=1):
        """`result.json` y `status.json` al acabar una ejecución que tuvo preguntas."""
        self.assert_completed(run)
        result = run.result
        self.assertEqual(questions, result["questions"], result)
        self.assertTrue(result["questions_supported"])
        self.assertGreater(result["waiting_ms"], 0)
        status = run.status
        self.assertEqual("completed", status["state"])
        self.assertIsNone(status["pending_question"])
        return result

    def assert_no_other_questions(self, run):
        """Solo hay una pregunta y una respuesta (y ningún temporal olvidado) en `questions/`."""
        self.assertEqual(["001.answer.json", "001.question.json"], sorted(os.listdir(run.path("questions"))))


@enabled
class AnswererTest(QuestionsCase):
    def test_answerer_picks_the_second_option(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        script = os.path.join(self.tmp, "answerer.py")
        with open(script, "w", encoding="utf-8") as f:
            f.write(ANSWERER_SCRIPT)
        run = self.run_agent(ASK_PROMPT, project, extra=["--answerer", "python3 %s" % script])
        self.assert_final_state(run)
        # El agente usó la opción que eligió el answerer, y solo esa.
        final = run.result["final_message"].upper()
        self.assertIn(OPTION_2, final, run.result["final_message"])
        self.assertNotIn(OPTION_1, final, run.result["final_message"])
        # Los ficheros de questions/.
        self.assert_no_other_questions(run)
        question = it.read_json(run.path("questions", "001.question.json"))
        self.assert_asked_zebra_quokka(question)
        answer = it.read_json(run.path("questions", "001.answer.json"))
        self.assertEqual("answerer", answer["answered_by"])
        self.assertEqual("001", answer["id"])
        self.assertEqual([{"question": question["questions"][0]["question"], "selected": [OPTION_2], "text": None}],
                         answer["answers"])
        # Los eventos y la salida.
        _, evento = self.assert_question_answer_events(run, "answerer")
        self.assertEqual(answer["answers"], evento["content"]["answers"])
        progreso = it.read_text(run.path("progress.log"))
        self.assertIn("? Pregunta 001", progreso)
        self.assertIn("✓ Respuesta 001 (answerer)", progreso)
        # El agente de verdad recibió la respuesta por el canal de Claude (aparece en su conversación).
        self.assertIn(OPTION_2, json.dumps(run.stream(), ensure_ascii=False))


@enabled
class AnswerCommandTest(QuestionsCase):
    def test_answer_command_from_another_process(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        proc, output = self.start_run(ASK_PROMPT, project)
        question = self.wait_for_question(proc, output)
        self.assert_asked_zebra_quokka(question)
        status = self.read_status(output)
        self.assertEqual("001", status["pending_question"])
        # `answer` desde otro proceso, con la entrada preparada: elige la opción 2.
        contesta = subprocess.run(
            [it.LAUNCHER, "answer", output], cwd=self.tmp, input="2\n", capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=60,
        )
        self.assertEqual(0, contesta.returncode, "answer: %s / %s" % (contesta.stdout, contesta.stderr))
        self.assertIn(OPTION_2, contesta.stdout)
        run = self.finish_run(proc, output)
        self.assert_final_state(run)
        final = run.result["final_message"].upper()
        self.assertIn(OPTION_2, final, run.result["final_message"])
        self.assertNotIn(OPTION_1, final, run.result["final_message"])
        self.assert_no_other_questions(run)
        answer = it.read_json(run.path("questions", "001.answer.json"))
        self.assertEqual("human", answer["answered_by"])
        self.assertEqual([OPTION_2], answer["answers"][0]["selected"])
        self.assert_question_answer_events(run, "human")
        # Con la ejecución ya acabada, `answer` no tiene nada que contestar (1) y no escribe nada.
        otra = subprocess.run(
            [it.LAUNCHER, "answer", output], cwd=self.tmp, input="1\n", capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=60,
        )
        self.assertEqual(1, otra.returncode, "answer: %s / %s" % (otra.stdout, otra.stderr))
        self.assertEqual(["001.answer.json", "001.question.json"], sorted(os.listdir(run.path("questions"))))


@enabled
class AnswerFileTest(QuestionsCase):
    def test_answer_written_by_hand_with_mv_n(self):
        """El protocolo del contrato: JSON completo en un temporal que no acaba en `.answer.json` y `mv -n`."""
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        proc, output = self.start_run(ASK_PROMPT, project)
        question = self.wait_for_question(proc, output)
        self.assert_asked_zebra_quokka(question)
        qdir = os.path.join(output, "questions")
        temporal = os.path.join(qdir, ".001.answer.json.tmp-it")
        with open(temporal, "w", encoding="utf-8") as f:  # sin answered_by: cuenta como `file`
            json.dump({"schema_version": 1, "id": "001", "answers": [
                {"question": question["questions"][0]["question"], "selected": [OPTION_2], "text": None}]}, f)
        subprocess.run(["mv", "-n", temporal, os.path.join(qdir, "001.answer.json")], check=True, timeout=30)
        run = self.finish_run(proc, output)
        self.assert_final_state(run)
        self.assertIn(OPTION_2, run.result["final_message"].upper(), run.result["final_message"])
        answer = it.read_json(run.path("questions", "001.answer.json"))
        # El fichero se queda tal como se escribió (sin answered_by); el vigilante lo cuenta como `file`.
        self.assertEqual("file", answer.get("answered_by", "file"))
        self.assert_question_answer_events(run, "file")
        self.assertIn("✓ Respuesta 001 (file)", it.read_text(run.path("progress.log")))
        self.assert_no_other_questions(run)


@enabled
class WaitExpiredTest(QuestionsCase):
    def test_wait_expired_and_the_agent_decides(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        run = self.run_agent(ASK_DECIDE_PROMPT, project, extra=["--wait", "5"])  # sin terminal ni nadie que conteste
        self.assert_final_state(run)
        # El agente siguió por su cuenta y dijo cuál usó.
        final = run.result["final_message"].upper()
        self.assertTrue(OPTION_1 in final or OPTION_2 in final, run.result["final_message"])
        self.assert_no_other_questions(run)
        answer = it.read_json(run.path("questions", "001.answer.json"))
        self.assertEqual("wait_expired", answer["answered_by"])
        self.assertEqual([], answer["answers"])
        self.assert_asked_zebra_quokka(it.read_json(run.path("questions", "001.question.json")))
        self.assert_question_answer_events(run, "wait_expired")
        self.assertIn("✓ Respuesta 001 (wait_expired)", it.read_text(run.path("progress.log")))
        # Esperó lo que dice --wait (unos 5 s), no más de lo razonable para una sola pregunta.
        self.assertGreaterEqual(run.result["waiting_ms"], 4000, run.result)
        self.assertLess(run.result["waiting_ms"], 60000, run.result)


if __name__ == "__main__":
    unittest.main()
