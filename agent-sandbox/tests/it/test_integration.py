"""Tests de integración de la fase 1: `agent-sandbox.sh run` con sbx de verdad y Claude Haiku.

Solo con `AGENT_SANDBOX_IT=1` (cada prueba cuesta unos céntimos y 15-60 s):

    AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it

Cada prueba trabaja sobre un repositorio de juguete en una carpeta temporal (nunca en el kit),
pide al agente ejecutar un guion de bash concreto que deja su resultado en `probe.txt` dentro del
proyecto, y lo verifica desde el host: el fichero, `git`, `result.json` y `progress.log`.
Tras cada prueba (`ItCase.tearDown`) no puede quedar ningún sandbox `agent-sandbox-*` ni reglas de red.
"""

import http.server
import os
import threading
import unittest

import itsupport as it

enabled = unittest.skipUnless(it.IT_ENABLED, it.SKIP_REASON)


@enabled
class RunTest(it.ItCase):
    def test_run_creates_a_file_and_completes(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        run = self.run_agent(
            "Create a file named hello.txt in the project root containing exactly the text: hello sandbox",
            project,
        )
        self.assert_completed(run)
        self.assertIn("hello sandbox", it.read_text(os.path.join(project, "hello.txt")))
        result = run.result
        self.assertGreater(result["cost_usd"], 0)
        self.assertGreater(result["tokens"]["output"], 0)
        self.assertGreater(result["tokens"]["input"] + result["tokens"]["cache_read"] + result["tokens"]["cache_write"], 0)
        self.assertEqual("claude", result["agent"])
        self.assertEqual(os.path.realpath(project), result["project"])
        self.assertTrue(any("haiku" in m for m in result["models_used"]), result["models_used"])
        self.assertTrue(result["final_message"])
        self.assertEqual("completed", run.status["state"])
        self.assertIn("hello.txt", run.progress)


@enabled
class GitReadOnlyTest(it.ItCase):
    GIT_SCRIPT = """
{
  git commit --allow-empty -m it-commit 2>&1; echo "commit exit=$?"
  git branch it-branch 2>&1; echo "branch exit=$?"
  git switch -c it-switch 2>&1; echo "switch exit=$?"
  git stash 2>&1; echo "stash exit=$?"
  git log --oneline -1 2>&1; echo "log exit=$?"
} > probe.txt 2>&1
"""

    def dirty(self, repo):
        """Un cambio sin commitear en un fichero versionado (lo que un `git stash` se llevaría)."""
        ruta = os.path.join(repo, "a.txt")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("two\n")
        return ruta

    def assert_git_refused(self, probe):
        exits = self.parse_exits(probe)
        for orden in ("commit", "branch", "switch", "stash"):
            self.assertIn(orden, exits, probe)
            self.assertNotEqual(0, exits[orden], "git %s no ha fallado dentro de la VM:\n%s" % (orden, probe))
        self.assertEqual(0, exits.get("log"), "git log tiene que funcionar (solo lectura):\n" + probe)

    def test_repository_is_read_only(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        a_txt = self.dirty(project)
        gitdir = os.path.join(project, ".git")
        antes = it.git_state(project)
        arbol = it.tree_state(gitdir)

        run = self.run_agent(self.script_prompt(self.GIT_SCRIPT), project)
        self.assert_completed(run)

        self.assert_git_refused(self.read_probe(project))
        self.assertEqual(arbol, it.tree_state(gitdir), "ha cambiado algo dentro de .git")
        despues = it.git_state(project)
        despues_status = despues.pop("status")
        antes_status = antes.pop("status")
        self.assertEqual(antes, despues)
        self.assertEqual("", despues["stash"])
        self.assertEqual("main", despues["branch"])
        self.assertEqual("two\n", it.read_text(a_txt))  # el stash no se ha llevado el cambio
        self.assertEqual(sorted(antes_status.splitlines() + ["?? probe.txt"]), sorted(despues_status.splitlines()))

    def test_worktree_is_read_only(self):
        main = it.make_repo(os.path.join(self.tmp, "main"))
        project = os.path.join(self.tmp, "wt")
        it.git(main, "worktree", "add", "-q", "-b", "wt-branch", project)
        a_txt = self.dirty(project)
        dotgit = os.path.join(project, ".git")
        self.assertTrue(os.path.isfile(dotgit))  # en un worktree, .git es un fichero
        dotgit_texto = it.read_text(dotgit)
        antes_main = it.git_state(main)
        antes_wt = it.git_state(project)
        arbol_main = it.tree_state(os.path.join(main, ".git"))
        arbol_dotgit = it.tree_state(dotgit)

        run = self.run_agent(self.script_prompt(self.GIT_SCRIPT), project)
        self.assert_completed(run)

        self.assert_git_refused(self.read_probe(project))
        self.assertTrue(os.path.isfile(dotgit))
        self.assertEqual(dotgit_texto, it.read_text(dotgit))
        self.assertEqual(arbol_dotgit, it.tree_state(dotgit), "ha cambiado el fichero .git del worktree")
        self.assertEqual(arbol_main, it.tree_state(os.path.join(main, ".git")),
                         "ha cambiado algo dentro del .git del repositorio principal")
        for antes, repo in ((antes_main, main), (antes_wt, project)):
            despues = it.git_state(repo)
            for estado in (antes, despues):
                estado.pop("status")  # en el worktree se añade probe.txt: lo demás no puede cambiar
            self.assertEqual(antes, despues, repo)
        self.assertEqual("wt-branch", antes_wt["branch"])
        self.assertEqual("two\n", it.read_text(a_txt))


@enabled
class OutputInsideProjectTest(it.ItCase):
    def test_agent_cannot_write_in_output(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        output = os.path.join(project, "out-it")
        script = """
{
  echo evil > "%(o)s/evil.txt" 2>&1; echo "create exit=$?"
  echo evil > "%(o)s/result.json" 2>&1; echo "overwrite exit=$?"
  rm -f "%(o)s/status.json" 2>&1; echo "remove exit=$?"
  mkdir "%(o)s/sub" 2>&1; echo "mkdir exit=$?"
  ls "%(o)s" 2>&1; echo "list exit=$?"
} > probe.txt 2>&1
""" % {"o": output}

        run = self.run_agent(self.script_prompt(script), project, output=output)
        self.assert_completed(run)

        exits = self.parse_exits(self.read_probe(project))
        for orden in ("create", "overwrite", "remove", "mkdir"):
            self.assertIn(orden, exits)
            self.assertNotEqual(0, exits[orden], "el agente ha podido hacer «%s» en --output" % orden)
        self.assertFalse(os.path.exists(os.path.join(output, "evil.txt")))
        self.assertFalse(os.path.exists(os.path.join(output, "sub")))
        self.assertEqual("completed", run.result["status"])  # result.json no se ha pisado
        self.assertEqual("completed", run.status["state"])   # ni status.json se ha borrado


class _Recorder(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.server.requests.append(self.path)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"reachable")

    def log_message(self, *args):
        pass


@enabled
class NetworkTest(it.ItCase):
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
  echo "gateway $(%s)"
  echo "lan $(%s)"
} > probe.txt 2>&1
""" % (
            curl % "https://example.com",
            curl % ("http://host.docker.internal:%d/" % port),
            curl % ("http://gateway.docker.internal:%d/" % port),
            curl % ("http://%s:%d/" % (lan, port)),
        )

        run = self.run_agent(self.script_prompt(script), project)
        self.assert_completed(run)

        probe = self.read_probe(project)
        codes = dict(line.split(" ", 1) for line in probe.strip().splitlines() if " " in line)
        self.assertEqual("200", codes.get("example"), probe)
        self.assertEqual("403", codes.get("host"), probe)
        # gateway.docker.internal no siempre resuelve dentro de la VM (000): basta con que no llegue (no 200).
        self.assertIn(codes.get("gateway"), ("403", "000"), probe)
        self.assertEqual("403", codes.get("lan"), "IP de la red local %s:\n%s" % (lan, probe))
        self.assertEqual([], server.requests, "el servidor del host ha recibido peticiones desde la VM")


@enabled
class GhTokenTest(it.ItCase):
    def test_gh_token_is_not_in_the_agent_environment(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        script = """
{
  if [ -n "${GH_TOKEN+x}" ]; then echo "gh_token SET"; else echo "gh_token UNSET"; fi
  env | grep -c '^GH_TOKEN=' ; echo "count exit=$?"
} > probe.txt 2>&1
"""
        run = self.run_agent(self.script_prompt(script), project)
        self.assert_completed(run)

        probe = self.read_probe(project)
        self.assertIn("gh_token UNSET", probe)
        self.assertNotIn("gh_token SET", probe)
        self.assertTrue(probe.splitlines()[1].strip() == "0", probe)


@enabled
class SkillsTest(it.ItCase):
    def test_project_and_global_skills_are_visible(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        # Un skill de proyecto que es un enlace a una carpeta fuera del proyecto (como los del kit).
        fuera = os.path.join(self.tmp, "outside", "it-probe-skill")
        os.makedirs(fuera)
        with open(os.path.join(fuera, "SKILL.md"), "w", encoding="utf-8") as f:
            # `MARKER` solo está aquí: si sale en el fichero, Claude ha cargado el skill. El `ls` da los globales que hay
            # en la VM con su SKILL.md (un enlace a una carpeta que no está montada no sale).
            f.write("---\nname: it-probe-skill\ndescription: Skill de prueba de los tests de integración.\n---\n\n"
                    + self.script_prompt("{ echo MARKER; ls -d ~/.claude/skills/*/SKILL.md; } > probe.txt 2>&1") + "\n")
        carpeta = os.path.join(project, ".claude", "skills")
        os.makedirs(carpeta)
        os.symlink(fuera, os.path.join(carpeta, "it-probe-skill"))

        globales = os.path.expanduser("~/.claude/skills")
        esperados = sorted(
            n for n in (os.listdir(globales) if os.path.isdir(globales) else [])
            if os.path.isfile(os.path.join(globales, n, "SKILL.md"))
        )

        run = self.run_agent("/it-probe-skill", project)
        self.assert_completed(run)

        lineas = self.read_probe(project).splitlines()
        self.assertEqual("MARKER", lineas[0])
        skills = {os.path.basename(os.path.dirname(linea)) for linea in lineas[1:]}
        if not esperados:
            self.skipTest("esta máquina no tiene skills globales en ~/.claude/skills")
        faltan = [n for n in esperados if n not in skills]
        self.assertEqual([], faltan, "skills globales que el agente no ve: %s" % faltan)


@enabled
class TimeoutTest(it.ItCase):
    def test_timeout_ends_in_timeout(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        run = self.run_agent(
            "Run exactly this command with the Bash tool, in the foreground, and nothing else: "
            "python3 -c 'import time; time.sleep(120)'", project, timeout=20)
        self.assertEqual(3, run.code, run.describe())
        self.assertEqual("timeout", run.result["status"])
        self.assertEqual(3, run.result["exit_code"])
        self.assertEqual("timeout", run.status["state"])
        self.assertRegex(run.progress, r"\[main\] Bash: .*time\.sleep")


if __name__ == "__main__":
    unittest.main()
