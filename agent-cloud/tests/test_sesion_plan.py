"""Tests de sesion-plan.sh, y del final de un plan con ejecutar-agente.sh y guardar-cambios.sh:
python3 -m unittest discover -s agent-cloud/tests"""

import json
import os
import subprocess
import tempfile
import time
import unittest

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")
PLANES = os.path.join(LIB, "..", "..", "skills", "global", "do-plan", "planes.py")
CARPETA = "agents_plans/20261230-101010-0-algo/"
PLAN = CARPETA + "tareas.md"
DEFINITIVO = CARPETA + "tareas.aplicado.json"
TEMPORAL = CARPETA + ".tareas.aplicado.json"

# "claude": hace la orden de bash de $FALSO_HACE.
CLAUDE_FALSO = """#!/usr/bin/env bash
cat >/dev/null
eval "$FALSO_HACE"
"""


class SesionPlan(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.raiz = temporal.name
        self.proyecto = self.ruta("proyecto")
        os.makedirs(os.path.join(self.proyecto, CARPETA))
        self.entorno = {**os.environ, "PATH": self.raiz + os.pathsep + os.environ["PATH"],
                        "AGENT_KIT_SITIO": "cloud", "PLANES": PLANES, "PLAN": PLAN,
                        "GITHUB_OUTPUT": self.ruta("salidas"), "FICHERO_PROMPT": self.ruta("prompt"),
                        **{f"GIT_{quien}_{dato}": "x" for quien in ("AUTHOR", "COMMITTER")
                           for dato in ("NAME", "EMAIL")}}
        self.escribir(PLAN, "# Plan\n\n- [✅] a\n")
        self.bash("git init --quiet -b issue_1_x")
        self.commit()

    def ruta(self, nombre):
        return os.path.join(self.raiz, nombre)

    def escribir(self, nombre, texto):
        with open(os.path.join(self.proyecto, nombre), "w", encoding="utf-8") as fichero:
            fichero.write(texto)

    def bash(self, orden):
        resultado = subprocess.run(["bash", "-euc", orden], cwd=self.proyecto, env=self.entorno,
                                   capture_output=True, text=True, timeout=60)
        self.assertEqual(resultado.returncode, 0, resultado.stdout + resultado.stderr)
        return resultado.stdout.strip()

    def script(self, nombre, *argumentos):
        return self.bash(" ".join(["bash", os.path.join(LIB, nombre), *argumentos]))

    def commit(self):
        """Commitea todo y lo toma como el punto de partida."""
        self.bash("git add -A; git commit --quiet --allow-empty -m x")
        self.entorno["SHA_BASE"] = self.bash("git rev-parse HEAD")

    def planes(self, *argumentos):
        self.bash('python3 -B "$PLANES" ' + " ".join(argumentos))

    def aplicar(self):
        self.planes("sesion-inicio", PLAN)
        self.planes("sesion-fin", PLAN, "--aplicado")

    def reparar(self):
        """El prompt de reparar, o None si no hay que hacerlo."""
        for nombre in ("salidas", "prompt"):
            if os.path.exists(self.ruta(nombre)):
                os.remove(self.ruta(nombre))
        self.script("sesion-plan.sh", "reparar")
        prompt = None
        if os.path.exists(self.ruta("prompt")):
            with open(self.ruta("prompt"), encoding="utf-8") as fichero:
                prompt = fichero.read()
        with open(self.ruta("salidas"), encoding="utf-8") as fichero:
            self.assertEqual(fichero.read(), "reparar=%s\n" % ("false" if prompt is None else "true"))
        return prompt

    def sesiones(self, nombre):
        with open(os.path.join(self.proyecto, nombre), encoding="utf-8") as fichero:
            return json.load(fichero)["sesiones"]

    def existe(self, nombre):
        return os.path.exists(os.path.join(self.proyecto, nombre))

    def agente(self, hace, segundos):
        """Lanza el agente con ese límite y devuelve lo que deja en GITHUB_OUTPUT."""
        with open(self.ruta("claude"), "w", encoding="utf-8") as fichero:
            fichero.write(CLAUDE_FALSO)
        os.chmod(self.ruta("claude"), 0o755)
        for nombre in ("prompt", "salidas"):
            with open(self.ruta(nombre), "w", encoding="utf-8"):
                pass
        self.entorno.update(FALSO_HACE=hace, LIMITE=str(int(time.time()) + segundos), ESPERA_CORTE="1",
                            CLAUDE_CODE_OAUTH_TOKEN="x", FICHERO_RESULTADO=self.ruta("resultado"),
                            FICHERO_ERRORES=self.ruta("errores"))
        self.script("ejecutar-agente.sh")
        with open(self.ruta("salidas"), encoding="utf-8") as fichero:
            return fichero.read()

    def guardar(self):
        """Guarda los cambios y devuelve los ficheros de la rama."""
        open(self.ruta("refs"), "w").close()
        self.entorno.update(RAMA="issue_1_x", FICHERO_REFS=self.ruta("refs"),
                            FICHERO_BUNDLE=self.ruta("bundle"))
        self.assertIn("Bundle creado", self.script("guardar-cambios.sh"))
        return self.bash("git ls-tree -r --name-only refs/claude/resultado").split()

    def test_repara_si_se_ha_aplicado_ahora(self):
        self.assertIsNone(self.reparar())
        self.aplicar()
        self.assertEqual(self.reparar(), f"/do-test-reparar {PLAN}\n")
        self.bash("git add -A; git commit --quiet -m x")  # También si el agente lo ha commiteado.
        self.assertEqual(self.reparar(), f"/do-test-reparar {PLAN}\n")

    def test_un_plan_aplicado_antes_solo_si_se_ha_vuelto_a_aplicar(self):
        self.aplicar()
        self.commit()
        self.escribir("otro.txt", "x")
        self.assertIsNone(self.reparar())
        self.aplicar()
        self.assertIsNotNone(self.reparar())

    def test_no_repara_si_quedan_tareas_ni_sin_plan(self):
        self.escribir(CARPETA + "tareas-001.md", "- [ ] b\n")
        self.aplicar()
        self.assertTrue(self.existe(TEMPORAL))
        self.assertIsNone(self.reparar())
        self.entorno["PLAN"] = ""
        self.assertIsNone(self.reparar())

    def test_no_repara_con_un_enlace(self):
        self.escribir("otro.json", "{}")
        os.symlink("../../otro.json", os.path.join(self.proyecto, DEFINITIVO))
        self.assertIsNone(self.reparar())

    def test_cerrar_no_toca_lo_que_no_es_suyo(self):
        self.script("sesion-plan.sh", "cerrar")
        self.planes("sesion-inicio", PLAN)
        self.commit()
        self.script("sesion-plan.sh", "cerrar")  # Abierta antes de empezar.
        self.assertIsNone(self.sesiones(TEMPORAL)[-1]["fin"])
        self.aplicar()
        self.script("sesion-plan.sh", "cerrar")  # Ya cerrada.
        self.assertFalse(self.existe(TEMPORAL))
        self.entorno["PLAN"] = ""
        self.script("sesion-plan.sh", "cerrar")

    def test_se_corta_al_agente_que_aplica(self):
        self.escribir(PLAN, "- [ ] a\n")
        self.commit()
        salidas = self.agente(f'python3 -B "$PLANES" sesion-inicio {PLAN}; echo x >hecho.txt; sleep 60', 2)
        self.assertEqual(salidas, "codigo=124\ncortado=true\n")
        self.assertIsNone(self.reparar())
        self.script("sesion-plan.sh", "cerrar")
        ficheros = self.guardar()
        self.assertIn("hecho.txt", ficheros)
        self.assertIn(TEMPORAL, ficheros)
        self.assertNotIn(DEFINITIVO, ficheros)
        (sesion,) = self.sesiones(TEMPORAL)
        self.assertEqual((sesion["tipo"], sesion["sitio"]), ("aplicar", "cloud"))
        self.assertIsNotNone(sesion["fin"])
        self.assertIsNone(sesion["modelos"])

    def test_se_corta_al_agente_que_repara(self):
        self.aplicar()
        self.assertIsNotNone(self.reparar())
        salidas = self.agente(f'python3 -B "$PLANES" sesion-inicio {PLAN} --tipo reparar; '
                              'echo x >arreglo.txt; sleep 60', 2)
        self.assertEqual(salidas, "codigo=124\ncortado=true\n")
        self.script("sesion-plan.sh", "cerrar")
        ficheros = self.guardar()
        self.assertIn("arreglo.txt", ficheros)
        self.assertIn(DEFINITIVO, ficheros)
        self.assertNotIn(TEMPORAL, ficheros)
        aplicar, reparar = self.sesiones(DEFINITIVO)
        self.assertEqual((aplicar["tipo"], reparar["tipo"]), ("aplicar", "reparar"))
        self.assertIsNotNone(reparar["fin"])
        self.assertEqual(reparar["tests"], "sin comprobar")

    def test_sin_tiempo_para_reparar_el_plan_sigue_aplicado(self):
        self.aplicar()
        self.assertEqual(self.agente("echo x >no.txt", 0), "codigo=124\ncortado=true\n")
        self.script("sesion-plan.sh", "cerrar")
        self.assertNotIn("no.txt", self.guardar())
        self.assertEqual([s["tipo"] for s in self.sesiones(DEFINITIVO)], ["aplicar"])


if __name__ == "__main__":
    unittest.main()
