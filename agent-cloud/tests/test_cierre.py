"""Tests de cerrar-issue.sh y de lo que comentario-gasto.sh dice del cierre:
python3 -m unittest discover -s agent-cloud/tests"""

import os
import subprocess
import tempfile
import unittest

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")

# "gh" apunta sus argumentos en $FALSO_GH y acaba con $FALSO_CODIGO.
GH_FALSO = """#!/usr/bin/env bash
printf '%s\\n' "$*" >>"$FALSO_GH"
exit "$FALSO_CODIGO"
"""

TODO_BIEN = {
    "RESULTADO_TRABAJAR": "success", "RESULTADO_SUBIR": "success",
    "RESULTADO_COMPROBAR": "success", "RESULTADO_PAGES": "success",
    "ESTADO_PLAN": "sin-plan", "NUMERO_ISSUE": "7", "GITHUB_REPOSITORY": "dueño/repo",
}
CIERRE = "issue close 7 --repo dueño/repo"


class Cerrar(unittest.TestCase):
    def cerrar(self, codigo_gh=0, **cambios):
        """Lanza el script con todo bien salvo los cambios (None: sin la variable)."""
        with tempfile.TemporaryDirectory() as carpeta:
            with open(os.path.join(carpeta, "gh"), "w", encoding="utf-8") as fichero:
                fichero.write(GH_FALSO)
            os.chmod(os.path.join(carpeta, "gh"), 0o755)
            llamadas = os.path.join(carpeta, "llamadas")
            entorno = {**os.environ, **TODO_BIEN, **cambios,
                       "PATH": carpeta + os.pathsep + os.environ["PATH"],
                       "FALSO_GH": llamadas, "FALSO_CODIGO": str(codigo_gh)}
            resultado = subprocess.run(
                ["bash", os.path.join(LIB, "cerrar-issue.sh")], capture_output=True, text=True,
                env={k: v for k, v in entorno.items() if v is not None}, timeout=60)
            if not os.path.exists(llamadas):
                return resultado, []
            with open(llamadas, encoding="utf-8") as fichero:
                return resultado, fichero.read().splitlines()

    def assertCierra(self, **cambios):
        resultado, llamadas = self.cerrar(**cambios)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertEqual(llamadas, [CIERRE])

    def assertAbierto(self, motivo, **cambios):
        resultado, llamadas = self.cerrar(**cambios)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertEqual(llamadas, [])
        self.assertIn("El issue se deja abierto: " + motivo, resultado.stdout)

    def test_sin_plan(self):
        self.assertCierra()

    def test_plan_completo(self):
        self.assertCierra(ESTADO_PLAN="completo")

    def test_sin_informe_pages_no_se_ejecuta(self):
        self.assertCierra(RESULTADO_PAGES="skipped")

    def test_plan_incompleto(self):
        self.assertAbierto("quedan tareas", ESTADO_PLAN="incompleto")

    def test_plan_desconocido(self):
        for estado in ("", None, "otra-cosa"):
            with self.subTest(estado=estado):
                self.assertAbierto("no se conoce el estado del plan", ESTADO_PLAN=estado)

    def test_un_job_no_acaba_bien(self):
        for job in ("TRABAJAR", "SUBIR", "COMPROBAR", "PAGES"):
            for resultado in ("failure", "cancelled", "skipped", "", None):
                if job == "PAGES" and resultado == "skipped":
                    continue
                with self.subTest(job=job, resultado=resultado):
                    self.assertAbierto(job.lower() + " no ha acabado bien",
                                       **{"RESULTADO_" + job: resultado})

    def test_gh_falla(self):
        resultado, llamadas = self.cerrar(codigo_gh=1)
        self.assertNotEqual(resultado.returncode, 0)
        self.assertEqual(llamadas, [CIERRE])

    def test_sin_issue_o_repositorio(self):
        for variable in ("NUMERO_ISSUE", "GITHUB_REPOSITORY"):
            with self.subTest(variable=variable):
                resultado, llamadas = self.cerrar(**{variable: ""})
                self.assertNotEqual(resultado.returncode, 0)
                self.assertEqual(llamadas, [])


class Comentario(unittest.TestCase):
    def comentario(self, estado):
        entorno = {**os.environ, "GITHUB_SERVER_URL": "https://github.com",
                   "GITHUB_REPOSITORY": "dueño/repo", "GITHUB_RUN_ID": "1", "ESTADO_PLAN": estado}
        resultado = subprocess.run(
            ["bash", os.path.join(LIB, "comentario-gasto.sh")], env=entorno,
            capture_output=True, text=True, timeout=60)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        return resultado.stdout

    def test_dice_que_se_deja_abierto_por_tareas_sin_hacer(self):
        self.assertIn("El issue se deja abierto: quedan tareas", self.comentario("incompleto"))

    def test_en_los_demas_casos_no_lo_dice(self):
        for estado in ("sin-plan", "completo", ""):
            with self.subTest(estado=estado):
                self.assertNotIn("deja abierto", self.comentario(estado))


if __name__ == "__main__":
    unittest.main()
