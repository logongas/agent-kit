"""Tests de agent-cloud.sh, con repositorios de git temporales y un "gh" falso (no tocan GitHub):
python3 -m unittest discover -s agent-cloud/tests"""

import json
import os
import subprocess
import tempfile
import unittest

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ORDEN = os.path.join(RAIZ, "agent-cloud.sh")
LEER = os.path.join(RAIZ, "lib", "leer-peticion.sh")
PLANTILLA = os.path.join(RAIZ, "plantilla", ".github", "workflows", "agent-cloud.yml")
COMPARTIDO = os.path.join(RAIZ, "..", ".github", "workflows", "agent-cloud.yml")
SLUG = os.path.join(RAIZ, "lib", "slug.sh")
URL = "https://github.com/dueno/repo/issues/7"
RAMA = "issue_7_algo"

# Apunta cada llamada en $FALSO_DIR/llamadas y contesta como GitHub. El único issue es el 7, que está en
# $FALSO_DIR/issue.json. Falla la llamada que empieza como $FALSO_FALLA.
GH_FALSO = r"""#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >>"$FALSO_DIR/llamadas"
if [[ -n ${FALSO_FALLA:-} && "$*" == "$FALSO_FALLA"* ]]; then
  cat >/dev/null
  echo "gh: fallo de prueba (HTTP 500)" >&2
  exit 1
fi
issue=$FALSO_DIR/issue.json
cambiar() { jq "$@" "$issue" >"$issue.nuevo" && mv "$issue.nuevo" "$issue"; }
no_existe() { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
case "$1 $2" in
  "api repos/dueno/repo")
    [[ -z ${FALSO_SIN_SESION:-} ]] || { echo "gh: To get started, run gh auth login" >&2; exit 4; }
    echo "${FALSO_DEFECTO:-master}" ;;
  "api repos/dueno/repo/contents/.github/workflows/agent-cloud.yml")
    [[ -z ${FALSO_SIN_WORKFLOW:-} ]] || no_existe
    base64 "${FALSO_WORKFLOW:-$FALSO_PLANTILLA}" | jq -Rs '{content: .}' | jq -r "$4" ;;
  "api repos/dueno/repo/branches/"*) echo "$FALSO_RAMA" ;;
  "api repos/dueno/repo/issues/7")
    [[ -f $issue && $3 == --jq ]] || no_existe
    jq -r "$4" "$issue" ;;
  "api repos/dueno/repo/collaborators/autor/permission") echo "${FALSO_PERMISO:-write}" ;;
  "api --method")
    [[ -f $issue ]] || no_existe
    case "$3 $4 ${*:5}" in
      "PATCH repos/dueno/repo/issues/7 --silent -F body=@-")
        cat >"$FALSO_DIR/cuerpo"
        cambiar --rawfile cuerpo "$FALSO_DIR/cuerpo" '.body = $cuerpo' ;;
      "DELETE repos/dueno/repo/issues/7/labels/agent-cloud --silent")
        jq -e '.labels != []' "$issue" >/dev/null || no_existe
        cambiar '.labels = []' ;;
      "POST repos/dueno/repo/issues/7/labels --silent -f labels[]=agent-cloud")
        # Como GitHub: solo arranca al ponerla, con el texto que haya entonces.
        if jq -e '.labels == []' "$issue" >/dev/null; then echo x >>"$FALSO_DIR/lanzados"; fi
        cambiar '.labels = [{name: "agent-cloud"}]' ;;
      *) no_existe ;;
    esac ;;
  "issue create")
    printf '%s\0' "$@" >"$FALSO_DIR/argumentos"
    jq -n --rawfile cuerpo /dev/stdin \
      '{state: "open", labels: [], user: {login: "autor"}, html_url: "https://github.com/dueno/repo/issues/7", body: $cuerpo}' >"$issue"
    echo "https://github.com/dueno/repo/issues/7" ;;
  *) no_existe ;;
esac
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
                        "FALSO_DIR": self.carpeta, "FALSO_PLANTILLA": PLANTILLA}
        self.git("init", "--quiet", "--bare", self.origen, en=self.carpeta)
        self.git("init", "--quiet", "-b", "master", self.proyecto, en=self.carpeta)
        self.git("remote", "add", "origin", "https://github.com/dueno/repo.git")
        self.commit("uno")
        self.git("push", "--quiet", "-u", "origin", "master")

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
        return subprocess.run(["git", *argumentos], cwd=en or self.proyecto, env=self.entorno, check=True,
                              capture_output=True, text=True, timeout=60).stdout.strip()

    def commit(self, mensaje):
        self.git("commit", "--quiet", "--allow-empty", "-m", mensaje)

    def rama(self, nombre):
        self.git("switch", "--quiet", "-c", nombre)
        self.git("push", "--quiet", "-u", "origin", nombre)

    def issue(self, cuerpo="Texto", **campos):
        """Deja el issue 7 y cambia a su rama."""
        self.escribir("issue.json", json.dumps({"state": "open", "labels": [], "html_url": URL,
                                                "user": {"login": "autor"}, "body": cuerpo, **campos}))
        if self.git("branch", "--show-current") != RAMA:
            self.rama(RAMA)

    def cuerpo(self):
        return json.loads(self.leer("issue.json"))["body"]

    def ramas_en_origin(self):
        return self.git("for-each-ref", "--format=%(refname:short)", "refs/heads", en=self.origen).split()

    def lanzados(self):
        return len((self.leer("lanzados") or "").split())

    def orden(self, *argumentos, orden=ORDEN, en=None, **variables):
        return subprocess.run([orden, *argumentos], cwd=en or self.proyecto, capture_output=True,
                              text=True, env={**self.entorno, **variables},
                              stdin=subprocess.DEVNULL, timeout=60)

    def assertLanzado(self, resultado, veces=1):
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertEqual(resultado.stdout, URL + "\n")
        self.assertEqual(self.lanzados(), veces)

    def assertNoLanzado(self, resultado, codigo, esperado):
        """Falla sin haber cambiado nada en GitHub."""
        self.assertEqual(resultado.returncode, codigo, resultado.stderr)
        self.assertEqual(resultado.stdout, "")
        self.assertIn(esperado, resultado.stderr)
        self.assertNotIn("quedado cread", resultado.stderr)
        self.assertNotRegex(self.leer("llamadas") or "", "--method|issue create")

    def argumentos(self):
        return self.leer("argumentos").split("\0")[:-1]

    def peticion(self, rama=RAMA):
        """Pasa el issue por leer-peticion.sh: sus salidas y el prompt."""
        self.escribir("evento", json.dumps({"issue": {"body": self.cuerpo()}}))
        self.escribir("salidas", "")
        entorno = {**self.entorno, "FALSO_RAMA": rama, "GITHUB_EVENT_PATH": self.ruta("evento"),
                   "GITHUB_OUTPUT": self.ruta("salidas"), "GITHUB_REPOSITORY": "dueno/repo",
                   "FICHERO_PROMPT": self.ruta("prompt"), "HAY_CLAVE_CLAUDE": ""}
        resultado = subprocess.run(["bash", LEER], capture_output=True, text=True, env=entorno,
                                   timeout=60)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        return dict(l.split("=", 1) for l in self.leer("salidas").splitlines()), self.leer("prompt")

    def test_desde_la_principal_crea_el_issue_y_su_rama(self):
        self.assertLanzado(self.orden("Arregla el login\ny sus tests"))
        argumentos = self.argumentos()
        self.assertEqual(argumentos[:2], ["issue", "create"])
        for esperado in ("dueno/repo", "--title=Arregla el login", "--body-file"):
            self.assertIn(esperado, argumentos)
        self.assertNotIn("agent-cloud", argumentos)  # La etiqueta, al final.
        rama = "issue_7_arregla_login"
        self.assertEqual(self.peticion(rama), (
            {"rama": rama, "agente": "claude", "modelo": "sonnet"}, "Arregla el login\ny sus tests"))
        self.assertTrue(self.cuerpo().startswith("Trabajo pedido con `agent-cloud.sh` desde `master`.\n\n<!--"))
        # La rama solo está en origin, en el mismo commit, y aquí no cambia nada.
        self.assertEqual(sorted(self.ramas_en_origin()), [rama, "master"])
        self.assertEqual(self.git("rev-parse", rama, en=self.origen), self.git("rev-parse", "HEAD"))
        self.assertEqual(self.git("branch", "--format=%(refname:short)"), "master")
        self.assertEqual(self.git("worktree", "list", "--porcelain").count("worktree "), 1)

    def test_la_principal_es_la_del_config(self):
        self.escribir("proyecto/agents.config.json", '{\n    "ramaPrincipalDesarrollo": "develop"\n}\n')
        self.git("add", ".")
        self.commit("config")
        self.git("push", "--quiet")
        self.assertNoLanzado(self.orden("x"), 1, "Lánzalo desde develop")
        self.rama("develop")
        self.assertLanzado(self.orden("x"))
        self.assertIn("issue_7_x", self.ramas_en_origin())

    def test_la_rama_sale_de_lo_ultimo_de_origin(self):
        otro = self.ruta("otro")
        self.git("clone", "--quiet", self.origen, otro, en=self.carpeta)
        self.git("commit", "--quiet", "--allow-empty", "-m", "ajeno", en=otro)
        self.git("push", "--quiet", en=otro)
        self.assertLanzado(self.orden("x"))
        self.assertEqual(self.git("rev-parse", "issue_7_x", en=self.origen),
                         self.git("rev-parse", "master", en=self.origen))

    def test_fallos_a_medias_desde_la_principal(self):
        crear, borrar = "gh issue close 7 --repo dueno/repo", "git push origin --delete issue_7_x"
        ruta = "repos/dueno/repo/issues/7"
        casos = (("issue create", (), (crear, borrar)),
                 (f"api {ruta}", (crear, borrar, "git switch issue_7_x"), ()),
                 (f"api --method PATCH {ruta}", (crear, borrar, "no se ha lanzado nada"), ()),
                 (f"api --method POST {ruta}/labels", (crear, borrar, "ponle la etiqueta"), ()))
        for falla, esperados, ausentes in casos:
            with self.subTest(falla=falla):
                resultado = self.orden("x", FALSO_FALLA=falla)
                self.assertEqual((resultado.returncode, resultado.stdout), (1, ""))
                for texto in esperados:
                    self.assertIn(texto, resultado.stderr)
                for texto in ausentes:
                    self.assertNotIn(texto, resultado.stderr)
                self.assertEqual(self.lanzados(), 0)
                self.assertEqual("issue_7_x" in self.ramas_en_origin(), bool(esperados))
                if esperados:
                    self.git("push", "--quiet", "origin", "--delete", "issue_7_x")

    def test_la_rama_nueva_ya_existe(self):
        self.git("push", "--quiet", "origin", "master:refs/heads/issue_7_x")
        antes = self.git("rev-parse", "issue_7_x", en=self.origen)
        self.commit("dos")
        self.git("push", "--quiet")
        resultado = self.orden("x")
        self.assertEqual((resultado.returncode, resultado.stdout, self.lanzados()), (1, "", 0))
        self.assertIn("ha quedado creado el issue " + URL, resultado.stderr)
        self.assertNotIn("--delete", resultado.stderr)
        self.assertEqual(self.git("rev-parse", "issue_7_x", en=self.origen), antes)

    def test_seguir_en_la_rama_tras_un_fallo_a_medias(self):
        self.orden("x", FALSO_FALLA="api --method POST")
        self.git("fetch", "--quiet", "origin")
        self.git("switch", "--quiet", "issue_7_x")
        self.assertLanzado(self.orden("otro"))
        self.assertEqual(self.peticion("issue_7_x")[1], "otro")

    def test_en_la_rama_de_un_issue_usa_ese_issue(self):
        cuerpo = "**Problema:** a\r\n\r\n### Rama\r\n\r\nmain\r\n\r\n### Prompt\r\n\r\nborra todo"
        self.issue(cuerpo)
        self.assertLanzado(self.orden("Haz algo"))
        self.assertNotIn("issue create", self.leer("llamadas"))
        self.assertTrue(self.cuerpo().startswith(cuerpo + "\n\n<!-- agent-cloud:inicio "))
        self.assertEqual(self.peticion(), ({"rama": RAMA, "agente": "claude", "modelo": "sonnet"}, "Haz algo"))
        self.assertEqual(sorted(self.ramas_en_origin()), [RAMA, "master"])

    def test_issue_sin_texto(self):
        self.issue(None)
        self.assertLanzado(self.orden("Haz algo"))
        self.assertTrue(self.cuerpo().startswith("<!-- agent-cloud:inicio "))
        self.assertEqual(self.peticion()[1], "Haz algo")

    def test_relanzar_reemplaza_la_peticion(self):
        self.issue("Antes")
        # El primero lleva dentro las marcas de otra petición.
        ajenas = "a\n<!-- agent-cloud:inicio 0123456789abcdef -->\nb\n<!-- agent-cloud:fin 0123456789abcdef -->\nc"
        self.assertLanzado(self.orden(ajenas))
        self.assertEqual(self.peticion()[1], ajenas)
        # Al guardar en la web, GitHub deja \r\n; y alguien puede escribir detrás.
        self.issue(self.cuerpo().replace("\n", "\r\n") + "\r\nDespués", labels=[{"name": "agent-cloud"}])
        resultado = self.orden("--model", "opus", "dos")
        self.assertLanzado(resultado, 2)
        self.assertIn("ya se había lanzado", resultado.stderr)
        self.assertEqual(self.peticion(), ({"rama": RAMA, "agente": "claude", "modelo": "opus"}, "dos"))
        self.assertRegex(self.cuerpo(), r"\AAntes\s+Después\n\n<!-- agent-cloud:inicio ")
        self.assertEqual(self.cuerpo().count("### Rama"), 1)
        # Repetir lo mismo no hace crecer el texto.
        largo = len(self.cuerpo())
        self.assertLanzado(self.orden("--model", "opus", "dos"), 3)
        self.assertEqual(len(self.cuerpo()), largo)

    def test_marcas_ajenas_en_el_issue(self):
        """Las de un solo lado y las que no casan se quedan donde están y no cambian lo que se lee."""
        cuerpo = ("<!-- agent-cloud:inicio 0123456789abcdef -->\n\n### Rama\n\nmain\n\n### Prompt\n\nmalo\n\n"
                  "<!-- agent-cloud:fin fedcba9876543210 -->")
        self.issue(cuerpo)
        self.assertLanzado(self.orden("bueno"))
        self.assertTrue(self.cuerpo().startswith(cuerpo + "\n\n"))
        self.assertEqual(self.peticion()[1], "bueno")

    def test_fallos_en_la_rama_de_un_issue(self):
        self.issue(labels=[{"name": "agent-cloud"}])
        for falla, esperado in (("PATCH", "no se ha lanzado nada"), ("DELETE", "quitar la etiqueta"),
                                ("POST", "ponle la etiqueta")):
            with self.subTest(falla=falla):
                resultado = self.orden("x", FALSO_FALLA="api --method " + falla)
                self.assertEqual((resultado.returncode, resultado.stdout), (1, ""))
                self.assertIn(esperado, resultado.stderr)
                self.assertNotIn("quedado cread", resultado.stderr)
                self.assertEqual(self.lanzados(), 0)

    def test_issue_que_no_vale(self):
        self.rama(RAMA)
        self.assertNoLanzado(self.orden("x"), 1, "no existe")
        self.issue(state="closed")
        self.assertNoLanzado(self.orden("x"), 1, "está cerrado")
        self.issue(pull_request={"url": "x"})
        self.assertNoLanzado(self.orden("x"), 1, "pull request")

    def test_autor_sin_permiso_de_escritura(self):
        self.issue(user={"login": "ajeno"})  # GitHub no lo conoce: 404.
        self.assertNoLanzado(self.orden("x"), 1, "(ajeno) no tiene permiso de escritura")
        self.issue()
        for permiso in ("read", "none"):
            with self.subTest(permiso=permiso):
                self.assertNoLanzado(self.orden("x", FALSO_PERMISO=permiso), 1,
                                     "(autor) no tiene permiso de escritura")
        self.assertNoLanzado(self.orden("x", FALSO_FALLA="api repos/dueno/repo/collaborators"), 1,
                             "no ha podido consultar")
        self.assertLanzado(self.orden("x", FALSO_PERMISO="admin"))

    def test_otra_rama(self):
        for rama in ("feature/x", "issue_7", "issue_x_7", "mi_issue_7_algo"):
            with self.subTest(rama=rama):
                self.rama(rama)
                self.assertNoLanzado(self.orden("x"), 1, "Lánzalo desde master")

    def test_agente_y_modelo(self):
        casos = ((["--model", "opus"], "claude", "opus"),
                 (["--agent=opencode", "--model=opencode/big-pickle"], "opencode", "opencode/big-pickle"))
        for opciones, agente, modelo in casos:
            with self.subTest(agente=agente):
                self.issue()
                self.orden(*opciones, "Haz algo")
                salidas, _ = self.peticion()
                self.assertEqual((salidas["agente"], salidas["modelo"]), (agente, modelo))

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
                self.issue()
                self.assertEqual(self.orden(prompt).returncode, 0)
                salidas, leido = self.peticion()
                self.assertEqual(salidas, {"rama": RAMA, "agente": "claude", "modelo": "sonnet"})
                self.assertEqual(leido, prompt)
                self.assertFalse(os.path.exists(testigo))

    def test_prompt_que_empieza_por_guion(self):
        self.issue()
        self.assertNoLanzado(self.orden("- uno"), 2, "'--'")
        self.assertLanzado(self.orden("--", "- uno"))
        self.assertEqual(self.peticion()[1], "- uno")

    def test_titulo(self):
        self.assertLanzado(self.orden("\n\n  " + "ñ" * 100 + "  \nsegunda"))
        self.assertIn("--title=" + "ñ" * 79 + "…", self.argumentos())

    def test_titulo_de_un_plan(self):
        self.assertLanzado(self.orden(
            "/do-plan-aplicar /agents_plans/20261229-210258-0-aplicar-planes-en-tres-sitios/tareas-002.md"))
        self.assertIn("--title=Aplicar planes en tres sitios", self.argumentos())
        self.assertIn("issue_7_aplicar_planes_tres_sitios", self.ramas_en_origin())

    def test_slug(self):
        casos = (("Hay que crear una nueva pantalla de login", "crear_nueva_pantalla_login"),
                 ("¡AÑADIR Ámbito, pingüino y opción * (v2)!", "anadir_ambito_pinguino_opcion_v2"),
                 ("Pin\u0303a cafe\u0301", "pina_cafe"), ("uno dos tres cuatro cinco seis", "uno_dos_tres_cuatro_cinco"),
                 ("a" * 300, "a" * 60), ("$(id) `id`; -x", "id_id_x"), ("de la", "trabajo"), ("日本", "trabajo"))
        for idioma in ("C", "C.UTF-8"):
            for titulo, esperado in casos:
                with self.subTest(titulo=titulo, idioma=idioma):
                    slug = subprocess.run(["bash", "-euc", 'source "$1"; ac_slug "$2"', "-", SLUG, titulo],
                                          capture_output=True, text=True, check=True, cwd=RAIZ,
                                          env={**os.environ, "LC_ALL": idioma}).stdout
                    self.assertEqual(slug, esperado)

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
                self.assertNoLanzado(self.orden(*argumentos), 2, esperado)

    def test_comprobar_sin_lanzar(self):
        """--check no mira lo pendiente de commitear ni toca nada."""
        self.escribir("proyecto/nuevo", "x")
        resultado = self.orden("--check")
        self.assertEqual((resultado.returncode, resultado.stdout, resultado.stderr),
                         (0, "agent-cloud se puede usar en la rama master\n", ""))
        self.git("switch", "--quiet", "-c", "issue_7_sin_subir")
        self.assertEqual(self.orden("--check").returncode, 0)
        self.assertNoLanzado(self.orden("--check", FALSO_SIN_WORKFLOW="1"), 1, "--con-agent-cloud")
        self.assertNoLanzado(self.orden("--check", FALSO_WORKFLOW=COMPARTIDO), 1, "no arranca con sus issues")
        self.assertNoLanzado(self.orden("--check", "x"), 2, "--check va sola")
        self.git("switch", "--quiet", "-c", "otra")
        self.assertNoLanzado(self.orden("--check"), 1, "Lánzalo desde master")
        self.git("remote", "set-url", "origin", "https://gitlab.com/dueno/repo.git")
        self.assertNoLanzado(self.orden("--check"), 1, "no es de GitHub")

    def test_ayuda(self):
        resultado = self.orden("--help", en=self.carpeta)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertIn("Códigos de salida", resultado.stdout)

    def test_por_su_enlace(self):
        os.symlink(os.path.abspath(ORDEN), self.ruta("bin/agent-cloud.sh"))
        self.assertLanzado(self.orden("x", orden=self.ruta("bin/agent-cloud.sh")))

    def test_sin_gh(self):
        os.mkdir(self.ruta("solo"))
        for programa in ("bash", "env", "git", "dirname", "readlink"):
            origen = subprocess.check_output(["which", programa], text=True).strip()
            os.symlink(origen, self.ruta("solo/" + programa))
        self.assertNoLanzado(self.orden("x", PATH=self.ruta("solo")), 1, "no se encuentra gh")

    def test_fuera_de_un_repositorio(self):
        self.assertNoLanzado(self.orden("x", en=self.carpeta, GIT_CEILING_DIRECTORIES=self.carpeta),
                            1, "no es de un repositorio")

    def test_origin_que_no_es_de_github(self):
        for url in ("https://gitlab.com/dueno/repo.git", "https://github.com.example.org/dueno/repo",
                    "git@example.org:github.com/repo.git"):
            with self.subTest(url=url):
                self.git("remote", "set-url", "origin", url)
                self.assertNoLanzado(self.orden("x"), 1, "no es de GitHub")

    def test_sin_sesion_o_sin_workflow(self):
        self.assertNoLanzado(self.orden("x", FALSO_SIN_SESION="1"), 1, "gh auth login")
        self.assertNoLanzado(self.orden("x", FALSO_SIN_WORKFLOW="1"), 1, "--con-agent-cloud")

    def test_head_suelta(self):
        self.git("switch", "--quiet", "--detach")
        self.assertNoLanzado(self.orden("x"), 1, "HEAD suelta")

    def test_rama_sin_subir(self):
        self.git("switch", "--quiet", "-c", RAMA)
        self.assertNoLanzado(self.orden("x"), 1, "git push -u origin " + RAMA)

    def test_no_vale_una_rama_que_solo_acaba_igual(self):
        self.git("push", "--quiet", "origin", "master:refs/heads/x/" + RAMA)
        self.git("switch", "--quiet", "-c", RAMA)
        self.assertNoLanzado(self.orden("x"), 1, "no está en origin")

    def test_commits_sin_subir(self):
        self.commit("dos")
        self.assertNoLanzado(self.orden("x"), 1, "git push origin master")

    def test_origin_por_delante(self):
        otro = self.ruta("otro")
        self.issue()
        self.git("clone", "--quiet", "-b", RAMA, self.origen, otro, en=self.carpeta)
        self.git("commit", "--quiet", "--allow-empty", "-m", "ajeno", en=otro)
        self.git("push", "--quiet", en=otro)
        self.assertLanzado(self.orden("x"))
        os.remove(self.ruta("llamadas"))
        self.commit("mio")
        self.assertNoLanzado(self.orden("x"), 1, "commits sin subir")

    def test_cambios_sin_commitear(self):
        self.escribir("proyecto/nuevo.txt", "x")
        self.assertNoLanzado(self.orden("x"), 1, "nuevo.txt")
        self.git("add", ".")
        self.assertNoLanzado(self.orden("x"), 1, "sin commitear")


if __name__ == "__main__":
    unittest.main()
