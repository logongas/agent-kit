"""Tests de ejecutar-agente.sh e instalar-agente.sh:
python3 -m unittest discover -s agent-cloud/tests"""

import json
import os
import subprocess
import tempfile
import unittest

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")

# "claude" y "opencode": apuntan cómo se les ha llamado y contestan con el código $FALSO_CODIGO.
AGENTE_FALSO = """#!/usr/bin/env python3
import json, os, sys
config = os.environ.get("OPENCODE_CONFIG_CONTENT")
instrucciones = {}
for ruta in json.loads(config or "{}").get("instructions", []):
    with open(ruta, encoding="utf-8") as fichero:
        instrucciones[ruta] = fichero.read()
with open(os.environ["FALSO_LLAMADA"], "w", encoding="utf-8") as fichero:
    json.dump({"orden": os.path.basename(sys.argv[0]), "args": sys.argv[1:], "entrada": sys.stdin.read(),
               "entorno": dict(os.environ), "instrucciones": instrucciones}, fichero)
print("salida del agente")
print("error del agente", file=sys.stderr)
sys.exit(int(os.environ.get("FALSO_CODIGO", "0")))
"""

# "curl" apunta la URL y da como instalador uno que apunta sus argumentos.
CURL_FALSO = """#!/usr/bin/env bash
printf '%s\\n' "${@: -1}" >"$FALSO_LLAMADA"
printf 'printf "%%s\\\\n" "$*" >>"$FALSO_LLAMADA"\\n'
"""

SECRETOS = ("CLAUDE_CODE_OAUTH_TOKEN", "OPENCODE_API_KEY", "ANTHROPIC_API_KEY", "GH_TOKEN", "GITHUB_TOKEN")
PROMPT = "/do-plan-aplicar $(touch no) 'comillas'\n"


def escribir_orden(carpeta, nombre, texto):
    ruta = os.path.join(carpeta, nombre)
    with open(ruta, "w", encoding="utf-8") as fichero:
        fichero.write(texto)
    os.chmod(ruta, 0o755)


class Ejecutar(unittest.TestCase):
    def ejecutar(self, **variables):
        """Devuelve el resultado, la llamada al agente (None: no se ha llamado) y los ficheros."""
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = lambda nombre: os.path.join(carpeta, nombre)
            for nombre in ("claude", "opencode"):
                escribir_orden(carpeta, nombre, AGENTE_FALSO)
            os.mkdir(ruta("temporales"))
            with open(ruta("prompt"), "w", encoding="utf-8") as fichero:
                fichero.write(PROMPT)
            entorno = {"PATH": carpeta + os.pathsep + os.environ["PATH"],
                       "FALSO_LLAMADA": ruta("llamada"), "FICHERO_PROMPT": ruta("prompt"),
                       "FICHERO_RESULTADO": ruta("resultado"), "FICHERO_ERRORES": ruta("errores"),
                       "GITHUB_OUTPUT": ruta("salidas"), "RUNNER_TEMP": ruta("temporales"),
                       **{secreto: "s-" + secreto for secreto in SECRETOS}, **variables}
            resultado = subprocess.run(["bash", os.path.join(LIB, "ejecutar-agente.sh")],
                                       capture_output=True, text=True, env=entorno, timeout=60)

            def contenido(nombre):
                if not os.path.exists(ruta(nombre)):
                    return None
                with open(ruta(nombre), encoding="utf-8") as fichero:
                    return fichero.read()

            llamada = contenido("llamada")
            ficheros = {nombre: contenido(nombre) for nombre in ("resultado", "errores", "salidas")}
            return resultado, llamada and json.loads(llamada), ficheros

    def assertBien(self, resultado, ficheros, codigo=0):
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertEqual(ficheros, {"resultado": "salida del agente\n", "errores": "error del agente\n",
                                    "salidas": f"codigo={codigo}\n"})
        self.assertNotIn("del agente\n", resultado.stdout + resultado.stderr)

    def assertSecretos(self, llamada, *esperados):
        self.assertEqual([s for s in SECRETOS if s in llamada["entorno"]], list(esperados))

    def test_claude(self):
        for variables, modelo in (({}, "sonnet"), ({"AGENTE": "claude", "MODELO": "opus"}, "opus")):
            with self.subTest(variables=variables):
                resultado, llamada, ficheros = self.ejecutar(**variables)
                self.assertBien(resultado, ficheros)
                self.assertEqual(llamada["orden"], "claude")
                self.assertEqual(llamada["args"][:3], ["-p", "--model", modelo])
                self.assertIn("--append-system-prompt", llamada["args"])
                self.assertEqual(llamada["entrada"], PROMPT)
                self.assertSecretos(llamada, "CLAUDE_CODE_OAUTH_TOKEN")

    def test_opencode(self):
        resultado, llamada, ficheros = self.ejecutar(AGENTE="opencode", MODELO="opencode/big-pickle")
        self.assertBien(resultado, ficheros)
        self.assertEqual(llamada["orden"], "opencode")
        self.assertEqual(llamada["args"], ["run", "--standalone", "--auto", "--format", "json",
                                           "--model", "opencode/big-pickle"])
        self.assertEqual(llamada["entrada"], PROMPT)
        self.assertSecretos(llamada, "OPENCODE_API_KEY")

    def test_instrucciones_iguales_y_fuera_del_proyecto(self):
        _, claude, _ = self.ejecutar()
        _, opencode, _ = self.ejecutar(AGENTE="opencode", MODELO="opencode/big-pickle")
        (ruta, texto), = opencode["instrucciones"].items()
        self.assertIn("/temporales/", ruta)
        args = claude["args"]
        self.assertEqual(texto, args[args.index("--append-system-prompt") + 1] + "\n")

    def test_opencode_sin_clave(self):
        _, llamada, _ = self.ejecutar(AGENTE="opencode", MODELO="opencode/big-pickle", OPENCODE_API_KEY="")
        self.assertSecretos(llamada)

    def test_el_agente_falla(self):
        for variables in ({}, {"AGENTE": "opencode", "MODELO": "opencode/big-pickle"}):
            with self.subTest(variables=variables):
                resultado, _, ficheros = self.ejecutar(FALSO_CODIGO="3", **variables)
                self.assertBien(resultado, ficheros, codigo=3)

    def test_no_se_lanza(self):
        for variables in ({"AGENTE": "otro"}, {"AGENTE": "opencode"}, {"CLAUDE_CODE_OAUTH_TOKEN": ""}):
            with self.subTest(variables=variables):
                resultado, llamada, _ = self.ejecutar(**variables)
                self.assertNotEqual(resultado.returncode, 0)
                self.assertIsNone(llamada)


class Instalar(unittest.TestCase):
    def instalar(self, **variables):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = lambda nombre: os.path.join(carpeta, nombre)
            escribir_orden(carpeta, "curl", CURL_FALSO)
            entorno = {"PATH": carpeta + os.pathsep + os.environ["PATH"], "HOME": "/casa",
                       "FALSO_LLAMADA": ruta("llamada"), "GITHUB_PATH": ruta("rutas"), **variables}
            resultado = subprocess.run(["bash", os.path.join(LIB, "instalar-agente.sh")],
                                       capture_output=True, text=True, env=entorno, timeout=60)

            def lineas(nombre):
                if not os.path.exists(ruta(nombre)):
                    return []
                with open(ruta(nombre), encoding="utf-8") as fichero:
                    return fichero.read().splitlines()

            return resultado, lineas("llamada"), lineas("rutas")

    def test_solo_el_agente_pedido(self):
        casos = (({}, ["https://claude.ai/install.sh", ""], "/casa/.local/bin"),
                 ({"AGENTE": "opencode"}, ["https://opencode.ai/v2/install", "--no-modify-path"],
                  "/casa/.opencode/bin"))
        for variables, llamada, carpeta in casos:
            with self.subTest(variables=variables):
                resultado, leida, rutas = self.instalar(**variables)
                self.assertEqual(resultado.returncode, 0, resultado.stderr)
                self.assertEqual(leida, llamada)
                self.assertEqual(rutas, [carpeta])

    def test_agente_desconocido(self):
        resultado, llamada, rutas = self.instalar(AGENTE="otro")
        self.assertNotEqual(resultado.returncode, 0)
        self.assertEqual((llamada, rutas), ([], []))


if __name__ == "__main__":
    unittest.main()
