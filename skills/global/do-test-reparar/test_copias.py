"""Tests de copias.sh, con repositorios de git temporales.

    python3 -m unittest discover -s skills/global/do-test-reparar
"""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

COPIAS = Path(__file__).resolve().parent / "copias.sh"


class CopiasTest(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.repo = Path(temporal.name, "repo")
        self.copia = Path(temporal.name, "copia")
        self.repo.mkdir()
        self.git("init", "-q")
        self.escribir(".gitignore", "*.log\n")
        self.escribir("commiteado.txt", "commit\n")
        self.escribir("con cambios.txt", "commit\n")
        self.escribir("borrado antes.txt", "commit\n")
        self.git("add", "-A")
        self.git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "inicio")
        # Lo que ya había sin commitear antes de reparar
        self.escribir("con cambios.txt", "del plan\n")
        self.escribir("carpeta/nuevo ñ.txt", "del plan\n")
        (self.repo / "borrado antes.txt").unlink()

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.repo, check=True, capture_output=True, text=True).stdout

    def escribir(self, ruta, texto):
        fichero = self.repo / ruta
        fichero.parent.mkdir(parents=True, exist_ok=True)
        fichero.write_text(texto, encoding="utf-8")

    def leer(self, ruta):
        return (self.repo / ruta).read_text(encoding="utf-8")

    def copias(self, orden, *args, copia=None):
        return subprocess.run(
            ["bash", str(COPIAS), orden, str(copia or self.copia), *args],
            cwd=self.repo, capture_output=True, encoding="utf-8",
        )

    def cambios(self):
        resultado = self.copias("cambios")
        self.assertEqual(0, resultado.returncode, resultado.stderr)
        return sorted(resultado.stdout.splitlines())

    def guardar(self):
        resultado = self.copias("guardar")
        self.assertEqual(0, resultado.returncode, resultado.stderr)

    def test_recien_guardada_no_hay_cambios_y_git_queda_igual(self):
        estado = self.git("status", "--porcelain")
        objetos = sorted(os.walk(self.repo / ".git" / "objects"))
        self.guardar()
        self.assertEqual([], self.cambios())
        self.assertEqual(estado, self.git("status", "--porcelain"))
        self.assertEqual(objetos, sorted(os.walk(self.repo / ".git" / "objects")))

    def test_deshace_sin_perder_lo_que_habia_sin_commitear(self):
        self.guardar()
        self.escribir("commiteado.txt", "reparado\n")
        self.escribir("con cambios.txt", "reparado\n")
        (self.repo / "carpeta/nuevo ñ.txt").unlink()
        (self.repo / "carpeta").rmdir()
        self.escribir("creado.txt", "reparado\n")
        self.assertEqual(
            ["A\tcreado.txt", "D\tcarpeta/nuevo ñ.txt", "M\tcommiteado.txt", "M\tcon cambios.txt"], self.cambios())
        antes = self.copia / "antes"
        self.assertEqual("del plan\n", (antes / "con cambios.txt").read_text(encoding="utf-8"))
        self.assertEqual("del plan\n", (antes / "carpeta/nuevo ñ.txt").read_text(encoding="utf-8"))

        resultado = self.copias("deshacer", "con cambios.txt", "carpeta/nuevo ñ.txt", "creado.txt")
        self.assertEqual(0, resultado.returncode, resultado.stderr)
        self.assertEqual("del plan\n", self.leer("con cambios.txt"))
        self.assertEqual("del plan\n", self.leer("carpeta/nuevo ñ.txt"))
        self.assertFalse((self.repo / "creado.txt").exists())
        self.assertEqual(["M\tcommiteado.txt"], self.cambios())

    def test_no_borra_un_fichero_que_ignora_git(self):
        self.escribir("datos.log", "de la persona\n")
        self.guardar()
        self.assertNotEqual(0, self.copias("deshacer", "datos.log").returncode)
        self.assertEqual("de la persona\n", self.leer("datos.log"))

    def test_no_guarda_dentro_del_repositorio_ni_encima_de_otra_copia(self):
        self.assertNotEqual(0, self.copias("guardar", copia=self.repo / "copia").returncode)
        self.guardar()
        self.assertNotEqual(0, self.copias("guardar").returncode)


if __name__ == "__main__":
    unittest.main()
