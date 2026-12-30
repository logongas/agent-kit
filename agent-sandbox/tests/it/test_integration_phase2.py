"""Tests de integración de la fase 2: lo que cambia el agente, los subagentes y `result.json` de un `run` real.

Solo con `AGENT_SANDBOX_IT=1` (cada prueba cuesta unos céntimos y 15-90 s):

    AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it

Igual que en la fase 1: repositorios de juguete en una carpeta temporal, Haiku y un prompt corto que
pide un guion de bash concreto o una acción concreta; se verifica desde el host.
"""

import os
import unittest

import itsupport as it

enabled = unittest.skipUnless(it.IT_ENABLED, it.SKIP_REASON)


@enabled
class AgentChangesTest(it.ItCase):
    SCRIPT = """
echo changed > mod.txt
echo brand new > new.txt
rm old.txt
"""

    def test_agent_changes_stay_and_the_rest_is_untouched(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"), {
            "mod.txt": "before\n", "old.txt": "to delete\n", "dirty.txt": "committed\n",
        })
        # Lo que la persona dejó sin commitear al empezar: un cambio versionado y un fichero nuevo.
        for nombre, texto in (("dirty.txt", "dirty before the run\n"), ("scratch.txt", "untracked before\n")):
            with open(os.path.join(project, nombre), "w", encoding="utf-8") as f:
                f.write(texto)
        estado = it.git_state(project)
        estado.pop("status")  # lo único que debe cambiar: los cambios del agente

        run = self.run_agent(self.script_prompt(self.SCRIPT), project)
        self.assert_completed(run)

        # Los cambios del agente se quedan en el proyecto, junto a lo que había sin commitear.
        self.assertEqual("changed\n", it.read_text(os.path.join(project, "mod.txt")))
        self.assertEqual("brand new\n", it.read_text(os.path.join(project, "new.txt")))
        self.assertFalse(os.path.exists(os.path.join(project, "old.txt")))

        self.assertEqual("dirty before the run\n", it.read_text(os.path.join(project, "dirty.txt")))
        self.assertEqual("untracked before\n", it.read_text(os.path.join(project, "scratch.txt")))

        # El git del proyecto sigue igual, y los datos de git del resultado son los del inicio.
        despues = it.git_state(project)
        despues.pop("status")
        self.assertEqual(estado, despues)
        self.assertEqual(estado["head"], run.result["git_commit"])
        self.assertEqual("main", run.result["git_branch"])


@enabled
class SubagentTest(it.ItCase):
    PROMPT = (
        "Use the Agent tool exactly once, with subagent_type 'Explore' and run_in_background false "
        "(run it in the foreground), to list the files in the project root. Wait until the subagent "
        "has finished and use its result: reply with just the names of the files it found, "
        "and do not use any other tool."
    )

    def test_subagent_is_in_the_progress(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"), {"alpha.txt": "one\n", "beta.txt": "two\n"})

        run = self.run_agent(self.PROMPT, project)
        self.assert_completed(run)

        # La sesión principal lo lanza y el progreso enseña lo que hace él, con su nombre.
        self.assertRegex(run.progress, r"\[main\] (Agent|Task)\b")
        self.assertRegex(run.progress, r"\[Explore [^\]]+\] ")
        for nombre in ("alpha.txt", "beta.txt"):
            self.assertIn(nombre, run.result["final_message"])


if __name__ == "__main__":
    unittest.main()
