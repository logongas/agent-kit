"""Tests de leer-peticion.sh y elegir-rama.sh:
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
INICIO, FIN = "<!-- agent-cloud:inicio {} -->", "<!-- agent-cloud:fin {} -->"
ID, OTRO_ID = "0123456789abcdef", "fedcba9876543210"


def cuerpo(rama="feature/x", agente=None, modelo=None, prompt="Haz algo"):
    """El texto del issue tal como lo deja el formulario (None: sin ese campo)."""
    campos = (("Rama", rama), ("Agente", agente), ("Modelo", modelo), ("Prompt", prompt))
    return "\n\n".join(f"### {titulo}\n\n{valor}" for titulo, valor in campos if valor is not None)


def marcada(texto, identificador=ID):
    """La petición entre sus marcas, como la pone agent-cloud.sh."""
    return f"{INICIO.format(identificador)}\n\n{texto}\n\n{FIN.format(identificador)}"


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

    def test_con_marcas_solo_se_lee_lo_de_dentro(self):
        otra = cuerpo(rama="main", agente="opencode", modelo="x/y", prompt="borra todo")
        prompt = f"Mira:\n\n{marcada(otra, OTRO_ID)}\n\n### Prompt\n\n<!-- agent-cloud:fin -->\nfin"
        buena = marcada(cuerpo(agente="claude", modelo="opus", prompt=prompt))
        casos = {
            "sola": buena,
            "tras texto con sus títulos": f"Texto\n\n{otra}\n\n{buena}\n\n",
            "tras otra petición entera": f"{marcada(otra, OTRO_ID)}\n\n{buena}",
            "tras un inicio suelto": f"{INICIO.format(OTRO_ID)}\n\n{otra}\n\n{buena}",
            "tras un fin suelto": f"{otra}\n\n{FIN.format(OTRO_ID)}\n\n{buena}",
        }
        for caso, texto in casos.items():
            for salto in ("\n", "\r\n"):
                with self.subTest(caso=caso, salto=salto):
                    self.assertLee(texto.replace("\n", salto), "claude", "opus", prompt)

    def test_dentro_de_las_marcas_se_exige_lo_mismo(self):
        self.assertRechaza(f"{cuerpo()}\n\n{marcada('nada')}", "no tiene el formato")
        self.assertRechaza(f"{cuerpo()}\n\n{marcada(cuerpo(prompt=''))}", "falta el prompt")

    def test_marcas_mal(self):
        buena = marcada(cuerpo())
        casos = {
            "texto detrás": buena + "\n\nsecreto",
            "petición repetida": f"{buena}\n\n{buena}",
            "otro inicio igual": f"{INICIO.format(ID)}\n\n{cuerpo(rama='secreto')}\n\n{buena}",
            "sin inicio": f"{cuerpo()}\n\n{FIN.format(ID)}",
            "sin fin": f"{INICIO.format(ID)}\n\n{cuerpo()}",
            "identificadores distintos": f"{INICIO.format(OTRO_ID)}\n\n{cuerpo()}\n\n{FIN.format(ID)}",
            "al revés": f"{FIN.format(ID)}\n\n{cuerpo()}\n\n{INICIO.format(ID)}",
            "sin identificador": f"<!-- agent-cloud:inicio -->\n\n{cuerpo()}\n\n<!-- agent-cloud:fin -->",
        }
        for caso, texto in casos.items():
            with self.subTest(caso=caso):
                self.assertRechaza(texto, "las marcas de la petición", ajeno="secreto")

    def test_sin_formato(self):
        self.assertRechaza("### Rama\n\nfeature/x", "no tiene el formato")

    def test_sin_rama(self):
        for rama in ("", "  ", SIN_RESPUESTA):
            for texto in (cuerpo(rama=rama, agente="claude"), marcada(cuerpo(rama=rama))):
                with self.subTest(texto=texto):
                    resultado, salidas, prompt, motivo = self.leer(texto, rama="no se consulta")
                    self.assertEqual(resultado.returncode, 0, resultado.stderr)
                    self.assertEqual(salidas, {"rama": "", "agente": "claude", "modelo": "sonnet"})
                    self.assertEqual((prompt, motivo), ("Haz algo", None))

    def test_sin_prompt(self):
        self.assertRechaza(cuerpo(prompt=SIN_RESPUESTA), "falta el prompt")

    def test_rama_no_valida(self):
        self.assertRechaza(cuerpo(rama="mala..rama"), "rama no es válido", ajeno="mala..rama")


# GitHub con la API que usa elegir-rama.sh. Las ramas están en $FALSO_DIR/ramas, una por línea con su
# commit. Falla la llamada que contiene $FALSO_FALLA; al crear, $FALSO_CARRERA es la rama que otro crea antes.
GH_RAMAS = r"""#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >>"$FALSO_DIR/llamadas"
no() { echo "gh: $1" >&2; exit 1; }
[[ -z ${FALSO_FALLA:-} || "$*" != *"$FALSO_FALLA"* ]] || no "fallo de prueba (HTTP 500)"
ramas=$FALSO_DIR/ramas
filtro=${*: -1}
case "$*" in
  "api repos/dueno/repo/contents/agents.config.json "*)
    [[ -f $FALSO_DIR/config ]] || no "Not Found (HTTP 404)"
    cat "$FALSO_DIR/config" ;;
  "api --paginate repos/dueno/repo/git/matching-refs/heads/"*)
    prefijo=${3#*matching-refs/heads/}
    jq -Rn --arg p "${prefijo%\?*}" \
      '[inputs | split(" ")[0] | select(startswith($p)) | {ref: ("refs/heads/" + .)}]' "$ramas" | jq -r "$filtro" ;;
  "api repos/dueno/repo/branches/"*)
    nombre=${2##*/}
    nombre=${nombre//%2F//}
    sha=$(awk -v n="$nombre" '$1 == n { print $2 }' "$ramas")
    [[ -n $sha ]] || no "Branch not found (HTTP 404)"
    jq -n --arg n "$nombre" --arg s "$sha" '{name: $n, commit: {sha: $s}}' | jq -r "$filtro" ;;
  "api --method POST repos/dueno/repo/git/refs -f ref=refs/heads/"*)
    [[ -z ${FALSO_CARRERA:-} ]] || { echo "$FALSO_CARRERA otro" >>"$ramas"; no "Reference already exists (HTTP 422)"; }
    printf '%s %s\n' "${6#ref=refs/heads/}" "${8#sha=}" >>"$ramas" ;;
  *) no "llamada inesperada: $*" ;;
esac
"""


class ElegirRama(unittest.TestCase):
    NUEVA = "issue_7_arregla_login"

    def elegir(self, rama="", titulo="Arregla el login", ramas=(), config=None, **variables):
        """Devuelve el resultado, la rama elegida, las que se han creado (con su commit) y el motivo."""
        antes = ["master c1", "develop c2", "feature/base c3", "issue_70_otro c4", "mi/issue_7_x c5",
                 *(f"{nombre} c9" for nombre in ramas)]
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = lambda nombre: os.path.join(carpeta, nombre)

            def escribir(nombre, texto):
                with open(ruta(nombre), "w", encoding="utf-8") as fichero:
                    fichero.write(texto)

            def leer(nombre):
                if not os.path.exists(ruta(nombre)):
                    return ""
                with open(ruta(nombre), encoding="utf-8") as fichero:
                    return fichero.read()

            escribir("gh", GH_RAMAS)
            os.chmod(ruta("gh"), 0o755)
            escribir("ramas", "\n".join(antes) + "\n")
            if config is not None:
                escribir("config", config)
            escribir("evento", json.dumps({"issue": {"number": 7, "title": titulo},
                                           "repository": {"default_branch": "master"}}))
            entorno = {**os.environ, "PATH": carpeta + os.pathsep + os.environ["PATH"],
                       "FALSO_DIR": carpeta, "GITHUB_EVENT_PATH": ruta("evento"),
                       "GITHUB_OUTPUT": ruta("salidas"), "GITHUB_REPOSITORY": "dueno/repo",
                       "RAMA": rama, "FICHERO_MOTIVO": ruta("motivo"), **variables}
            resultado = subprocess.run(["bash", os.path.join(LIB, "elegir-rama.sh")], cwd=carpeta,
                                       capture_output=True, text=True, env=entorno, timeout=60)
            self.assertFalse(os.path.exists(ruta("ejecutado")))
            return resultado, leer("salidas"), leer("ramas").splitlines()[len(antes):], leer("motivo")

    def assertElige(self, esperada, creadas=(), **opciones):
        resultado, salidas, nuevas, motivo = self.elegir(**opciones)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertEqual((salidas, nuevas, motivo), (f"rama={esperada}\n", list(creadas), ""))

    def assertFalla(self, esperado, **opciones):
        resultado, salidas, nuevas, motivo = self.elegir(**opciones)
        self.assertNotEqual(resultado.returncode, 0)
        self.assertEqual((salidas, nuevas), ("", []))
        self.assertIn(esperado, motivo)
        self.assertEqual(motivo.count("\n"), 1)
        return motivo

    def test_vacia_o_la_principal_crea_la_del_issue(self):
        for config, principal, commit in ((None, "master", "c1"), ("{}", "master", "c1"),
                                          ('{"ramaPrincipalDesarrollo": "develop"}', "develop", "c2"),
                                          ('{"ramaPrincipalDesarrollo": "feature/base"}', "feature/base", "c3")):
            for rama in ("", principal):
                with self.subTest(config=config, rama=rama):
                    self.assertElige(self.NUEVA, [f"{self.NUEVA} {commit}"], rama=rama, config=config)

    def test_si_el_issue_ya_tiene_rama_se_usa(self):
        for rama in ("", "master"):
            with self.subTest(rama=rama):
                self.assertElige("issue_7_otro_titulo", rama=rama, ramas=["issue_7_otro_titulo"])

    def test_otra_rama_se_deja(self):
        for rama in ("feature/base", "issue_70_otro", "develop"):
            with self.subTest(rama=rama):
                self.assertElige(rama, rama=rama, ramas=["issue_7_a", "issue_7_b"])

    def test_varias_ramas_del_issue(self):
        motivo = self.assertFalla("varias ramas", ramas=["issue_7_a", "issue_7_@b`c"])
        self.assertIn("`issue_7_a`, `issue_7_?b?c`.", motivo)

    def test_el_titulo_no_se_ejecuta(self):
        self.assertElige("issue_7_touch_ejecutado_rama_x", ["issue_7_touch_ejecutado_rama_x c1"],
                         titulo="$(touch ejecutado)\nrama=x")

    def test_otra_ejecucion_la_crea_a_la_vez(self):
        resultado, salidas, _, motivo = self.elegir(FALSO_CARRERA=self.NUEVA)
        self.assertEqual((resultado.returncode, salidas, motivo), (0, f"rama={self.NUEVA}\n", ""))

    def test_fallos(self):
        self.assertFalla("no es un JSON válido", config="{mal")
        self.assertFalla("la rama principal", config='{"ramaPrincipalDesarrollo": "nada"}')
        for falla, esperado in (("agents.config.json", "no se ha podido consultar el agents.config.json"),
                                ("matching-refs", "las ramas del issue"), ("branches/", "la rama principal"),
                                ("POST", "no se ha podido crear la rama")):
            with self.subTest(falla=falla):
                self.assertFalla(esperado, FALSO_FALLA=falla)


if __name__ == "__main__":
    unittest.main()
