"""Tests de integración de la fase 6: `exec` y las opciones de `run` para quien lanza agentes desde un programa, con
sbx de verdad y Claude Haiku.

Solo con `AGENT_SANDBOX_IT=1` (las de `run` cuestan unos céntimos; las de `exec`, nada; cada una tarda 20-90 s):

    AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it -p 'test_integration_phase6.py'

Igual que en las fases anteriores: repositorios de juguete en una carpeta temporal y prompts muy concretos. Lo que se
comprueba se mira desde el host (ficheros, git, `result.json`, `exec.log`), y los secretos que el agente tiene que
encontrar se inventan en cada prueba, para que no pueda adivinarlos.

- `exec`: una orden que acaba con 0, otra con 3 y otra que pasa `--timeout`, con su salida en `exec.log`;
- `run --git rw` sobre un worktree: el commit queda en su rama, con la identidad de `GIT_AUTHOR_*`;
- `run --no-user-config --skills`: el agente ve el skill de la carpeta y ninguno de `~/.claude/skills`;
- `run --mount`: la carpeta se lee por su ruta y no se puede escribir;
- `run --no-ask`: la pregunta se rechaza y el agente acaba solo;
- `run --json-schema`: `structured_output` llega y cumple el esquema;
- `run --then-prompt`: el segundo prompt corre en la misma VM, con el contexto limpio, y `prompts` trae el gasto de cada uno.

Tras cada prueba (`ItCase.tearDown`) no puede quedar ningún sandbox `agent-sandbox-*` ni reglas de red.
"""

import json
import os
import secrets
import subprocess
import unittest
from unittest import mock

import itsupport as it
import test_integration_phase3 as phase3

enabled = unittest.skipUnless(it.IT_ENABLED, it.SKIP_REASON)

AUTHOR_NAME = "Sandbox Author"
AUTHOR_EMAIL = "sandbox-author@example.com"
SKILL_NAME = "it-phase6-skill"


def write_file(path, content):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)


@enabled
class ExecTest(it.ItCase):
    def run_exec(self, project, command, *, extra=()):
        """Lanza `agent-sandbox.sh exec ... -- <command>` de verdad. Devuelve un `it.Run`."""
        output = self.new_output()
        orden = [it.LAUNCHER, "exec", "--output", output, "--project", project, *extra, "--", *command]
        proc = subprocess.run(
            orden, cwd=self.tmp, stdin=subprocess.DEVNULL, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=it.RUN_LIMIT_S,
        )
        return it.Run(proc, output)

    def log_lines(self, run):
        return it.read_text(run.path("exec.log")).splitlines()

    def test_command_that_ends_with_0(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        run = self.run_exec(project, ["sh", "-c", "cat a.txt; echo to-stderr >&2; exit 0"])

        self.assertEqual(0, run.code, run.describe())
        result = run.result
        self.assertEqual("completed", result["status"], run.describe())
        self.assertEqual(0, result["exit_code"])
        self.assertEqual(0, result["command_exit_code"])
        self.assertEqual(os.path.realpath(project), result["project"])
        lines = self.log_lines(run)
        self.assertIn("one", lines)
        self.assertIn("to-stderr", lines)

    def test_command_that_ends_with_3(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        run = self.run_exec(project, ["sh", "-c", "echo before-failing; exit 3"])

        self.assertEqual(1, run.code, run.describe())
        result = run.result
        self.assertEqual("failed", result["status"], run.describe())
        self.assertEqual(1, result["exit_code"])
        self.assertEqual(3, result["command_exit_code"])
        self.assertIn("before-failing", self.log_lines(run))

    def test_timeout(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        run = self.run_exec(
            project, ["sh", "-c", "echo before-sleeping; sleep 60; echo after-sleeping"], extra=["--timeout", "5"])

        self.assertEqual(3, run.code, run.describe())
        result = run.result
        self.assertEqual("timeout", result["status"], run.describe())
        self.assertEqual(3, result["exit_code"])
        lines = self.log_lines(run)
        self.assertIn("before-sleeping", lines, run.describe())
        self.assertNotIn("after-sleeping", lines)


@enabled
class GitRwTest(it.ItCase):
    SCRIPT = "echo new > new.txt && git add new.txt && git commit -q -m it-sandbox-commit"

    def test_commit_in_a_worktree(self):
        main = it.make_repo(os.path.join(self.tmp, "main"))
        project = os.path.join(self.tmp, "wt")
        it.git(main, "worktree", "add", "-q", "-b", "wt-branch", project)
        start = it.git(main, "rev-parse", "wt-branch")

        # La identidad solo por el entorno: agent-sandbox la pone como user.name y user.email en la VM, así que vale
        # para el autor y para quien commitea. Las GIT_COMMITTER_* del host no llegan a la VM.
        with mock.patch.dict(os.environ, {"GIT_AUTHOR_NAME": AUTHOR_NAME, "GIT_AUTHOR_EMAIL": AUTHOR_EMAIL}):
            os.environ.pop("GIT_COMMITTER_NAME", None)
            os.environ.pop("GIT_COMMITTER_EMAIL", None)
            run = self.run_agent(
                self.script_prompt(self.SCRIPT), project, extra=["--git", "rw", "--no-user-config"])
        self.assert_completed(run)

        end = it.git(main, "rev-parse", "wt-branch")
        self.assertNotEqual(start, end, "el commit no está en la rama del worktree\n" + run.describe())
        self.assertEqual(start, it.git(main, "rev-parse", "wt-branch^"))
        self.assertEqual("new.txt", it.git(main, "show", "--format=", "--name-only", "wt-branch"))
        self.assertEqual(
            "|".join([AUTHOR_NAME, AUTHOR_EMAIL] * 2),
            it.git(main, "log", "-1", "--format=%an|%ae|%cn|%ce", "wt-branch"))
        self.assertEqual(start, it.git(main, "rev-parse", "main"))
        self.assertEqual(end, it.git(project, "rev-parse", "HEAD"))

        result = run.result
        self.assertEqual("wt-branch", result["git_branch"])
        self.assertEqual(start, result["git_commit"])
        self.assertEqual(end, result["git_commit_end"])
        self.assertEqual([{"sha": end, "subject": "it-sandbox-commit"}], result["commits"])


@enabled
class UserSkillsTest(it.ItCase):
    def test_sees_the_skills_folder_and_not_the_person_skills(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        skills_dir = os.path.join(self.tmp, "skills")
        marker = "marker-" + secrets.token_hex(8)
        target = os.path.join(project, "skill-probe.txt")
        # La marca solo está en el SKILL.md: si sale en el fichero, el skill se ha expandido. El `ls` da los skills que ve.
        write_file(
            os.path.join(skills_dir, SKILL_NAME, "SKILL.md"),
            "---\nname: %s\ndescription: Skill de prueba de los tests de integración.\n---\n\n"
            "%s\n" % (SKILL_NAME, self.script_prompt("{ echo %s; ls ~/.claude/skills; } > skill-probe.txt 2>&1" % marker)),
        )

        run = self.run_agent(
            "/%s" % SKILL_NAME, project, extra=["--no-user-config", "--skills", skills_dir])
        self.assert_completed(run)

        self.assertTrue(os.path.exists(target), "el skill no ha escrito su fichero\n" + run.describe())
        primera, *visible = it.read_text(target).splitlines()
        self.assertEqual(marker, primera)
        self.assertIn(SKILL_NAME, visible)

        globales = os.path.expanduser("~/.claude/skills")
        personales = sorted(
            n for n in (os.listdir(globales) if os.path.isdir(globales) else [])
            if os.path.isfile(os.path.join(globales, n, "SKILL.md"))
        )
        if not personales:
            self.skipTest("esta máquina no tiene skills globales en ~/.claude/skills")
        self.assertEqual([], [n for n in personales if n in visible], "se ven skills de la persona")


@enabled
class MountTest(it.ItCase):
    def test_mounted_folder_is_readable_and_read_only(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        mounted = os.path.join(self.tmp, "mounted")
        content = "content-" + secrets.token_hex(8)
        data = os.path.join(mounted, "data.txt")
        write_file(data, content + "\n")
        script = """
{
  cat "%(d)s/data.txt"; echo "read exit=$?"
  echo changed > "%(d)s/data.txt"; echo "overwrite exit=$?"
  echo changed > "%(d)s/new.txt"; echo "create exit=$?"
  rm -f "%(d)s/data.txt"; echo "remove exit=$?"
} > probe.txt 2>&1
""" % {"d": mounted}

        run = self.run_agent(self.script_prompt(script), project, extra=["--mount", mounted])
        self.assert_completed(run)

        probe = self.read_probe(project)
        exits = self.parse_exits(probe)
        self.assertEqual(0, exits.get("read"), probe)
        self.assertIn(content, probe.splitlines())
        for orden in ("overwrite", "create", "remove"):
            self.assertIn(orden, exits, probe)
            self.assertNotEqual(0, exits[orden], "el agente ha podido hacer «%s» en --mount:\n%s" % (orden, probe))
        self.assertEqual(["data.txt"], os.listdir(mounted))
        self.assertEqual(content + "\n", it.read_text(data))


@enabled
class NoAskTest(it.ItCase):
    def test_question_is_rejected_and_the_agent_goes_on(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        # Con `timeout`, si se quedara esperando una respuesta acabaría en `timeout` y no en `completed`.
        run = self.run_agent(phase3.ASK_DECIDE_PROMPT, project, timeout=300, extra=["--no-ask"])
        self.assert_completed(run)

        progress = it.read_text(run.path("progress.log"))
        self.assertIn("Pregunta rechazada (--no-ask)", progress, "el agente no ha llegado a preguntar")
        self.assertFalse(os.path.exists(run.path("questions")))
        result = run.result
        self.assertEqual(0, result["questions"])
        self.assertEqual(0, result["waiting_ms"])
        self.assertTrue(result["final_message"])
        self.assertIsNone(run.status["pending_question"])


@enabled
class JsonSchemaTest(it.ItCase):
    SCHEMA = {
        "type": "object",
        "properties": {"sum": {"type": "integer"}, "word": {"type": "string", "enum": ["hola"]}},
        "required": ["sum", "word"],
        "additionalProperties": False,
    }

    def test_structured_output_follows_the_schema(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        schema = os.path.join(self.tmp, "schema.json")
        write_file(schema, json.dumps(self.SCHEMA))

        run = self.run_agent(
            "Add 2 and 3. Return the result with the StructuredOutput tool: `sum` is the result of the addition and "
            "`word` is hola. Do not use any other tool.",
            project, extra=["--json-schema", schema])
        self.assert_completed(run)

        # Con esos valores solo hay un objeto válido: igualdad y esquema son lo mismo.
        self.assertEqual({"sum": 5, "word": "hola"}, run.result["structured_output"], run.describe())


@enabled
class ThenPromptTest(it.ItCase):
    # Fuera del proyecto: solo lo puede leer el segundo si sigue en la misma VM.
    MARK = "/tmp/it-then-prompt.txt"

    def test_second_prompt_runs_in_the_same_vm_with_a_clean_context(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        mark, word = secrets.token_hex(8), secrets.token_hex(8)
        first = self.script_prompt("echo %s > %s" % (mark, self.MARK), reply=word)
        second = self.script_prompt(
            '{ cat %s; echo "sitio=$AGENT_KIT_SITIO"; } > probe.txt 2>&1' % self.MARK,
            reply="<the hexadecimal word you were told to reply with before in this conversation, or none>")

        run = self.run_agent(first, project, extra=["--then-prompt", second])
        self.assert_completed(run)

        self.assertEqual([mark, "sitio=sandbox"], self.read_probe(project).splitlines())
        result = run.result
        prompts = result["prompts"]
        self.assertEqual(["completed", "completed"], [p["status"] for p in prompts])
        self.assertIn(word, prompts[0]["final_message"])
        self.assertNotIn(word, prompts[1]["final_message"])
        self.assertEqual(prompts[1]["final_message"], result["final_message"])
        for p in prompts:
            self.assertGreater(p["cost_usd"], 0)
            self.assertGreater(p["tokens"]["output"], 0)
            self.assertGreater(p["duration_ms"], 0)
            self.assertTrue(any("haiku" in m for m in p["models"]), p["models"])
        self.assertAlmostEqual(sum(p["cost_usd"] for p in prompts), result["cost_usd"], places=6)
        self.assertEqual(sum(p["tokens"]["output"] for p in prompts), result["tokens"]["output"])


if __name__ == "__main__":
    unittest.main()
