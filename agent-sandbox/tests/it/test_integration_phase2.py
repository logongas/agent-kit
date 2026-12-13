"""Tests de integración de la fase 2: `changes.patch`, `transcript.jsonl` y `result.json` de un `run` real.

Solo con `AGENT_SANDBOX_IT=1` (cada prueba cuesta unos céntimos y 15-90 s):

    AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it

Igual que en la fase 1: repositorios de juguete en una carpeta temporal, Haiku y un prompt corto que
pide un guion de bash concreto o una acción concreta; se verifica desde el host.
"""

import json
import os
import re
import shutil
import subprocess
import unittest

import itsupport as it

enabled = unittest.skipUnless(it.IT_ENABLED, it.SKIP_REASON)


def read_jsonl(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(linea) for linea in f if linea.strip()]


def files_in_tree(root):
    """{ruta relativa: contenido} de los ficheros bajo `root`, sin la carpeta `.git`."""
    contenido = {}
    for raiz, carpetas, ficheros in os.walk(root):
        carpetas[:] = [c for c in carpetas if c != ".git"]
        for nombre in ficheros:
            ruta = os.path.join(raiz, nombre)
            with open(ruta, "rb") as f:
                contenido[os.path.relpath(ruta, root)] = f.read()
    return contenido


@enabled
class ChangesPatchTest(it.ItCase):
    SCRIPT = """
echo changed > mod.txt
echo brand new > new.txt
rm old.txt
"""

    def test_patch_has_exactly_the_agent_changes(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"), {
            "mod.txt": "before\n", "old.txt": "to delete\n", "dirty.txt": "committed\n",
        })
        # Lo que la persona dejó sin commitear al empezar: un cambio versionado y un fichero nuevo.
        for nombre, texto in (("dirty.txt", "dirty before the run\n"), ("scratch.txt", "untracked before\n")):
            with open(os.path.join(project, nombre), "w", encoding="utf-8") as f:
                f.write(texto)
        # La foto inicial, tal como el proyecto estaba al empezar (con lo sin commitear, sin `.git`).
        inicial = os.path.join(self.tmp, "initial")
        shutil.copytree(project, inicial, ignore=shutil.ignore_patterns(".git"))
        estado = it.git_state(project)
        estado.pop("status")  # lo único que debe cambiar: los cambios del agente

        run = self.run_agent(self.script_prompt(self.SCRIPT), project)
        self.assert_completed(run)

        # El agente ha hecho lo pedido (si no, el resto no demuestra nada).
        self.assertEqual("changed\n", it.read_text(os.path.join(project, "mod.txt")))
        self.assertEqual("brand new\n", it.read_text(os.path.join(project, "new.txt")))
        self.assertFalse(os.path.exists(os.path.join(project, "old.txt")))

        patch = run.path("changes.patch")
        self.assertTrue(os.path.isfile(patch))
        texto = it.read_text(patch)
        tocados = sorted(re.findall(r"^diff --git a/(\S+) b/\S+$", texto, re.M))
        self.assertEqual(["mod.txt", "new.txt", "old.txt"], tocados, texto)
        self.assertNotIn("dirty", texto)
        self.assertNotIn("scratch", texto)
        self.assertEqual(3, run.result["files_changed"])

        # Se aplica sobre la foto inicial (git apply --check) y la deja igual que el proyecto al acabar.
        proc = subprocess.run(["git", "apply", "--check", patch], cwd=inicial, env=it.GIT_ENV,
                              capture_output=True, text=True)
        self.assertEqual(0, proc.returncode, proc.stderr)
        proc = subprocess.run(["git", "apply", patch], cwd=inicial, env=it.GIT_ENV, capture_output=True, text=True)
        self.assertEqual(0, proc.returncode, proc.stderr)
        self.assertEqual(files_in_tree(project), files_in_tree(inicial))

        # La foto no ha dejado nada en el git del proyecto, y los datos de git del resultado son los del inicio.
        despues = it.git_state(project)
        despues.pop("status")
        self.assertEqual(estado, despues)
        self.assertEqual(estado["head"], run.result["git_commit"])
        self.assertEqual("main", run.result["git_branch"])


@enabled
class SubagentTranscriptTest(it.ItCase):
    PROMPT = (
        "Use the Agent tool exactly once, with subagent_type 'Explore' and run_in_background false "
        "(run it in the foreground), to list the files in the project root. Wait until the subagent "
        "has finished and use its result: reply with just the names of the files it found, "
        "and do not use any other tool."
    )

    def test_subagent_is_in_the_transcript(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"), {"alpha.txt": "one\n", "beta.txt": "two\n"})

        run = self.run_agent(self.PROMPT, project)
        self.assert_completed(run)

        eventos = read_jsonl(run.path("transcript.jsonl"))
        self.assertTrue(eventos, "transcript.jsonl está vacío:\n" + run.describe())
        self.assertEqual(list(range(1, len(eventos) + 1)), [e["seq"] for e in eventos])
        tipos = [e["type"] for e in eventos]
        inicios = [e for e in eventos if e["type"] == "subagent_start"]
        finales = [e for e in eventos if e["type"] == "subagent_end"]
        self.assertEqual(1, len(inicios), tipos)
        self.assertEqual(1, len(finales), tipos)
        fuente = inicios[0]["source"]
        self.assertTrue(fuente.startswith("subagent:"), fuente)
        self.assertEqual(fuente, finales[0]["source"])
        propios = [e for e in eventos if e["source"] == fuente]
        # Entre el inicio y el final están los eventos del subagente (al menos su prompt y su respuesta).
        self.assertGreater(len(propios), 2, tipos)
        self.assertEqual("subagent_start", propios[0]["type"])
        self.assertEqual("subagent_end", propios[-1]["type"])
        self.assertLess(inicios[0]["seq"], finales[0]["seq"])
        # La sesión principal sigue ahí: lanzó la herramienta de subagentes y el agente respondió al final.
        principales = [e for e in eventos if e["source"] == "main"]
        self.assertTrue(any(e["type"] == "tool_call" for e in principales), tipos)
        self.assertTrue(any(e["type"] == "assistant_message" for e in principales), tipos)
        # El subagente se cuenta en result.json (y la herramienta que lo lanza, en tool_calls).
        self.assertEqual(1, run.result["subagents"])
        self.assertGreaterEqual(sum(run.result["tool_calls"].values()), 1)


if __name__ == "__main__":
    unittest.main()
