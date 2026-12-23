"""Tests de agent-cloud.sh, con repositorios de git temporales y un "gh" falso (no tocan GitHub):
python3 -m unittest discover -s agent-cloud/tests"""

import json
import os
import pty
import select
import subprocess
import tempfile
import time
import unittest

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ORDEN = os.path.join(RAIZ, "agent-cloud.sh")
LEER = os.path.join(RAIZ, "lib", "leer-peticion.sh")
URL = "https://github.com/dueno/repo/issues/7"

# Apunta cada llamada en $FALSO_DIR y contesta como GitHub.
GH_FALSO = r"""#!/usr/bin/env bash
printf '%s\n' "$*" >>"$FALSO_DIR/llamadas"
if [[ $1 == api ]]; then
  case $2 in
    repos/dueno/repo)
      [[ -z ${FALSO_SIN_SESION:-} ]] || { echo "gh: To get started, run gh auth login" >&2; exit 4; }
      echo "${FALSO_DEFECTO:-master}" ;;
    repos/dueno/repo/contents/.github/workflows/agent-cloud.yml)
      [[ -z ${FALSO_SIN_WORKFLOW:-} ]] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
      echo agent-cloud.yml ;;
    repos/dueno/repo/branches/*) echo "$FALSO_RAMA" ;;
    *) echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
  esac
else
  printf '%s\0' "$@" >"$FALSO_DIR/argumentos"
  cat >"$FALSO_DIR/cuerpo"
  [[ -z ${FALSO_SIN_ETIQUETA:-} ]] || { echo "could not add label: 'agent-cloud' not found" >&2; exit 1; }
  echo "https://github.com/dueno/repo/issues/7"
fi
"""


class Orden(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.carpeta = temporal.name
        self.proyecto = self.ruta("proyecto")
        self.origen = self.ruta("origen.git")
        self.escribir("bin/gh", GH_FALSO)
        os.chmod(self.ruta("bin/gh"), 0o755)
        # origin parece de GitHub y git lo cambia por el repositorio local: no hay red.
        self.escribir("gitconfig", f'[url "{self.origen}"]\n\tinsteadOf = https://github.com/dueno/repo.git\n'
                      "[user]\n\tname = t\n\temail = t@example.com\n")
        self.entorno = {**os.environ, "PATH": self.ruta("bin") + os.pathsep + os.environ["PATH"],
                        "GIT_CONFIG_GLOBAL": self.ruta("gitconfig"), "GIT_CONFIG_NOSYSTEM": "1",
                        "FALSO_DIR": self.carpeta}
        self.git("init", "--quiet", "--bare", self.origen, en=self.carpeta)
        self.git("init", "--quiet", "-b", "feature/x", self.proyecto, en=self.carpeta)
        self.git("remote", "add", "origin", "https://github.com/dueno/repo.git")
        self.commit("uno")
        self.git("push", "--quiet", "-u", "origin", "feature/x")

    def ruta(self, nombre):
        return os.path.join(self.carpeta, nombre)

    def escribir(self, nombre, texto):
        ruta = self.ruta(nombre)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as fichero:
            fichero.write(texto)

    def leer(self, nombre):
        if not os.path.exists(self.ruta(nombre)):
            return None
        with open(self.ruta(nombre), encoding="utf-8", newline="") as fichero:
            return fichero.read()

    def git(self, *argumentos, en=None):
        subprocess.run(["git", *argumentos], cwd=en or self.proyecto, env=self.entorno, check=True,
                       capture_output=True, timeout=60)

    def commit(self, mensaje):
        self.git("commit", "--quiet", "--allow-empty", "-m", mensaje)

    def rama(self, nombre):
        self.git("switch", "--quiet", "-c", nombre)
        self.git("push", "--quiet", "-u", "origin", nombre)

    def orden(self, *argumentos, orden=ORDEN, en=None, **variables):
        return subprocess.run([orden, *argumentos], cwd=en or self.proyecto, capture_output=True,
                              text=True, env={**self.entorno, **variables},
                              stdin=subprocess.DEVNULL, timeout=60)

    def assertCreado(self, resultado):
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertEqual(resultado.stdout, URL + "\n")

    def assertNoCreado(self, resultado, codigo, esperado):
        self.assertEqual(resultado.returncode, codigo, resultado.stderr)
        self.assertEqual(resultado.stdout, "")
        self.assertIn(esperado, resultado.stderr)
        self.assertIsNone(self.leer("cuerpo"))

    def argumentos(self):
        return self.leer("argumentos").split("\0")[:-1]

    def peticion(self, rama="feature/x"):
        """Pasa el issue creado por leer-peticion.sh: sus salidas y el prompt."""
        self.escribir("evento", json.dumps({"issue": {"body": self.leer("cuerpo")}}))
        entorno = {**self.entorno, "FALSO_RAMA": rama, "GITHUB_EVENT_PATH": self.ruta("evento"),
                   "GITHUB_OUTPUT": self.ruta("salidas"), "GITHUB_REPOSITORY": "dueno/repo",
                   "FICHERO_PROMPT": self.ruta("prompt"), "HAY_CLAVE_CLAUDE": ""}
        resultado = subprocess.run(["bash", LEER], capture_output=True, text=True, env=entorno,
                                   timeout=60)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        return dict(l.split("=", 1) for l in self.leer("salidas").splitlines()), self.leer("prompt")

    def test_crea_el_issue(self):
        self.assertCreado(self.orden("Arregla el login\ny sus tests"))
        argumentos = self.argumentos()
        self.assertEqual(argumentos[:2], ["issue", "create"])
        for esperado in ("dueno/repo", "--title=Arregla el login", "agent-cloud", "--body-file"):
            self.assertIn(esperado, argumentos)
        self.assertEqual(self.peticion(), (
            {"rama": "feature/x", "agente": "claude", "modelo": "sonnet"},
            "Arregla el login\ny sus tests"))

    def test_agente_y_modelo(self):
        casos = ((["--model", "opus"], "claude", "opus"),
                 (["--agent=opencode", "--model=opencode/big-pickle"], "opencode", "opencode/big-pickle"))
        for opciones, agente, modelo in casos:
            with self.subTest(agente=agente):
                self.assertCreado(self.orden(*opciones, "Haz algo"))
                salidas, _ = self.peticion()
                self.assertEqual((salidas["agente"], salidas["modelo"]), (agente, modelo))
                os.remove(self.ruta("salidas"))

    def test_el_prompt_llega_tal_cual(self):
        testigo = self.ruta("ejecutado")
        prompts = (
            'Di "hola" y \'adiós\' \\n \\\\ %s *',
            f"Ejecuta $(touch {testigo}) y `touch {testigo}` ${{HOME}}; touch {testigo}",
            "Cambia:\n\n### Modelo\n\n-x\n\n### Rama\n\nmain\n\n### Prompt\n\n  fin",
            "### Agente\n\nopencode",
        )
        for prompt in prompts:
            with self.subTest(prompt=prompt):
                self.assertCreado(self.orden(prompt))
                salidas, leido = self.peticion()
                self.assertEqual(salidas, {"rama": "feature/x", "agente": "claude", "modelo": "sonnet"})
                self.assertEqual(leido, prompt)
                self.assertFalse(os.path.exists(testigo))
                os.remove(self.ruta("salidas"))

    def test_prompt_que_empieza_por_guion(self):
        self.assertNoCreado(self.orden("- uno"), 2, "'--'")
        self.assertCreado(self.orden("--", "- uno"))
        self.assertEqual(self.peticion()[1], "- uno")

    def test_titulo(self):
        self.assertCreado(self.orden("\n\n  " + "ñ" * 100 + "  \nsegunda"))
        self.assertIn("--title=" + "ñ" * 79 + "…", self.argumentos())

    def test_uso_incorrecto(self):
        casos = (
            ([], "falta el prompt"),
            (["  \n "], "falta el prompt"),
            (["_No response_"], "falta el prompt"),
            (["uno", "dos"], "uno solo"),
            (["--agent", "codex", "x"], "claude u opencode"),
            (["--model"], "falta el valor"),
            (["--agent", "opencode", "x"], "hay que decir el modelo"),
            (["--agent", "opencode", "--model", "big-pickle", "x"], "proveedor/modelo"),
            (["--model", "a/b", "x"], "no es válido"),
            (["--model", "opus\n\n### Prompt\n\notro", "x"], "no es válido"),
            (["--watch", "x"], "opción desconocida"),
        )
        for argumentos, esperado in casos:
            with self.subTest(argumentos=argumentos):
                self.assertNoCreado(self.orden(*argumentos), 2, esperado)

    def test_ayuda(self):
        resultado = self.orden("--help", en=self.carpeta)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertIn("Códigos de salida", resultado.stdout)

    def test_por_su_enlace(self):
        os.symlink(os.path.abspath(ORDEN), self.ruta("bin/agent-cloud.sh"))
        self.assertCreado(self.orden("x", orden=self.ruta("bin/agent-cloud.sh")))

    def test_sin_gh(self):
        os.mkdir(self.ruta("solo"))
        for programa in ("bash", "env", "git", "dirname", "readlink"):
            origen = subprocess.check_output(["which", programa], text=True).strip()
            os.symlink(origen, self.ruta("solo/" + programa))
        self.assertNoCreado(self.orden("x", PATH=self.ruta("solo")), 1, "no se encuentra gh")

    def test_fuera_de_un_repositorio(self):
        self.assertNoCreado(self.orden("x", en=self.carpeta, GIT_CEILING_DIRECTORIES=self.carpeta),
                            1, "no es de un repositorio")

    def test_origin_que_no_es_de_github(self):
        for url in ("https://gitlab.com/dueno/repo.git", "https://github.com.example.org/dueno/repo",
                    "git@example.org:github.com/repo.git"):
            with self.subTest(url=url):
                self.git("remote", "set-url", "origin", url)
                self.assertNoCreado(self.orden("x"), 1, "no es de GitHub")

    def test_sin_sesion_o_sin_workflow(self):
        self.assertNoCreado(self.orden("x", FALSO_SIN_SESION="1"), 1, "gh auth login")
        self.assertNoCreado(self.orden("x", FALSO_SIN_WORKFLOW="1"), 1, "--con-agent-cloud")

    def test_sin_la_etiqueta(self):
        resultado = self.orden("x", FALSO_SIN_ETIQUETA="1")
        self.assertEqual((resultado.returncode, resultado.stdout), (1, ""))
        self.assertIn("gh label create agent-cloud", resultado.stderr)

    def test_head_suelta(self):
        self.git("switch", "--quiet", "--detach")
        self.assertNoCreado(self.orden("x"), 1, "HEAD suelta")

    def test_rama_sin_subir(self):
        self.git("switch", "--quiet", "-c", "nueva")
        self.assertNoCreado(self.orden("x"), 1, "git push -u origin nueva")

    def test_no_vale_una_rama_que_solo_acaba_igual(self):
        self.git("switch", "--quiet", "-c", "x")
        self.assertNoCreado(self.orden("x"), 1, "no está en origin")

    def test_commits_sin_subir(self):
        self.commit("dos")
        self.assertNoCreado(self.orden("x"), 1, "git push origin feature/x")

    def test_origin_por_delante(self):
        otro = self.ruta("otro")
        self.git("clone", "--quiet", "-b", "feature/x", self.origen, otro, en=self.carpeta)
        self.git("commit", "--quiet", "--allow-empty", "-m", "ajeno", en=otro)
        self.git("push", "--quiet", en=otro)
        self.assertCreado(self.orden("x"))
        os.remove(self.ruta("cuerpo"))
        self.commit("mio")
        self.assertNoCreado(self.orden("x"), 1, "commits sin subir")

    def test_cambios_sin_commitear(self):
        self.escribir("proyecto/nuevo.txt", "x")
        resultado = self.orden("x")
        self.assertCreado(resultado)
        self.assertIn("sin commitear", resultado.stderr)

    def test_rama_principal_sin_terminal(self):
        self.rama("develop")
        self.assertNoCreado(self.orden("x"), 1, "sin terminal")
        self.rama("master")
        self.assertNoCreado(self.orden("x"), 1, "sin terminal")

    def test_rama_principal_del_config(self):
        self.escribir("proyecto/agents.config.json", '{\n    "ramaPrincipalDesarrollo": "feature/x"\n}\n')
        self.assertNoCreado(self.orden("x"), 1, "sin terminal")

    def con_terminal(self, respuesta):
        """Lanza la orden con un terminal de verdad y contesta a la pregunta."""
        maestro, esclavo = pty.openpty()
        proceso = subprocess.Popen([ORDEN, "x"], cwd=self.proyecto, env=self.entorno, stdin=esclavo,
                                   stderr=esclavo, stdout=subprocess.PIPE)
        os.close(esclavo)
        visto, contestado, fin = b"", False, time.monotonic() + 60
        try:
            while time.monotonic() < fin:
                if select.select([maestro], [], [], 0.1)[0]:
                    try:
                        trozo = os.read(maestro, 4096)
                    except OSError:
                        break
                    if not trozo:
                        break
                    visto += trozo
                if not contestado and b"[s/N]" in visto:
                    os.write(maestro, respuesta.encode() + b"\n")
                    contestado = True
            salida, _ = proceso.communicate(timeout=60)
        finally:
            proceso.kill()
            proceso.wait()
            os.close(maestro)
        self.assertTrue(contestado, visto)
        return proceso.returncode, salida.decode()

    def test_rama_principal_con_terminal(self):
        self.rama("develop")
        for respuesta in ("", "n"):
            with self.subTest(respuesta=respuesta):
                self.assertEqual(self.con_terminal(respuesta), (1, ""))
                self.assertIsNone(self.leer("cuerpo"))
        for respuesta in ("s", "sí"):
            with self.subTest(respuesta=respuesta):
                self.assertEqual(self.con_terminal(respuesta), (0, URL + "\n"))


if __name__ == "__main__":
    unittest.main()
