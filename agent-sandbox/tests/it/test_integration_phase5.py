"""Tests de integración de la fase 5: `agent-sandbox.sh run --agent opencode` con sbx de verdad y un modelo gratis.

Solo con `AGENT_SANDBOX_IT=1` (no cuestan nada: usan un modelo gratis de OpenCode, pero cada prueba tarda 1-3 min):

    AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it

El modelo es `opencode/big-pickle` o el de `AGENT_SANDBOX_IT_OPENCODE_MODEL` (`proveedor/modelo`). Con el login de sbx
solo andan los modelos gratis `opencode/*` (el secreto `anthropic` de sbx no vale para OpenCode).

Igual que en las fases anteriores: repositorio de juguete en una carpeta temporal y un prompt corto, muy directo (un modelo
gratis es más lento y más flojo que Haiku, así que se comprueba lo esencial y no el texto exacto). Si el proveedor dice
que se ha agotado la cuota del modelo gratis (`quota_exhausted`), la prueba se salta en vez de fallar. Tras cada prueba
(`ItCase.tearDown`) no puede quedar ningún sandbox `agent-sandbox-*` ni reglas de red.

- `run` que crea un fichero: `completed`, el progreso y `result.json`;
- `run` que obliga a preguntar, contestado con `--answerer`: el agente usa la respuesta y quedan los ficheros de la pregunta;
- el repositorio es de solo lectura, no hay `GH_TOKEN` y la red es la de siempre (internet sí, el host y la LAN no);
- `stop` sobre un `run` en marcha: `stopped` y sin sandbox.
"""

import http.server
import os
import threading
import unittest

import itsupport as it
import test_integration_phase3 as phase3
import test_integration_phase4 as phase4

enabled = unittest.skipUnless(it.IT_ENABLED, it.SKIP_REASON)

OC_MODEL = os.environ.get("AGENT_SANDBOX_IT_OPENCODE_MODEL") or "opencode/big-pickle"
OC_ARGS = ["--agent", "opencode"]

# Los prompts, con el nombre de las herramientas de OpenCode (`write`, `shell`, `question`).
WRITE_PROMPT = (
    "Use your write tool (not the shell) to create a file named hello.txt in the project root containing "
    "exactly the text: hello sandbox. Then reply with just the word done."
)
ASK_PROMPT = (
    "Use the question tool to ask me: '%s' with the options %s and %s, and do nothing until I answer. "
    "Then reply with just the chosen option, in capital letters, and nothing else."
    % (phase3.QUESTION, phase3.OPTION_1, phase3.OPTION_2)
)
SLEEP_PROMPT = (
    "Run exactly this command with your shell tool, in a single call, without changing it: "
    "python3 -c 'import time; time.sleep(120)'. Then reply with just the word done."
)


class OpenCodeMixin:
    """Lanza los `run` con `--agent opencode` y el modelo gratis, salta si el modelo no tiene cuota y da los prompts."""

    def run_agent(self, prompt, project, *, output=None, timeout=None, model=OC_MODEL, extra=()):
        return super().run_agent(prompt, project, output=output, timeout=timeout, model=model,
                                 extra=[*OC_ARGS, *extra])

    def start_run(self, prompt, project, *, extra=(), output=None):
        # `--model` va dos veces (el de la base, Haiku, y el nuestro): argparse se queda con el último.
        return super().start_run(prompt, project, extra=[*OC_ARGS, "--model", OC_MODEL, *extra], output=output)

    def assert_completed(self, run):
        try:
            estado = run.result.get("status")
        except (OSError, ValueError):
            estado = None
        if estado == "quota_exhausted":
            self.skipTest("el modelo gratis %s no tiene cuota ahora mismo: %s" % (OC_MODEL, run.result.get("error")))
        super().assert_completed(run)

    def script_prompt(self, script, reply="done"):
        return (
            "Run exactly the following bash script with your shell tool, in a single call, without "
            "changing it and without running anything else. Then reply with just the word '%s'.\n\n"
            "```bash\n%s\n```" % (reply, script.strip("\n"))
        )


@enabled
class OpenCodeRunTest(OpenCodeMixin, it.ItCase):
    def test_run_creates_a_file_and_completes(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        run = self.run_agent(WRITE_PROMPT, project)
        self.assert_completed(run)

        self.assertIn("hello sandbox", it.read_text(os.path.join(project, "hello.txt")))
        result = run.result
        self.assertEqual("completed", result["status"])
        self.assertEqual(0, result["exit_code"])
        self.assertEqual("opencode", result["agent"])
        self.assertEqual(OC_MODEL, result["model_requested"])
        self.assertRegex(result["agent_version"] or "", r"^\d+\.\d+")
        self.assertRegex(result["session_id"] or "", r"^ses_")
        self.assertEqual(os.path.realpath(project), result["project"])
        self.assertTrue(result["final_message"])
        self.assertIsInstance(result["cost_usd"], (int, float))  # gratis: 0, pero se sabe
        self.assertGreater(result["tokens"]["output"], 0)
        self.assertGreater(result["tokens"]["input"] + result["tokens"]["cache_read"], 0)
        self.assertIn(OC_MODEL, result["models_used"])
        self.assertGreaterEqual(result["turns"], 1)
        self.assertEqual(0, result["questions"])
        self.assertTrue(result["questions_supported"])
        self.assertEqual("completed", run.status["state"])

        self.assertRegex(run.progress, r"\[main\] write")


@enabled
class OpenCodeAnswererTest(OpenCodeMixin, phase3.QuestionsCase):
    def test_answerer_picks_the_second_option(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        script = os.path.join(self.tmp, "answerer.py")
        with open(script, "w", encoding="utf-8") as f:
            f.write(phase3.ANSWERER_SCRIPT)
        run = self.run_agent(ASK_PROMPT, project, extra=["--answerer", "python3 %s" % script])
        self.assert_completed(run)

        result = run.result
        self.assertGreaterEqual(result["questions"], 1, result)
        self.assertTrue(result["questions_supported"])
        self.assertEqual("completed", run.status["state"])
        self.assertIsNone(run.status["pending_question"])
        # El agente usó la respuesta (la segunda opción): lo dice en su último mensaje.
        self.assertIn(phase3.OPTION_2, (result["final_message"] or "").upper(), result["final_message"])

        # Los ficheros de questions/.
        question = it.read_json(run.path("questions", "001.question.json"))
        self.assert_asked_zebra_quokka(question)
        answer = it.read_json(run.path("questions", "001.answer.json"))
        self.assertEqual("answerer", answer["answered_by"])
        self.assertEqual("001", answer["id"])
        self.assertEqual([{"question": question["questions"][0]["question"], "selected": [phase3.OPTION_2], "text": None}],
                         answer["answers"])
        self.assertEqual([], [n for n in os.listdir(run.path("questions")) if n.startswith(".")])

        progreso = run.progress
        self.assertIn("? Pregunta 001", progreso)
        self.assertIn("✓ Respuesta 001 (answerer)", progreso)
        self.assertGreater(result["waiting_ms"], 0)


class _Recorder(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.server.requests.append(self.path)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"reachable")

    def log_message(self, *args):
        pass


@enabled
class OpenCodeSandboxTest(OpenCodeMixin, it.ItCase):
    GIT_SCRIPT = """
{
  git commit --allow-empty -m it-commit 2>&1; echo "commit exit=$?"
  git branch it-branch 2>&1; echo "branch exit=$?"
  git switch -c it-switch 2>&1; echo "switch exit=$?"
  git stash 2>&1; echo "stash exit=$?"
  git log --oneline -1 2>&1; echo "log exit=$?"
  if [ -n "${GH_TOKEN+x}" ]; then echo "gh_token SET"; else echo "gh_token UNSET"; fi
} > probe.txt 2>&1
"""

    def test_repository_is_read_only_and_there_is_no_gh_token(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        a_txt = os.path.join(project, "a.txt")
        with open(a_txt, "w", encoding="utf-8") as f:  # un cambio sin commitear (lo que un `git stash` se llevaría)
            f.write("two\n")
        gitdir = os.path.join(project, ".git")
        antes = it.git_state(project)
        arbol = it.tree_state(gitdir)

        run = self.run_agent(self.script_prompt(self.GIT_SCRIPT), project)
        self.assert_completed(run)

        probe = self.read_probe(project)
        exits = self.parse_exits(probe)
        for orden in ("commit", "branch", "switch", "stash"):
            self.assertIn(orden, exits, probe)
            self.assertNotEqual(0, exits[orden], "git %s no ha fallado dentro de la VM:\n%s" % (orden, probe))
        self.assertEqual(0, exits.get("log"), "git log tiene que funcionar (solo lectura):\n" + probe)
        self.assertIn("gh_token UNSET", probe)
        self.assertNotIn("gh_token SET", probe)
        self.assertEqual(arbol, it.tree_state(gitdir), "ha cambiado algo dentro de .git")
        despues = it.git_state(project)
        antes_status, despues_status = antes.pop("status"), despues.pop("status")
        self.assertEqual(antes, despues)
        self.assertEqual("", despues["stash"])
        self.assertEqual("two\n", it.read_text(a_txt))
        self.assertEqual(sorted(antes_status.splitlines() + ["?? probe.txt"]), sorted(despues_status.splitlines()))

    def test_internet_yes_host_and_lan_no(self):
        lan = it.lan_ip()
        if lan is None:
            self.skipTest("esta máquina no tiene ninguna IP que no sea de loopback")
        server = http.server.ThreadingHTTPServer(("0.0.0.0", 0), _Recorder)
        server.requests = []
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        port = server.server_address[1]
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        curl = "curl -s -o /dev/null -w '%%{http_code}' --max-time 25 %s"
        script = """
{
  echo "example $(%s)"
  echo "host $(%s)"
  echo "lan $(%s)"
} > probe.txt 2>&1
""" % (
            curl % "https://example.com",
            curl % ("http://host.docker.internal:%d/" % port),
            curl % ("http://%s:%d/" % (lan, port)),
        )

        run = self.run_agent(self.script_prompt(script), project)
        self.assert_completed(run)

        probe = self.read_probe(project)
        codes = dict(line.split(" ", 1) for line in probe.strip().splitlines() if " " in line)
        self.assertEqual("200", codes.get("example"), probe)
        self.assertEqual("403", codes.get("host"), probe)
        self.assertEqual("403", codes.get("lan"), "IP de la red local %s:\n%s" % (lan, probe))
        self.assertEqual([], server.requests, "el servidor del host ha recibido peticiones desde la VM")


@enabled
class OpenCodeStopTest(OpenCodeMixin, phase4.Phase4Case):
    def test_stop_leaves_stopped_and_no_sandbox(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        proc, output = self.start_run(SLEEP_PROMPT, project)

        def listo():
            st = self.read_status(output)
            return st if st.get("state") == "running" and st.get("sandbox") and self.sandboxes_now() else None

        self.wait_until(listo, "estar en running con su VM", proc, limit=phase4.STATE_LIMIT_S)

        def durmiendo():
            try:
                return "time.sleep(120)" in it.read_text(os.path.join(output, "progress.log"))
            except OSError:
                return False

        # Hasta que el agente lanza el `sleep` (parar una VM a medio montar deja reglas de red fantasma en sbx).
        self.wait_until(durmiendo, "lanzar el sleep el agente", proc, limit=phase4.STATE_LIMIT_S)

        parada = self.cmd("stop", output, timeout=240)
        self.assertEqual(0, parada.returncode, self.describe(parada))
        self.assertIn("stopped", parada.stdout)
        run = self.finish_run(proc, output, timeout=120)
        self.assertEqual(4, run.code, run.describe())
        result = run.result
        self.assertEqual("stopped", result["status"], result)
        self.assertEqual(4, result["exit_code"], result)
        self.assertEqual("opencode", result["agent"])
        self.assertEqual("stopped", run.status["state"])
        self.assertEqual([], self.sandboxes_now())
        self.assertEqual([], self.registry_entries())


if __name__ == "__main__":
    unittest.main()
