"""Tests de guardar-resultado.py, con repositorios de git temporales:
python3 -m unittest discover -s agent-cloud/tests"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")
PLANES = os.path.join(LIB, "..", "..", "skills", "global", "do-plan", "planes.py")
CARPETA = "agents_plans/20261230-101010-0-algo/"
PLAN = CARPETA + "tareas.md"
DEFINITIVO = CARPETA + "tareas.aplicado.json"
TEMPORAL = CARPETA + ".tareas.aplicado.json"
MODELO = "claude-sonnet-5-6"

# "git" apunta la orden y si lleva credenciales. Antes de cada push lanza $FALSO_ANTES, si existe.
GIT_FALSO = """#!/usr/bin/env bash
printf '%s %s\\n' "$1" "${{GIT_CONFIG_COUNT:-sin}}" >>"$FALSO_ORDENES"
if [[ $1 == push && -f $FALSO_ANTES ]]; then
  env -u GIT_DIR -u GIT_INDEX_FILE bash "$FALSO_ANTES" >&2 || exit 1
fi
exec {git} "$@"
"""


def uso(coste=0.5):
    return {"costUSD": coste, "inputTokens": 1, "outputTokens": 2, "cacheReadInputTokens": 3,
            "cacheCreationInputTokens": 4}


class Guardar(unittest.TestCase):
    """origin/ es GitHub y proyecto/, el clon en el que trabaja el agente."""

    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.raiz = temporal.name
        self.proyecto = self.ruta("proyecto")
        self.entorno = {**os.environ, "HOME": self.raiz, "PLANES": PLANES, "AGENT_KIT_SITIO": "cloud",
                        **{f"GIT_{quien}_{dato}": "x" for quien in ("AUTHOR", "COMMITTER")
                           for dato in ("NAME", "EMAIL")}}
        self.bash("git init -q --bare -b master origin; git clone -q origin proyecto 2>&1; "
                  "git -C proyecto checkout -q -b issue_1_x", self.raiz)
        self.escribir(PLAN, "# Plan\n\n- [✅] a\n")
        self.escribir("app.txt", "x")
        self.base = self.commit()
        os.makedirs(self.ruta("gasto"))
        os.makedirs(self.ruta("bin"))
        with open(self.ruta("bin/git"), "w", encoding="utf-8") as fichero:
            fichero.write(GIT_FALSO.format(git=shutil.which("git")))
        os.chmod(self.ruta("bin/git"), 0o755)

    def ruta(self, nombre):
        return os.path.join(self.raiz, nombre)

    def escribir(self, nombre, texto, carpeta="proyecto"):
        ruta = os.path.join(self.raiz, carpeta, nombre)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as fichero:
            fichero.write(texto)

    def bash(self, orden, carpeta=None):
        resultado = subprocess.run(["bash", "-euc", orden], cwd=carpeta or self.proyecto, env=self.entorno,
                                   capture_output=True, text=True, timeout=60)
        self.assertEqual(resultado.returncode, 0, resultado.stdout + resultado.stderr)
        return resultado.stdout.strip()

    def commit(self):
        """Commitea y sube todo, y devuelve el commit."""
        self.bash("git add -A; git commit -q --allow-empty -m x; git push -q origin issue_1_x 2>&1")
        return self.bash("git rev-parse HEAD")

    def sesion(self, tipo="aplicar", fin="--aplicado", sitio="cloud"):
        self.bash(f'export AGENT_KIT_SITIO={sitio}; python3 -B "$PLANES" sesion-inicio {PLAN} --tipo {tipo}; '
                  f'python3 -B "$PLANES" sesion-fin {PLAN} {fin}')

    def envejecer(self, nombre):
        """Cambia la hora de las sesiones: dos de los tests pueden abrirse en el mismo segundo."""
        self.bash(f"sed -i 's/\"inicio\": \"2/\"inicio\": \"1/' {nombre}")

    def gasto(self, nombre="gasto.json", **datos):
        self.escribir(nombre, json.dumps(datos or {"is_error": False, "modelUsage": {MODELO: uso()}}), "gasto")

    def lanzar(self, codigo=0, **variables):
        # Desde una carpeta con un json.py que no se puede importar: nada de ella se ejecuta.
        self.escribir("json.py", "raise SystemExit('no')", "otra")
        entorno = {**self.entorno, "PATH": self.ruta("bin") + os.pathsep + os.environ["PATH"],
                   "FALSO_ORDENES": self.ruta("ordenes"), "FALSO_ANTES": self.ruta("antes.sh"),
                   "PLAN": PLAN, "RAMA": "issue_1_x", "SHA_BASE": self.base,
                   "CARPETA_GASTO": self.ruta("gasto"), "SOLO_MD": "false", "COMPILAR": "bien",
                   "TESTS": "bien", "TESTS_LENTOS": "no implementada", "ARRANCAR": "bien",
                   "RESPONDE": "bien", "E2E": "bien",
                   "GITHUB_SERVER_URL": self.raiz, "GITHUB_REPOSITORY": "origin", "GH_TOKEN": "secreto",
                   **variables}
        resultado = subprocess.run([sys.executable, "-I", os.path.join(LIB, "guardar-resultado.py")],
                                   cwd=self.ruta("otra"), env=entorno, capture_output=True, text=True, timeout=60)
        salida = resultado.stdout + resultado.stderr
        self.assertEqual(resultado.returncode, codigo, salida)
        self.assertNotIn("Traceback", salida)
        self.assertNotIn("secreto", salida)
        if codigo:
            self.assertEqual(resultado.stdout.count("::error::No se ha guardado"), 1)
        return salida

    def origin(self, orden):
        return self.bash("git -C origin " + orden, self.raiz)

    def punta(self):
        return self.origin("rev-parse issue_1_x")

    def json(self, nombre):
        return json.loads(self.origin(f"show issue_1_x:{nombre}"))

    def test_gasto_y_tests_en_sus_sesiones(self):
        self.sesion()
        self.sesion("reparar", "--aplicado --tests fallan")
        antes = self.commit()
        self.gasto()
        self.gasto("gasto-reparar.json", modelUsage={MODELO: uso(0.25)})
        self.lanzar()
        aplicar, reparar = self.json(DEFINITIVO)["sesiones"]
        self.assertEqual(aplicar["modelos"], {MODELO: {"entrada": 1, "salida": 2, "cache_leida": 3,
                                                       "cache_escrita": 4, "coste": 0.5}})
        self.assertEqual(aplicar["total"], {"tokens": 10, "coste": 0.5})
        self.assertNotIn("tests", aplicar)
        self.assertEqual((reparar["total"]["coste"], reparar["tests"]), (0.25, "pasan"))
        # Un commit más, con solo ese fichero.
        self.assertEqual(self.origin("rev-parse issue_1_x^"), antes)
        self.assertEqual(self.origin("diff --name-only issue_1_x^ issue_1_x"), DEFINITIVO)
        self.assertEqual(self.origin("log -1 --format=%an issue_1_x"), "github-actions[bot]")
        # Las credenciales, solo para hablar con GitHub.
        with open(self.ruta("ordenes"), encoding="utf-8") as fichero:
            ordenes = {tuple(linea.split()) for linea in fichero}
        self.assertEqual({o for o, credenciales in ordenes if credenciales == "1"}, {"fetch", "push"})
        # Al relanzar el job no hay nada nuevo.
        punta = self.punta()
        self.lanzar()
        self.assertEqual(self.punta(), punta)

    def test_plan_parado(self):
        self.escribir(PLAN, "- [❌] a\n")
        self.sesion(fin="")
        self.commit()
        self.gasto()
        self.lanzar(TESTS="mal")
        (sesion,) = self.json(TEMPORAL)["sesiones"]
        self.assertEqual(sesion["total"]["coste"], 0.5)
        self.assertNotIn("tests", sesion)

    def test_un_gasto_que_no_se_conoce_es_null(self):
        self.sesion()
        self.sesion("reparar", "--aplicado --tests pasan")
        self.commit()
        self.gasto(modelUsage={MODELO: uso()}, incompleto=True)
        self.lanzar(TESTS="mal")
        for sesion in self.json(DEFINITIVO)["sesiones"]:
            self.assertIsNone(sesion["modelos"])
            self.assertIsNone(sesion["total"])
        self.assertEqual(sesion["tests"], "fallan")

    def test_no_toca_las_sesiones_de_antes(self):
        for sitio in ("local", "cloud"):
            self.sesion(sitio=sitio)
            self.base = self.commit()
            self.escribir("app.txt", sitio)
            punta = self.commit()
            self.gasto()
            self.assertIn("ninguna sesión de aplicar de esta ejecución", self.lanzar())
            self.assertEqual(self.punta(), punta)

    def test_plan_que_se_vuelve_a_aplicar(self):
        self.sesion()
        self.envejecer(DEFINITIVO)
        self.base = self.commit()
        self.sesion()
        self.commit()
        self.gasto()
        self.lanzar()
        vieja, nueva = self.json(DEFINITIVO)["sesiones"]
        self.assertIsNone(vieja["modelos"])
        self.assertEqual(nueva["total"]["coste"], 0.5)

    def test_la_rama_avanza_durante_el_push(self):
        self.sesion()
        self.commit()
        self.gasto()
        # Otro sube a la vez un commit que cambia también el JSON.
        self.bash("git clone -q -b issue_1_x origin otro", self.raiz)
        self.escribir("../antes.sh", 'rm "$FALSO_ANTES"; cd %s; echo otro >app.txt; '
                      "sed -i 's/\"duracion\": 0$/\"duracion\": 7/' %s; git commit -qam otro; "
                      "git push -q origin issue_1_x" % (self.ruta("otro"), DEFINITIVO))
        self.assertIn("La rama se ha movido", self.lanzar())
        self.assertEqual(self.origin("log --format=%s -2 issue_1_x").split("\n"),
                         ["chore: Guardar el gasto y los tests del plan", "otro"])
        self.assertEqual(self.origin("show issue_1_x:app.txt"), "otro")
        datos = self.json(DEFINITIVO)
        self.assertEqual((datos["duracion"], datos["sesiones"][0]["total"]["coste"]), (7, 0.5))

    def test_push_que_falla(self):
        self.sesion()
        punta = self.commit()
        self.gasto()
        self.escribir("../antes.sh", "echo rechazado; exit 1")
        self.assertIn("no se ha podido hacer push: rechazado", self.lanzar(1))
        self.assertEqual(self.punta(), punta)

    def test_enlaces_y_rutas_de_fuera(self):
        self.gasto()
        self.sesion()
        real = self.bash(f"cat {DEFINITIVO}")
        self.escribir("fuera/robado.json", real)
        self.bash(f"rm {DEFINITIVO}; ln -s ../../fuera/robado.json {DEFINITIVO}")
        punta = self.commit()
        self.assertIn(DEFINITIVO + " no es un fichero normal", self.lanzar(1))
        # Una carpeta que es un enlace.
        self.bash(f"rm {DEFINITIVO}; mv agents_plans fuera/planes; ln -s fuera/planes agents_plans")
        self.escribir(DEFINITIVO, real)
        punta = self.commit()
        self.assertIn("agents_plans no es una carpeta", self.lanzar(1))
        for plan in ("fuera/planes/" + PLAN.split("/", 1)[1], "/" + PLAN, "agents_plans/../fuera/a.md",
                     "../a.md", "agents_plans2/a.md"):
            with self.subTest(plan=plan):
                self.assertIn("no está en la carpeta de planes", self.lanzar(1, PLAN=plan))
        self.assertEqual(self.punta(), punta)

    def test_la_carpeta_de_planes_del_proyecto(self):
        self.escribir("agents.config.json", '{"planes": "/docs/planes/"}')
        self.bash("mkdir -p docs; mv agents_plans docs/planes")
        self.base = self.commit()
        self.assertIn("la carpeta de planes, docs/planes", self.lanzar(1))
        plan = PLAN.replace("agents_plans", "docs/planes")
        self.bash(f'python3 -B "$PLANES" sesion-inicio {plan}')  # Tampoco importa que siga abierta.
        self.commit()
        self.gasto()
        self.lanzar(PLAN=plan)
        (sesion,) = self.json(TEMPORAL.replace("agents_plans", "docs/planes"))["sesiones"]
        self.assertEqual(sesion["total"]["coste"], 0.5)

    def test_json_raros(self):
        self.gasto()
        rara = '{"tipo": "aplicar", "sitio": "cloud", "inicio": %s}'
        for texto in ("", "[]", '{"sesiones": 1}', '{"sesiones": [1]}', "[" * 100000, "\udcff",
                      '{"sesiones": [%s]}' % (rara % '"\\ud800"')):
            with self.subTest(texto=texto[:60]):
                with open(os.path.join(self.proyecto, DEFINITIVO), "w", encoding="utf-8",
                          errors="surrogateescape") as fichero:
                    fichero.write(texto)
                punta = self.commit()
                self.lanzar(1)
                self.assertEqual(self.punta(), punta)
        # Una hora que no lo es no estorba.
        self.escribir(DEFINITIVO, '{"sesiones": [%s], "otra": "::error::x"}' % (rara % "[1]"))
        self.commit()
        self.lanzar()
        self.assertEqual(self.json(DEFINITIVO)["sesiones"][0]["total"]["coste"], 0.5)

    def test_gasto_raro(self):
        self.sesion()
        punta = self.commit()
        for modelos in ({MODELO: 1}, {MODELO: {"costUSD": -1}}, {MODELO: {"inputTokens": "x"}}):
            with self.subTest(modelos=modelos):
                self.gasto(modelUsage=modelos)
                self.lanzar(1)
        self.assertEqual(self.punta(), punta)

    def test_sin_plan_en_la_rama(self):
        self.bash(f"git rm -q -r {CARPETA}")
        self.commit()
        self.assertIn("No hay nada que guardar", self.lanzar())

    def test_valor_de_los_tests(self):
        self.sesion()
        self.sesion("reparar", "--aplicado")
        self.commit()
        nada = {"TESTS": "no implementada", "TESTS_LENTOS": "no implementada", "E2E": "no implementada"}
        pasos = ("COMPILAR", "TESTS", "TESTS_LENTOS", "ARRANCAR", "RESPONDE", "E2E")
        for variables, esperado in [
                ({**dict.fromkeys(pasos, ""), "SOLO_MD": "true"}, "no hacen falta"),
                *(({paso: "mal"}, "fallan") for paso in pasos),
                ({**dict.fromkeys(pasos, "no ejecutado"), "COMPILAR": "mal"}, "fallan"),
                ({**nada, "TESTS_LENTOS": "bien"}, "pasan"),
                (nada, "sin comprobar"),
                # El job falla antes de probar nada, o no llega a dar sus salidas.
                (dict.fromkeys(pasos, "no ejecutado"), "sin comprobar"),
                (dict.fromkeys(pasos, ""), "sin comprobar")]:
            with self.subTest(variables=variables):
                self.lanzar(**variables)
                self.assertEqual(self.json(DEFINITIVO)["sesiones"][1]["tests"], esperado)


if __name__ == "__main__":
    unittest.main()
