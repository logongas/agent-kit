"""Tests de guardar-cambios.sh y subir-cambios.sh:
python3 -m unittest discover -s agent-cloud/tests"""

import os
import subprocess
import tempfile
import unittest

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")


class Cambios(unittest.TestCase):
    """Un origin con la rama "trabajo", el clon en el que trabaja el agente y el clon que sube."""

    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.carpeta = temporal.name
        self.entorno = {"PATH": os.environ["PATH"], "HOME": self.carpeta, "GIT_CONFIG_NOSYSTEM": "1",
                        "GIT_AUTHOR_NAME": "a", "GIT_AUTHOR_EMAIL": "a@example.com",
                        "GIT_COMMITTER_NAME": "a", "GIT_COMMITTER_EMAIL": "a@example.com"}
        self.git(".", "init", "-q", "--bare", "origin")
        self.git(".", "clone", "-q", "origin", "agente")
        self.commitear("agente", "base", "base")
        self.git("agente", "push", "-q", "origin", "HEAD:refs/heads/trabajo")
        self.git("agente", "checkout", "-q", "-B", "trabajo")
        self.git(".", "clone", "-q", "-b", "trabajo", "origin", "subir")
        self.base = self.git("agente", "rev-parse", "HEAD")

    def ruta(self, nombre):
        return os.path.join(self.carpeta, nombre)

    def git(self, repo, *args):
        return subprocess.run(["git", "-C", self.ruta(repo), *args], capture_output=True, text=True,
                              env=self.entorno, check=True).stdout.strip()

    def commitear(self, repo, fichero, texto):
        with open(self.ruta(os.path.join(repo, fichero)), "w", encoding="utf-8") as f:
            f.write(texto)
        self.git(repo, "add", fichero)
        self.git(repo, "commit", "-qm", texto)

    def lanzar(self, script, repo):
        with open(self.ruta("refs"), "w", encoding="utf-8") as f:
            f.write(self.base + "\n")
        entorno = {**self.entorno, "RAMA": "trabajo", "SHA_BASE": self.base, "FICHERO_REFS": self.ruta("refs"),
                   "FICHERO_BUNDLE": self.ruta("bundle"), "GITHUB_OUTPUT": self.ruta("salidas")}
        resultado = subprocess.run(["bash", os.path.join(LIB, script)], cwd=self.ruta(repo),
                                   capture_output=True, text=True, env=entorno, timeout=60)
        self.assertNotIn("Claude", resultado.stdout + resultado.stderr)
        return resultado

    def test_commit_de_lo_pendiente_y_subida(self):
        with open(self.ruta("agente/pendiente"), "w", encoding="utf-8") as f:
            f.write("x")
        self.assertEqual(self.lanzar("guardar-cambios.sh", "agente").returncode, 0)
        self.assertEqual(self.lanzar("subir-cambios.sh", "subir").returncode, 0)
        self.assertEqual(self.git("origin", "log", "-1", "--format=%s", "trabajo"),
                         "chore: Cambios del agente que quedaban sin commitear")

    def test_sin_cambios(self):
        resultado = self.lanzar("guardar-cambios.sh", "agente")
        self.assertIn("El agente no ha dejado commits nuevos", resultado.stdout)

    def test_conflicto(self):
        self.commitear("agente", "base", "del agente")
        self.lanzar("guardar-cambios.sh", "agente")
        self.commitear("subir", "base", "de otro")
        self.git("subir", "push", "-q", "origin", "trabajo")
        resultado = self.lanzar("subir-cambios.sh", "subir")
        self.assertEqual(resultado.returncode, 1)
        self.assertIn("entre los commits del agente", resultado.stdout)


if __name__ == "__main__":
    unittest.main()
