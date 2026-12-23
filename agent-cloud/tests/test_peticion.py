"""Tests de leer-peticion.sh:
python3 -m unittest discover -s agent-cloud/tests"""

import json
import os
import subprocess
import tempfile
import unittest

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")

# "gh" contesta que la rama se llama como $FALSO_RAMA.
GH_FALSO = """#!/usr/bin/env bash
printf '%s\\n' "$FALSO_RAMA"
"""

SIN_RESPUESTA = "_No response_"


def cuerpo(rama="feature/x", agente=None, modelo=None, prompt="Haz algo"):
    """El texto del issue tal como lo deja el formulario (None: sin ese campo)."""
    campos = (("Rama", rama), ("Agente", agente), ("Modelo", modelo), ("Prompt", prompt))
    return "\n\n".join(f"### {titulo}\n\n{valor}" for titulo, valor in campos if valor is not None)


class Leer(unittest.TestCase):
    def leer(self, texto, rama="feature/x", **variables):
        """Devuelve el resultado, las salidas, el prompt y el motivo (None: sin fichero)."""
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = lambda nombre: os.path.join(carpeta, nombre)
            with open(ruta("gh"), "w", encoding="utf-8") as fichero:
                fichero.write(GH_FALSO)
            os.chmod(ruta("gh"), 0o755)
            with open(ruta("evento"), "w", encoding="utf-8") as fichero:
                json.dump({"issue": {"body": texto}}, fichero)
            entorno = {**os.environ, "PATH": carpeta + os.pathsep + os.environ["PATH"],
                       "FALSO_RAMA": rama, "GITHUB_EVENT_PATH": ruta("evento"),
                       "GITHUB_OUTPUT": ruta("salidas"), "GITHUB_REPOSITORY": "dueño/repo",
                       "FICHERO_PROMPT": ruta("prompt"), "FICHERO_MOTIVO": ruta("motivo"),
                       "HAY_CLAVE_CLAUDE": "", **variables}
            resultado = subprocess.run(["bash", os.path.join(LIB, "leer-peticion.sh")],
                                       capture_output=True, text=True, env=entorno, timeout=60)

            def contenido(nombre):
                if not os.path.exists(ruta(nombre)):
                    return None
                with open(ruta(nombre), encoding="utf-8") as fichero:
                    return fichero.read()

            salidas = dict(linea.split("=", 1) for linea in (contenido("salidas") or "").splitlines())
            return resultado, salidas, contenido("prompt"), contenido("motivo")

    def assertLee(self, texto, agente, modelo, prompt="Haz algo"):
        resultado, salidas, leido, motivo = self.leer(texto)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertEqual(salidas, {"rama": "feature/x", "agente": agente, "modelo": modelo})
        self.assertEqual(leido, prompt)
        self.assertIsNone(motivo)

    def assertRechaza(self, texto, esperado, ajeno=None, **variables):
        resultado, salidas, prompt, motivo = self.leer(texto, **variables)
        self.assertNotEqual(resultado.returncode, 0)
        self.assertEqual(salidas, {})
        self.assertIsNone(prompt)
        self.assertIn(esperado, motivo)
        self.assertEqual(motivo.count("\n"), 1)
        if ajeno:
            self.assertNotIn(ajeno, motivo + resultado.stdout + resultado.stderr)

    def test_claude_por_defecto(self):
        for agente in (None, "", SIN_RESPUESTA, "claude"):
            for modelo in (None, "", SIN_RESPUESTA):
                with self.subTest(agente=agente, modelo=modelo):
                    self.assertLee(cuerpo(agente=agente, modelo=modelo), "claude", "sonnet")

    def test_modelo_de_claude(self):
        for modelo in ("opus", "claude-sonnet-5-6", "sonnet[1m]"):
            with self.subTest(modelo=modelo):
                self.assertLee(cuerpo(agente="claude", modelo=modelo), "claude", modelo)

    def test_modelo_de_opencode(self):
        for modelo in ("opencode/big-pickle", "openrouter/anthropic/claude-3.5:free",
                       "cloudflare-workers-ai/@cf/meta/llama-3.1"):
            with self.subTest(modelo=modelo):
                self.assertLee(cuerpo(agente="opencode", modelo=modelo), "opencode", modelo)

    def test_claude_sin_su_secreto(self):
        for agente in (None, "claude"):
            with self.subTest(agente=agente):
                self.assertRechaza(cuerpo(agente=agente), "falta el secreto CLAUDE_CODE_OAUTH_TOKEN",
                                   HAY_CLAVE_CLAUDE="false")

    def test_con_el_secreto_o_con_opencode_no_se_rechaza(self):
        for texto, clave in ((cuerpo(), "true"),
                             (cuerpo(agente="opencode", modelo="opencode/big-pickle"), "false")):
            with self.subTest(clave=clave):
                resultado, salidas, _, motivo = self.leer(texto, HAY_CLAVE_CLAUDE=clave)
                self.assertEqual(resultado.returncode, 0, resultado.stderr)
                self.assertIn("agente", salidas)
                self.assertIsNone(motivo)

    def test_finales_de_linea_de_windows(self):
        texto = cuerpo(agente="opencode", modelo="opencode/big-pickle").replace("\n", "\r\n")
        self.assertLee(texto, "opencode", "opencode/big-pickle")

    def test_opencode_sin_modelo(self):
        for modelo in (None, "", SIN_RESPUESTA):
            with self.subTest(modelo=modelo):
                self.assertRechaza(cuerpo(agente="opencode", modelo=modelo), "proveedor/modelo")

    def test_agente_fuera_de_la_lista(self):
        for agente in ("codex", "Claude", "claude ", "claude\nopencode", "$(id)"):
            with self.subTest(agente=agente):
                self.assertRechaza(cuerpo(agente=agente), "claude u opencode",
                                   ajeno=None if "claude" in agente.lower() else agente)

    def test_modelo_no_valido(self):
        casos = {
            "claude": ("-x", "--dangerously", "opus 4", "opus;id", "a/b", "opus\nagente=opencode",
                       "a" * 101),
            "opencode": ("big-pickle", "-x/y", "--auto", "x/-y", "x/", "/y", "x//y", "x/y z",
                         "x/$(id)", "x/y\nrama=main", "x/" + "a" * 99),
        }
        for agente, modelos in casos.items():
            for modelo in modelos:
                with self.subTest(agente=agente, modelo=modelo):
                    self.assertRechaza(cuerpo(agente=agente, modelo=modelo), "el modelo no es válido",
                                       ajeno=modelo if len(modelo) > 3 else None)

    def test_titulo_repetido(self):
        texto = cuerpo(modelo="opus\n\n### Modelo\n\nhaiku")
        self.assertRechaza(texto, "el modelo no es válido", ajeno="haiku")

    def test_titulos_dentro_del_prompt(self):
        prompt = ("Cambia esto:\n\n### Modelo\n\n-x\n\n### Rama\n\nmain\n\n"
                  "### Agente\n\nopencode\n\n### Prompt\n\nfin")
        self.assertLee(cuerpo(prompt=prompt), "claude", "sonnet", prompt)
        self.assertLee(cuerpo(agente="claude", modelo="opus", prompt=prompt), "claude", "opus", prompt)

    def test_sin_formato(self):
        self.assertRechaza("### Rama\n\nfeature/x", "no tiene el formato")

    def test_sin_rama_o_prompt(self):
        self.assertRechaza(cuerpo(rama=SIN_RESPUESTA, agente="claude"), "falta la rama")
        self.assertRechaza(cuerpo(prompt=SIN_RESPUESTA), "falta el prompt")

    def test_rama_no_valida(self):
        self.assertRechaza(cuerpo(rama="mala..rama"), "rama no es válido", ajeno="mala..rama")


if __name__ == "__main__":
    unittest.main()
