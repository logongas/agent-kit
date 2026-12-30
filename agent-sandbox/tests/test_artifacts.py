"""El `result.json` completo de una ejecución en un repositorio de verdad: la rama y los commits (execution.py con
project_git.py), en cualquier estado, con el sbx falso y repositorios de juguete."""

import io
import os
import shutil
import subprocess
import threading
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx
import test_result

from agent_sandbox import execution, project_git, runner

CLAUDE = test_result.CLAUDE
CAMPOS = test_result.CAMPOS
DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
SID = "54824df0-bb4b-484c-9e97-4069a172af7a"  # claude_subagentes: un Explore con un Bash y un Read
HAY_GIT = shutil.which("git") is not None


def conversacion(caso):
    """`{ruta relativa: texto}` de tests/data/<caso>/claude-projects, como lo devolvería el tar de la VM."""
    base = os.path.join(DATA, caso, "claude-projects")
    ficheros = {}
    for carpeta, _, nombres in os.walk(base):
        for nombre in nombres:
            ruta = os.path.join(carpeta, nombre)
            with open(ruta, encoding="utf-8") as f:
                ficheros[os.path.relpath(ruta, base)] = f.read()
    return ficheros


def git(cwd, *args):
    env = dict(os.environ, GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@t", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@t")
    return subprocess.run(["git", *args], cwd=cwd, env=env, capture_output=True, text=True, check=True).stdout.strip()


def escribir(base, nombre, texto):
    ruta = os.path.join(base, nombre)
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(texto)
    return ruta


class Base(test_result.RunBase):
    def setUp(self):
        super().setUp()
        self.fake.projects_tar(conversacion("claude_subagentes"))

    def repo(self):
        """El proyecto como repositorio git con a.txt y b.txt commiteados y un cambio sin commitear en b.txt."""
        git(self.proyecto, "init", "-q", "-b", "main")
        escribir(self.proyecto, "a.txt", "a\n")
        escribir(self.proyecto, "b.txt", "b\n")
        git(self.proyecto, "add", "-A")
        git(self.proyecto, "commit", "-q", "-m", "uno")
        escribir(self.proyecto, "b.txt", "b sin commitear\n")
        return git(self.proyecto, "rev-parse", "HEAD")

    def agente(self, **extra):
        """Un claude falso que cambia a.txt y crea nuevo.txt (lo que hace «el agente»)."""
        pasos = [{
            "tool": "Bash", "input": {"command": "x"}, "output": "ok",
            "writes": {os.path.join(self.proyecto, "a.txt"): "a cambiado\n", os.path.join(self.proyecto, "nuevo.txt"): "nuevo\n"},
        }]
        self.fake.claude(match=CLAUDE, steps=pasos, session_id=SID, result={"result": "Hecho."}, **extra)


@unittest.skipUnless(HAY_GIT, "hace falta git")
class ResultadoCompletoTest(Base):
    def test_ejecucion_en_un_repositorio(self):
        commit = self.repo()
        self.agente()
        self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual(list(r), CAMPOS)
        self.assertEqual((r["git_branch"], r["git_commit"]), ("main", commit))
        self.assertEqual(r["session_id"], SID)
        self.assertIsNone(r["error"])
        self.sin_vm()

    def test_la_rama_y_el_commit_se_leen_antes_de_crear_la_vm(self):
        self.repo()
        self.agente()
        vistos = []
        real = project_git.git_info

        def espiar(project):
            vistos.append(len(self.fake.calls("create")))
            return real(project)

        with unittest.mock.patch.object(project_git, "git_info", espiar):
            self.assertEqual(self.lanzar(), 0, self.stderr)
        self.assertEqual(vistos, [0])

    def test_una_carpeta_sin_git(self):
        self.agente()
        self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["git_branch"], r["git_commit"]), (None, None))

    def test_head_separado_no_tiene_rama(self):
        commit = self.repo()
        git(self.proyecto, "checkout", "-q", "--detach")
        self.agente()
        self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["git_branch"], r["git_commit"]), (None, commit))


@unittest.skipUnless(HAY_GIT, "hace falta git")
class GitRwTest(Base):
    """`git_commit_end` and `commits` of `result.json` (`--git rw`)."""

    def commit(self, subject):
        git(self.proyecto, "commit", "-q", "--allow-empty", "-m", subject)
        return git(self.proyecto, "rev-parse", "HEAD")

    def run_committing(self, subjects, *extra):
        """A run whose agent makes one commit per subject (the fake claude cannot run git by itself)."""
        self.agente()
        real_run = runner.Runner.run
        shas = []

        def run(this):
            outcome = real_run(this)
            shas.extend(self.commit(s) for s in subjects)
            return outcome

        with unittest.mock.patch.object(runner.Runner, "run", run):
            self.assertEqual(self.lanzar(*extra), 0, self.stderr)
        return shas

    def check(self, start, end, commits):
        r = self.resultado()
        self.assertEqual((r["git_commit"], r["git_commit_end"], r["commits"]), (start, end, commits))

    def test_rw_gives_the_final_commit_and_the_commits_in_order(self):
        start = self.repo()
        first, second = self.run_committing(["primero", "segundo: con \u00f1"], "--git", "rw")
        self.check(start, second, [{"sha": first, "subject": "primero"}, {"sha": second, "subject": "segundo: con \u00f1"}])

    def test_rw_without_commits(self):
        start = self.repo()
        self.run_committing([], "--git", "rw")
        self.check(start, start, [])

    def test_ro_gives_null_even_if_head_moved(self):
        start = self.repo()
        self.run_committing(["de la persona"])
        self.check(start, None, None)

    def test_rw_without_a_git_repository_gives_null(self):
        self.run_committing([], "--git", "rw")
        self.check(None, None, None)

    def test_signature_display_in_the_repository_config_runs_nothing(self):
        self.repo()
        mark = os.path.join(self.root, "executed")
        program = escribir(self.root, "gpg", "#!/bin/sh\ntouch %s\n" % mark)
        os.chmod(program, 0o755)
        git(self.proyecto, "config", "log.showSignature", "true")
        git(self.proyecto, "config", "gpg.program", program)
        tree = git(self.proyecto, "rev-parse", "HEAD^{tree}")
        start = git(self.proyecto, "rev-parse", "HEAD")
        signed = "tree %s\nparent %s\nauthor t <t@t> 0 +0000\ncommitter t <t@t> 0 +0000\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n x\n -----END PGP SIGNATURE-----\n\nfirmado\n" % (tree, start)
        sha = subprocess.run(
            ["git", "hash-object", "-t", "commit", "-w", "--stdin"], cwd=self.proyecto, input=signed,
            capture_output=True, text=True, check=True,
        ).stdout.strip()
        self.assertEqual(project_git.git_commits(self.proyecto, start, sha), [{"sha": sha, "subject": "firmado"}])
        self.assertFalse(os.path.exists(mark))


@unittest.skipUnless(HAY_GIT, "hace falta git")
class EnCualquierEstadoTest(Base):
    """La rama y el commit del principio salen con cualquier estado, y lo que hizo el agente se queda en el proyecto."""

    def comprobar(self, estado, codigo):
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), (estado, codigo))
        self.assertEqual((r["git_branch"], r["git_commit"]), ("main", self.commit))
        self.assertTrue(os.path.isfile(os.path.join(self.proyecto, "nuevo.txt")))
        self.sin_vm()

    def escribe_nuevo(self):
        return {os.path.join(self.proyecto, "nuevo.txt"): "nuevo\n"}

    def setUp(self):
        super().setUp()
        self.commit = self.repo()

    def test_failed(self):
        self.fake.claude(
            match=CLAUDE, session_id=SID, result={"subtype": "error_during_execution", "is_error": True, "result": "mal"},
            steps=[{"tool": "Bash", "input": {}, "output": "", "writes": self.escribe_nuevo()}],
        )
        self.assertEqual(self.lanzar(), 1)
        self.comprobar("failed", 1)

    def test_timeout_del_agente(self):
        self.fake.exec_script(match=CLAUDE, code=124, stdout=[], read_stdin=False, writes=self.escribe_nuevo())
        self.assertEqual(self.lanzar("--timeout", "30"), 3)
        self.comprobar("timeout", 3)

    def test_stopped(self):
        self.fake.claude(match=CLAUDE, session_id=SID, steps=[
            {"tool": "Bash", "input": {}, "output": "", "writes": self.escribe_nuevo()}, {"sleep": 30, "say": "tardo"},
        ])
        ex = execution.Execution(self.ctx(), terminal=io.StringIO(), runner_kwargs={"poll_s": 0.02})

        def parar():
            for _ in range(300):
                if os.path.exists(os.path.join(self.proyecto, "nuevo.txt")):
                    return ex.runner.request_stop("SIGINT")
                time.sleep(0.02)

        threading.Thread(target=parar, daemon=True).start()
        self.assertEqual(self.correr(ex), 4)
        self.comprobar("stopped", 4)

    def test_ctrl_c_sin_manejador(self):
        self.fake.claude(match=CLAUDE, session_id=SID, steps=[])
        ex = execution.Execution(self.ctx(), terminal=io.StringIO())

        def interrumpido(*a, **kw):
            escribir(self.proyecto, "nuevo.txt", "nuevo\n")  # «lo hizo el agente» antes de la interrupción
            raise KeyboardInterrupt

        with unittest.mock.patch.object(runner.Runner, "run", side_effect=interrumpido):
            self.assertEqual(self.correr(ex), 4)
        self.comprobar("stopped", 4)

    def test_infra_error_sin_vm(self):
        # La VM no llega a crearse: no hay gasto, pero sí rama y commit.
        self.fake.respond("policy allow", code=1, stderr="error: boom")
        self.assertEqual(self.lanzar(), 5)
        r = self.resultado()
        self.assertEqual((r["status"], r["git_branch"], r["git_commit"]), ("infra_error", "main", self.commit))

    def test_infra_error_con_excepcion_no_prevista(self):
        self.fake.claude(match=CLAUDE, session_id=SID, steps=[])

        def roto(*a, **kw):
            escribir(self.proyecto, "nuevo.txt", "nuevo\n")
            raise RuntimeError("raro")

        with unittest.mock.patch.object(runner.Runner, "run", side_effect=roto):
            self.assertEqual(self.lanzar(), 5)
        self.comprobar("infra_error", 5)


class TerminalTest(test_result.RunBase):
    """`run --terminal`: `result.json` lleva lo que no sale del `result`."""

    def ejecutar(self, **kw):
        nuevo = os.path.join(self.proyecto, "nuevo.txt")
        self.fake.projects_tar(test_result.TerminalTest.CONVERSACION_TERMINAL)
        self.fake.terminal_claude(writes={nuevo: "nuevo\n"}, **kw)
        ctx = self.ctx(terminal=True, prompt=None, prompt_source=None)
        ex = execution.Execution(ctx, terminal=io.StringIO())
        return self.correr(ex)

    def test_completed_con_campos_a_null(self):
        self.assertEqual(self.ejecutar(code=0), 0, self.stderr)
        r = self.resultado()
        self.assertEqual(list(r), CAMPOS)
        self.assertEqual((r["status"], r["terminal"], r["session_id"]), ("completed", True, "5a1c0de0"))
        for campo in ("structured_output", "cost_usd", "tokens", "models", "result_subtype"):
            self.assertIsNone(r[campo], campo)
        self.assertEqual((r["final_message"], r["turns"]), ("HOLA", 1))
        self.assertFalse(os.path.exists(self.res("prompt.md")))
        self.sin_vm()

    def test_failed_con_codigo_1_recoge_igual(self):
        self.assertEqual(self.ejecutar(code=1), 1, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["agent_exit_code"], r["terminal"]), ("failed", 1, True))
        self.assertIn("código 1", r["error"])
        self.assertEqual((r["final_message"], r["session_id"]), ("HOLA", "5a1c0de0"))
        self.sin_vm()


class FallosTest(Base):
    def test_si_result_json_no_se_puede_escribir_sale_con_5_y_borra_la_vm(self):
        self.fake.claude(match=CLAUDE, steps=[], session_id=SID)
        with unittest.mock.patch.object(test_result.result_mod, "write_result", side_effect=OSError("disco lleno")):
            self.assertEqual(self.lanzar(), 5)
        self.sin_vm()


if __name__ == "__main__":
    unittest.main()
