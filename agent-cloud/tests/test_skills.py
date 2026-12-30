"""Tests de instalar-skills.sh:
python3 -m unittest discover -s agent-cloud/tests"""

import json
import os
import shutil
import subprocess
import tempfile
import unittest

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")
GLOBALES = ["k-uno", "playwright-cli"]


def escribir(ruta, texto=""):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as fichero:
        fichero.write(texto)


class InstalarSkills(unittest.TestCase):
    """El script se copia a un kit de mentira, porque usa la copia de la que sale."""

    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.carpeta = os.path.realpath(temporal.name)
        self.kit = os.path.join(self.carpeta, "kit")
        self.proyecto = os.path.join(self.carpeta, "mi proyecto")
        self.casa = os.path.join(self.carpeta, "casa")
        self.destino = os.path.join(self.casa, ".claude", "skills")
        os.makedirs(self.proyecto)
        os.makedirs(self.casa)
        os.makedirs(os.path.join(self.kit, "agent-cloud", "lib"))
        shutil.copy(os.path.join(LIB, "instalar-skills.sh"), os.path.join(self.kit, "agent-cloud", "lib"))
        for skill in ("global/k-uno", "global/playwright-cli", "java/spring", "angular/ng", "angular/material"):
            escribir(os.path.join(self.kit, "skills", skill, "SKILL.md"))
        escribir(os.path.join(self.kit, "skills", "java", "AGENTS.md"))
        escribir(os.path.join(self.kit, "skills", "global", "playwright-cli.instalar.py"),
                 "print('instalador de playwright-cli')\n")
        git = ["git", "-C", self.kit, "-c", "user.name=x", "-c", "user.email=x@example.com",
               "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"]
        for orden in (["init", "-q"], ["commit", "-q", "--allow-empty", "-m", "kit"]):
            subprocess.run(git + orden, check=True, capture_output=True)

    def config(self, grupos):
        escribir(os.path.join(self.proyecto, "agents.config.json"),
                 json.dumps({"wiki": "w", "logongas/agent-kit": {"grupos": grupos}}))

    def instalar(self, con_proyecto=True):
        entorno = {"PATH": os.environ["PATH"], "HOME": self.casa}
        if con_proyecto:
            entorno["CARPETA_PROYECTO"] = self.proyecto
        return subprocess.run(["bash", os.path.join(self.kit, "agent-cloud", "lib", "instalar-skills.sh")],
                              capture_output=True, text=True, env=entorno, timeout=60)

    def assertInstala(self, resultado, skills, avisos=0):
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertEqual(sorted(os.listdir(self.destino)), sorted(skills))
        for skill in skills:
            self.assertTrue(os.path.isfile(os.path.join(self.destino, skill, "SKILL.md")), skill)
        self.assertIn("instalador de playwright-cli", resultado.stdout)
        self.assertEqual(resultado.stderr.count("::warning::"), avisos, resultado.stderr)

    def test_los_globales_y_los_de_los_grupos(self):
        self.config(["angular", "angular"])
        self.assertInstala(self.instalar(), GLOBALES + ["ng", "material"])
        self.assertEqual(os.listdir(self.proyecto), ["agents.config.json"])
        self.assertEqual(os.readlink(os.path.join(self.destino, "ng")),
                         os.path.join(self.kit, "skills", "angular", "ng"))

    def test_sin_grupos_solo_los_globales(self):
        self.assertInstala(self.instalar(con_proyecto=False), GLOBALES)
        self.assertInstala(self.instalar(), GLOBALES)
        escribir(os.path.join(self.proyecto, "agents.config.json"), '{"wiki": "w"}')
        self.assertInstala(self.instalar(), GLOBALES)

    def test_un_grupo_que_no_vale_avisa_y_sigue(self):
        self.config(["cobol", "global", "../skills/angular", "", "*", 7, "a\n::error::b", "java"])
        resultado = self.instalar()
        self.assertInstala(resultado, GLOBALES + ["spring"], avisos=7)
        self.assertNotIn("\n::error::", resultado.stderr)

    def test_un_config_que_no_vale_avisa_y_sigue(self):
        for texto in ("{", "[]", '{"logongas/agent-kit": []}', '{"logongas/agent-kit": ["java"]}',
                      '{"logongas/agent-kit": {"grupos": "java"}}'):
            with self.subTest(texto=texto):
                escribir(os.path.join(self.proyecto, "agents.config.json"), texto)
                self.assertInstala(self.instalar(), GLOBALES,
                                   avisos=0 if texto.endswith("[]}") else 1)

    def test_lo_que_necesita_un_skill_de_un_grupo(self):
        escribir(os.path.join(self.kit, "skills", "java", "spring.instalar.py"),
                 "print('instalador de spring')\nraise SystemExit(1)\n")
        self.config(["java"])
        resultado = self.instalar()
        self.assertInstala(resultado, GLOBALES + ["spring"], avisos=1)
        self.assertIn("instalador de spring", resultado.stdout)


if __name__ == "__main__":
    unittest.main()
