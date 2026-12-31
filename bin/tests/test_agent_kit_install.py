"""Tests de agent-kit-install.py. Solo biblioteca estándar:

    python3 -m unittest discover -s bin/tests

Cada test monta en un directorio temporal un kit falso (con una copia del instalador, para
que su KIT sea el falso), un HOME y un proyecto con git. El instalador se lanza con
subprocess; lo que necesita terminal (menús, preguntas) o parchear la red se prueba
importando el módulo y llamando a main() en el mismo proceso con HOME, XDG_DATA_HOME y la
carpeta actual temporales. Nunca toca la red, el HOME real ni el kit real.
"""
import contextlib
import hashlib
import importlib.util
import io
import itertools
import json
import ntpath
import os
import posixpath
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

INSTALADOR = Path(__file__).resolve().parent.parent.parent / "lib" / "agent-kit-install.py"
REAL_HOME = Path(os.path.expanduser("~"))
REAL_KIT = INSTALADOR.parents[1]

# Lo que hay en el HOME real y en el kit real antes de los tests, para comprobar al final
# que no se ha tocado (setUpModule / tearDownModule).
_ANTES = None


def _foto_real():
    r = {}
    for nombre in (".claude/skills", ".claude/agents", ".local/bin"):
        d = REAL_HOME / nombre
        r[nombre] = (
            sorted((e.name, os.readlink(str(e)) if e.is_symlink() else None) for e in d.iterdir())
            if d.is_dir()
            else None
        )
    h = REAL_KIT / ".git" / "hooks"
    r["hooks"] = sorted(e.name for e in h.iterdir()) if h.is_dir() else None
    return r


def setUpModule():
    global _ANTES
    _ANTES = _foto_real()


def tearDownModule():
    if _foto_real() != _ANTES:
        raise AssertionError("Los tests han tocado el HOME o el kit reales")


def escribir(ruta, texto="", ejecutable=False):
    ruta = Path(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(texto, encoding="utf-8")
    if ejecutable:
        ruta.chmod(ruta.stat().st_mode | 0o111)
    return ruta


def es_ejecutable(ruta):
    return bool(os.stat(str(ruta)).st_mode & stat.S_IXUSR)


PROGRAMAS_FALSOS = {
    "node": "v24.0.0", "npm": "", "pnpm": "", "just": "just 1.59.0", "playwright-cli": "", "glab": "", "herdr": "",
    "javac": "javac 25.0.1", "mvn": "", "ng": "", "nest": "", "sbx": "",
    "claude": '{"loggedIn": true}',
}

# Lo del ordenador donde se pasan los tests (también una VM de agent-sandbox o GitHub Actions) que no deben ver
VARIABLES_FUERA = (
    "JAVA_HOME", "GITHUB_PATH", "GITHUB_ENV", "NPM_CONFIG_PREFIX", "AGENT_KIT_SITIO", "GITHUB_ACTIONS",
)


def script_marca(carpeta):
    """Un .instalar.py que se apunta en MARCA_REQ al instalar y dice con --check si ya lo ha hecho."""
    return (
        "import os, sys\n"
        "hecho = os.path.join(%r, os.path.basename(__file__) + '.hecho')\n"
        "if '--check' in sys.argv: sys.exit(0 if os.path.exists(hecho) else 1)\n"
        "open(hecho, 'w').close()\n"
        "with open(os.environ['MARCA_REQ'], 'a') as f:\n"
        "    f.write(os.path.basename(__file__) + '\\n')\n"
    ) % str(carpeta)


PLANTILLA_AGENT_CLOUD = (
    ".github/ISSUE_TEMPLATE/agent-cloud.yml",
    ".github/actions/agent-cloud-preparar/action.yml",
    ".github/workflows/agent-cloud.yml",
)


@unittest.skipIf(os.name == "nt", "los tests usan enlaces simbólicos y rutas de unix")
class Base(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.base = Path(os.path.realpath(self._tmp.name))
        self.home = self.base / "home"
        self.home.mkdir()
        self.xdg = self.base / "xdg"
        self.xdg.mkdir()
        self.xdg_config = self.base / "xdg-config"
        self.xdg_config.mkdir()
        self.proj = self.base / "proyecto"
        self.proj.mkdir()
        subprocess.run(["git", "init", "-q"], cwd=str(self.proj), check=True)
        self.kit = self.crear_kit(self.base / "kit")
        self.marca = self.base / "marca-requisitos.txt"
        # Todos los programas que mira el instalador, falsos y delante del PATH: así ya están y ningún test
        # llega a la red. Quien prueba que falta uno lo borra (y usa un PATH sin los reales).
        self.sin_docker = self.base / "sin-docker"
        for nombre, salida in PROGRAMAS_FALSOS.items():
            escribir(self.sin_docker / nombre, "#!/bin/sh\necho '%s'\n" % salida, True)
        escribir(self.home / ".gitconfig", "[user]\n\tname = x\n\temail = x@x\n")
        os.symlink(shutil.which("git"), str(self.sin_docker / "git"))
        # Un docker sin imágenes delante del PATH: el instalador las mira, y no debe ver las reales.
        escribir(self.sin_docker / "docker", "#!/bin/sh\nexit 0\n", True)
        # Y un gh con sesión en el que falla lo demás: ningún test debe llegar a GitHub con el gh real.
        escribir(self.sin_docker / "gh", "#!/bin/sh\n[ \"$1 $2\" = 'auth token' ]\n", True)

    def path_de_prueba(self):
        return str(self.sin_docker) + os.pathsep + os.environ.get("PATH", "")

    # Kit falso

    def crear_kit(self, kit):
        kit.mkdir()
        (kit / "lib").mkdir(parents=True)
        codigo = INSTALADOR.read_text(encoding="utf-8")
        self.sitio = self.base / "agent-kit-sitio"  # la marca de la VM, para no mirar la de verdad
        escribir(kit / "lib" / "agent-kit-install.py", codigo.replace("/etc/agent-kit-sitio", str(self.sitio)))
        for grupo in ("global", "java", "angular"):
            for n in (1, 2):
                escribir(kit / "skills" / grupo / ("s-%s-%d" % (grupo, n)) / "SKILL.md", "# skill\n")
        escribir(kit / "agents" / "global" / "a-global.md", "# agente\n")
        escribir(kit / "agents" / "global" / "AGENTS.md", "# documentación, no es un agente\n")
        escribir(kit / "agents" / "java" / "a-java.md", "# agente\n")
        escribir(kit / "human-markdown" / "human-markdown.sh", "#!/bin/sh\n", True)
        escribir(kit / "human-markdown" / "lib" / "pre-commit", "#!/bin/sh\n", True)
        escribir(kit / "agent-sandbox" / "agent-sandbox.sh", "#!/bin/sh\n", True)
        escribir(kit / "agent-cloud" / "agent-cloud.sh", "#!/bin/sh\n", True)
        for ruta in PLANTILLA_AGENT_CLOUD:
            escribir(kit / "agent-cloud" / "plantilla" / ruta, "# plantilla %s\n" % ruta)
        subprocess.run(["git", "init", "-q"], cwd=str(kit), check=True)
        return kit

    # Entorno

    def entorno(self, **extra):
        env = dict(os.environ)
        for k in list(env):
            if k.startswith("GIT_"):
                del env[k]
        env["HOME"] = str(self.home)
        env["XDG_DATA_HOME"] = str(self.xdg)
        env["XDG_CONFIG_HOME"] = str(self.xdg_config)
        env["MARCA_REQ"] = str(self.marca)
        env["PATH"] = self.path_de_prueba()
        for k in VARIABLES_FUERA:
            env.pop(k, None)
        env.update(extra)
        return env

    def lanzar(self, *args, cwd=None, kit=None, **env):
        """Lanza el instalador del kit falso con subprocess, sin terminal."""
        kit = kit or self.kit
        return subprocess.run(
            [sys.executable, str(kit / "lib" / "agent-kit-install.py")] + list(args),
            cwd=str(cwd or self.proj),
            env=self.entorno(**env),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            universal_newlines=True,
        )

    def cargar(self, kit=None):
        """Importa el instalador del kit falso como módulo."""
        kit = kit or self.kit
        spec = importlib.util.spec_from_file_location(
            "agent_kit_install_%d" % id(self), str(kit / "lib" / "agent-kit-install.py")
        )
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod

    def en_proceso(self, argv, entradas=(), tty=True, cwd=None, mod=None, **parches):
        """Lanza main() importado, en la carpeta cwd (por defecto, el proyecto), con HOME,
        XDG_DATA_HOME y XDG_CONFIG_HOME temporales y las respuestas dadas como entrada de terminal (las que falten, Intro).
        Devuelve (código, salida, avisos)."""
        mod = mod or self.cargar()
        out, err = io.StringIO(), io.StringIO()
        antes = os.getcwd()
        entorno = {
            "HOME": str(self.home),
            "XDG_DATA_HOME": str(self.xdg),
            "XDG_CONFIG_HOME": str(self.xdg_config),
            "MARCA_REQ": str(self.marca),
            "PATH": self.path_de_prueba(),
        }
        with contextlib.ExitStack() as pila:
            pila.enter_context(mock.patch.dict(os.environ, entorno))
            for k in VARIABLES_FUERA:
                os.environ.pop(k, None)
            pila.enter_context(mock.patch("builtins.input", side_effect=itertools.chain(entradas, itertools.repeat(""))))
            pila.enter_context(mock.patch.object(mod, "interactivo", return_value=tty))
            for nombre, valor in parches.items():
                pila.enter_context(mock.patch.object(mod, nombre, **valor))
            pila.enter_context(contextlib.redirect_stdout(out))
            pila.enter_context(contextlib.redirect_stderr(err))
            os.chdir(str(cwd or self.proj))
            try:
                codigo = mod.main(list(argv))
            finally:
                os.chdir(antes)
        return codigo, out.getvalue(), err.getvalue()

    def en_maquina(self, argv, sistema="Linux", maquina="x86_64", permisos=(), **kw):
        """Lanza main() como si la máquina fuera esa (sin terminal y sin ningún programa en el PATH:
        no hay docker ni sbx ni python que mirar). permisos sustituye a PERMISOS_SANDBOX, para no mirar los de
        la máquina de verdad; sin nada, están todos puestos."""
        mod = kw.pop("mod", None) or self.cargar()
        with mock.patch.object(mod.platform, "system", return_value=sistema), mock.patch.object(
            mod.platform, "machine", return_value=maquina
        ), mock.patch.object(mod.shutil, "which", return_value=None), mock.patch.object(
            mod, "programas_necesarios", return_value=[]
        ), mock.patch.object(mod, "requisitos_que_faltan", return_value=[]), mock.patch.object(mod, "PERMISOS_SANDBOX", permisos):
            return self.en_proceso(argv, tty=False, mod=mod, **kw)

    # Comprobaciones

    def assertEnlace(self, enlace, destino):
        enlace = Path(enlace)
        self.assertTrue(enlace.is_symlink(), "%s no es un enlace" % enlace)
        self.assertEqual(os.path.realpath(str(enlace)), os.path.realpath(str(destino)))

    def assertNoExiste(self, ruta):
        self.assertFalse(os.path.lexists(str(ruta)), "%s no debería existir" % ruta)

    def nombres(self, carpeta):
        carpeta = Path(carpeta)
        return sorted(p.name for p in carpeta.iterdir()) if carpeta.is_dir() else []

    def exclude(self):
        """El .gitignore del proyecto, donde van los enlaces ('' si no existe)."""
        ruta = self.proj / ".gitignore"
        return ruta.read_text(encoding="utf-8") if ruta.is_file() else ""

    def lineas_marca(self):
        return self.marca.read_text().splitlines() if self.marca.exists() else []


class GlobalesTest(Base):
    def test_enlaza_los_globales_y_nada_mas(self):
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        skills = self.home / ".claude" / "skills"
        agents = self.home / ".claude" / "agents"
        self.assertEqual(self.nombres(skills), ["s-global-1", "s-global-2"])
        self.assertEqual(self.nombres(agents), ["a-global.md"])  # AGENTS.md no es un agente
        self.assertEnlace(skills / "s-global-1", self.kit / "skills" / "global" / "s-global-1")
        self.assertEnlace(agents / "a-global.md", self.kit / "agents" / "global" / "a-global.md")
        self.assertNoExiste(self.proj / ".claude")

    def test_quita_el_enlace_al_kit_que_ya_no_existe_y_respeta_los_ajenos(self):
        skills = self.home / ".claude" / "skills"
        skills.mkdir(parents=True)
        os.symlink(str(self.kit / "skills" / "global" / "borrado"), str(skills / "borrado"))
        os.symlink(str(self.kit / "skills" / "java" / "s-java-1"), str(skills / "de-otro-grupo"))
        ajeno = self.base / "ajeno"
        ajeno.mkdir()
        os.symlink(str(ajeno), str(skills / "ajeno"))
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNoExiste(skills / "borrado")
        self.assertNoExiste(skills / "de-otro-grupo")  # es del kit pero ya no es global
        self.assertTrue((skills / "ajeno").is_symlink())
        self.assertIn("s-global-1", self.nombres(skills))
        self.assertIn("- borrado", r.stdout)

    def test_se_puede_repetir(self):
        self.lanzar("--update")
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn("+ s-global-1", r.stdout)
        self.assertEqual(r.stderr, "")

    def test_enlace_del_kit_a_otra_carpeta_se_rehace(self):
        skills = self.home / ".claude" / "skills"
        skills.mkdir(parents=True)
        os.symlink(str(self.kit / "skills" / "java" / "s-java-1"), str(skills / "s-global-1"))
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(skills / "s-global-1", self.kit / "skills" / "global" / "s-global-1")
        self.assertIn("~ s-global-1", r.stdout)

    def test_solo_globales_si_se_lanza_desde_home(self):
        r = self.lanzar(cwd=self.home)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("Estás en $HOME", r.stdout)
        self.assertNoExiste(self.home / "agents.config.json")
        self.assertNoExiste(self.home / ".claude" / ".claude")

    def test_el_kit_vale_como_proyecto(self):
        carpeta = self.kit / "app"
        carpeta.mkdir()
        r = self.lanzar("--groups", "java", "--no-config", cwd=carpeta)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn("Estás en el repositorio del kit", r.stdout)
        self.assertEnlace(carpeta / ".claude" / "skills" / "s-java-1", self.kit / "skills" / "java" / "s-java-1")

    def test_hook_post_merge_y_comando_propio(self):
        (self.home / ".bashrc").write_text("# mi bashrc\n")
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        hook = self.kit / ".git" / "hooks" / "post-merge"
        self.assertTrue(es_ejecutable(hook))
        self.assertIn('"%s/agent-kit-install.sh" --update' % self.kit, hook.read_text())
        self.assertEnlace(self.home / ".local" / "bin" / "agent-kit-install.sh", self.kit / "agent-kit-install.sh")
        bashrc = (self.home / ".bashrc").read_text()
        self.assertIn("# mi bashrc", bashrc)
        self.assertEqual(bashrc.count('export PATH="$HOME/.local/bin:$PATH"'), 1)
        # Una segunda vez no repite el bloque
        self.lanzar("--update")
        self.assertEqual((self.home / ".bashrc").read_text().count('export PATH="$HOME/.local/bin:$PATH"'), 1)

    def test_no_pisa_un_hook_post_merge_existente(self):
        hook = escribir(self.kit / ".git" / "hooks" / "post-merge", "#!/bin/sh\necho mio\n", True)
        self.lanzar("--update")
        self.assertEqual(hook.read_text(), "#!/bin/sh\necho mio\n")

    def test_rehace_el_hook_post_merge_con_el_lanzador_en_bin(self):
        hook = escribir(
            self.kit / ".git" / "hooks" / "post-merge",
            '#!/bin/sh\nexec "%s/bin/agent-kit-install.sh" --solo-global\n' % self.kit, True)
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(hook.read_text(), '#!/bin/sh\nexec "%s/agent-kit-install.sh" --update\n' % self.kit)
        self.assertTrue(es_ejecutable(hook))

    def test_solo_global_sigue_valiendo_y_cambia_el_hook_que_la_llama(self):
        # Los hooks ya instalados la llaman tras el git pull que trae este instalador
        hook = escribir(
            self.kit / ".git" / "hooks" / "post-merge",
            '#!/bin/sh\nexec "%s/agent-kit-install.sh" --solo-global\n' % self.kit, True)
        r = self.lanzar("--solo-global")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(hook.read_text(), '#!/bin/sh\nexec "%s/agent-kit-install.sh" --update\n' % self.kit)
        self.assertNotIn("--solo-global", self.lanzar("--help").stdout)

    def test_rehace_el_enlace_colgante_al_lanzador_en_bin(self):
        bin_dir = self.home / ".local" / "bin"
        bin_dir.mkdir(parents=True)
        os.symlink(str(self.kit / "bin" / "agent-kit-install.sh"), str(bin_dir / "agent-kit-install.sh"))  # ya no existe
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(bin_dir / "agent-kit-install.sh", self.kit / "agent-kit-install.sh")

    def test_opcion_desconocida_da_error(self):
        r = self.lanzar("--no-existe")
        self.assertEqual(r.returncode, 1)
        self.assertIn("Opción desconocida", r.stderr)
        self.assertIn("--human-markdown", r.stderr)  # la ayuda
        self.assertIn("--agent-sandbox", r.stderr)
        self.assertNoExiste(self.home / ".claude")


class GruposTest(Base):
    def test_grupos_java_y_angular(self):
        r = self.lanzar("--groups", "java,angular", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.nombres(self.proj / ".claude" / "skills"), ["s-angular-1", "s-angular-2", "s-java-1", "s-java-2"])
        self.assertEqual(self.nombres(self.proj / ".claude" / "agents"), ["a-java.md"])
        self.assertEnlace(self.proj / ".claude" / "skills" / "s-java-1", self.kit / "skills" / "java" / "s-java-1")
        self.assertEnlace(self.proj / ".claude" / "agents" / "a-java.md", self.kit / "agents" / "java" / "a-java.md")

    def test_grupos_con_igual_y_con_espacios(self):
        r = self.lanzar("--groups=java", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.nombres(self.proj / ".claude" / "skills"), ["s-java-1", "s-java-2"])
        r = self.lanzar("--groups", "java angular", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(len(self.nombres(self.proj / ".claude" / "skills")), 4)

    def test_grupos_vacio_quita_los_enlaces_del_kit(self):
        self.lanzar("--groups", "java,angular", "--no-config")
        ajeno = self.base / "ajeno"
        ajeno.mkdir()
        os.symlink(str(ajeno), str(self.proj / ".claude" / "skills" / "ajeno"))
        r = self.lanzar("--groups", "", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.nombres(self.proj / ".claude" / "skills"), ["ajeno"])
        self.assertEqual(self.nombres(self.proj / ".claude" / "agents"), [])

    def test_cambiar_de_grupos_quita_los_desmarcados(self):
        self.lanzar("--groups", "java", "--no-config")
        r = self.lanzar("--groups", "angular", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.nombres(self.proj / ".claude" / "skills"), ["s-angular-1", "s-angular-2"])
        self.assertEqual(self.nombres(self.proj / ".claude" / "agents"), [])

    def test_grupo_inexistente_da_error(self):
        r = self.lanzar("--groups", "java,nope", "--no-config")
        self.assertEqual(r.returncode, 1)
        self.assertIn("El grupo 'nope' no existe", r.stderr)
        self.assertNoExiste(self.proj / ".claude")

    def test_global_no_es_un_grupo_de_proyecto(self):
        r = self.lanzar("--groups", "global", "--no-config")
        self.assertEqual(r.returncode, 1)
        self.assertIn("El grupo 'global' no existe", r.stderr)

    def test_sin_terminal_y_sin_grupos_ni_config_mantiene_lo_instalado(self):
        self.lanzar("--groups", "java", "--no-config")
        r = self.lanzar("--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("sin agents.config.json no se sabe qué grupos lleva el proyecto", r.stderr)
        self.assertEqual(self.nombres(self.proj / ".claude" / "skills"), ["s-java-1", "s-java-2"])

    def test_grupo_solo_de_agentes(self):
        escribir(self.kit / "agents" / "soloagentes" / "x.md", "# x\n")
        r = self.lanzar("--groups", "soloagentes", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.nombres(self.proj / ".claude" / "agents"), ["x.md"])

    def test_avisa_si_un_elemento_de_proyecto_es_tambien_global(self):
        escribir(self.kit / "skills" / "java" / "s-global-1" / "SKILL.md", "# repetido\n")
        r = self.lanzar("--groups", "java", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("'s-global-1' es también global", r.stderr)


class EnlacesAjenosTest(Base):
    def test_carpeta_real_y_enlace_ajeno_en_el_proyecto_se_dejan_y_se_avisa(self):
        skills = self.proj / ".claude" / "skills"
        agents = self.proj / ".claude" / "agents"
        (skills / "s-java-1").mkdir(parents=True)
        (skills / "s-java-1" / "mio.txt").write_text("mío")
        agents.mkdir(parents=True)
        ajeno = self.base / "otro.md"
        ajeno.write_text("otro")
        os.symlink(str(ajeno), str(agents / "a-java.md"))
        r = self.lanzar("--groups", "java", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse((skills / "s-java-1").is_symlink())
        self.assertEqual((skills / "s-java-1" / "mio.txt").read_text(), "mío")
        self.assertEqual(os.readlink(str(agents / "a-java.md")), str(ajeno))
        self.assertIn("no es un enlace", r.stderr)
        self.assertIn("es un enlace a %s: no lo toco" % ajeno, r.stderr)
        # El otro skill sí se enlaza, y lo ajeno no entra en el exclude
        self.assertEnlace(skills / "s-java-2", self.kit / "skills" / "java" / "s-java-2")
        self.assertNotIn("/.claude/skills/s-java-1\n", self.exclude())
        self.assertNotIn("a-java.md", self.exclude())
        self.assertIn("/.claude/skills/s-java-2\n", self.exclude())

    def test_carpeta_real_en_los_globales_se_deja(self):
        escribir(self.kit / "skills" / "global" / "s-global-1.instalar.py", script_marca(self.base))
        (self.home / ".claude" / "skills" / "s-global-1").mkdir(parents=True)
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse((self.home / ".claude" / "skills" / "s-global-1").is_symlink())
        self.assertIn("no es un enlace", r.stderr)


class ExcludeTest(Base):
    def test_bloque_de_gitignore(self):
        (self.proj / ".gitignore").write_text("# lo mío\n*.log\n")
        r = self.lanzar("--groups", "java", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        texto = self.exclude()
        esperado = (
            "# lo mío\n*.log\n"
            "# >>> agent-kit (lo gestiona agent-kit-install.sh, no editar) >>>\n"
            "/.claude/agents/a-java.md\n"
            "/.claude/skills/s-java-1\n"
            "/.claude/skills/s-java-2\n"
            "# <<< agent-kit <<<\n"
        )
        self.assertEqual(texto, esperado)
        # Repetir no cambia nada
        self.lanzar("--groups", "java", "--no-config")
        self.assertEqual(self.exclude(), esperado)

    def test_el_bloque_se_actualiza_y_desaparece_al_quitar_los_grupos(self):
        self.lanzar("--groups", "java", "--no-config")
        self.lanzar("--groups", "angular", "--no-config")
        texto = self.exclude()
        self.assertIn("/.claude/skills/s-angular-1\n", texto)
        self.assertNotIn("s-java", texto)
        self.assertNotIn("a-java", texto)
        self.lanzar("--groups", "", "--no-config")
        self.assertNotIn("agent-kit", self.exclude())
        self.assertNotIn(".claude", self.exclude())

    def test_git_ignora_los_enlaces(self):
        self.lanzar("--groups", "java", "--no-config")
        r = subprocess.run(
            ["git", "status", "--porcelain", "-uall"], cwd=str(self.proj), stdout=subprocess.PIPE, universal_newlines=True
        )
        self.assertEqual(r.stdout, "?? .gitignore\n")  # solo el .gitignore, que sí se commitea

    def test_quita_el_bloque_antiguo_de_info_exclude(self):
        exclude = self.proj / ".git" / "info" / "exclude"
        exclude.parent.mkdir(parents=True, exist_ok=True)
        exclude.write_text(
            "# lo mío\n*.log\n"
            "# >>> agent-kit (lo gestiona agent-kit-install.sh, no editar) >>>\n"
            "/.claude/skills/s-java-1\n"
            "# <<< agent-kit <<<\n"
        )
        r = self.lanzar("--groups", "java", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(exclude.read_text(), "# lo mío\n*.log\n")
        self.assertIn("/.claude/skills/s-java-1\n", self.exclude())

    def test_el_gitignore_vacio_se_borra(self):
        self.lanzar("--groups", "java", "--no-config")
        self.assertTrue((self.proj / ".gitignore").is_file())
        self.lanzar("--groups", "", "--no-config")
        self.assertFalse((self.proj / ".gitignore").exists())

    def test_avisa_si_un_enlace_ya_esta_commiteado(self):
        self.lanzar("--groups", "java", "--no-config")
        env = {"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@t"}
        subprocess.run(["git", "add", "-f", ".claude/skills/s-java-1"], cwd=str(self.proj), check=True)
        subprocess.run(["git", "commit", "-q", "-m", "x"], cwd=str(self.proj), env=dict(os.environ, **env), check=True)
        r = self.lanzar("--groups", "java", "--no-config")
        self.assertIn(".claude/skills/s-java-1 ya está commiteado", r.stderr)

    def test_sin_git_no_hay_gitignore(self):
        otra = self.base / "sin-git"
        otra.mkdir()
        r = self.lanzar("--groups", "java", "--no-config", cwd=otra)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.nombres(otra / ".claude" / "skills"), ["s-java-1", "s-java-2"])


class ConfigTest(Base):
    def preguntas_config(self, *respuestas):
        return [""] + list(respuestas) + ["-"]  # ¿instalar proyecto? sí; las cuatro preguntas; ningún grupo

    def test_crea_agents_config_json_con_las_cuatro_preguntas(self):
        codigo, out, err = self.en_proceso([], self.preguntas_config("github", "main", "docs/wiki", "docs/planes"))
        self.assertEqual(codigo, 0, err)
        ruta = self.proj / "agents.config.json"
        texto = ruta.read_text(encoding="utf-8")
        self.assertEqual(
            texto,
            '{\n    "repositorio": "github",\n    "ramaPrincipalDesarrollo": "main",\n'
            '    "wiki": "docs/wiki",\n    "planes": "docs/planes",\n'
            '    "logongas/agent-kit": {\n        "grupos": [],\n        "aplicaciones": []\n    }\n}\n',
        )
        self.assertTrue((self.proj / "docs" / "wiki" / "index.md").is_file())
        self.assertTrue((self.proj / "docs" / "planes" / ".gitkeep").is_file())

    def test_valores_por_defecto_con_intro(self):
        codigo, out, err = self.en_proceso([], self.preguntas_config("", "", "", ""))
        self.assertEqual(codigo, 0, err)
        datos = json.loads((self.proj / "agents.config.json").read_text(encoding="utf-8"))
        self.assertEqual(
            datos,
            {
                "repositorio": "gitlab",
                "ramaPrincipalDesarrollo": "develop",
                "wiki": "agents_wiki",
                "planes": "agents_plans",
                "logongas/agent-kit": {"grupos": [], "aplicaciones": []},
            },
        )
        self.assertEqual(list(datos), ["repositorio", "ramaPrincipalDesarrollo", "wiki", "planes", "logongas/agent-kit"])
        self.assertEqual((self.proj / "agents_wiki" / "index.md").read_text(encoding="utf-8").splitlines()[0], "# Wiki de proyecto")
        self.assertTrue((self.proj / "agents_plans" / ".gitkeep").is_file())

    def test_el_repositorio_por_defecto_sale_de_origin(self):
        subprocess.run(["git", "remote", "add", "origin", "git@github.com:x/y.git"], cwd=str(self.proj), check=True)
        codigo, out, err = self.en_proceso([], self.preguntas_config("", "", "", ""))
        self.assertEqual(codigo, 0, err)
        self.assertEqual(json.loads((self.proj / "agents.config.json").read_text())["repositorio"], "github")

    def test_el_titulo_de_la_wiki_sale_de_origin_sin_credenciales(self):
        subprocess.run(
            ["git", "remote", "add", "origin", "https://ana:s3cr3t0@github.com/x/reservas-api.git"],
            cwd=str(self.proj), check=True,
        )
        escribir(self.proj / "agents.config.json", "{}\n")
        r = self.lanzar("--groups", "")
        self.assertEqual(r.returncode, 0, r.stderr)
        texto = (self.proj / "agents_wiki" / "index.md").read_text(encoding="utf-8")
        self.assertEqual(texto.splitlines()[0], "# Wiki de reservas-api")
        self.assertNotIn("s3cr3t0", texto)

    def test_el_titulo_de_la_wiki_es_la_carpeta_si_origin_no_da_un_nombre(self):
        subprocess.run(["git", "remote", "add", "origin", "https://ana:s3cr3t0@host/"], cwd=str(self.proj), check=True)
        escribir(self.proj / "agents.config.json", "{}\n")
        r = self.lanzar("--groups", "")
        self.assertEqual(r.returncode, 0, r.stderr)
        texto = (self.proj / "agents_wiki" / "index.md").read_text(encoding="utf-8")
        self.assertEqual(texto.splitlines()[0], "# Wiki de proyecto")

    def test_repo_de_url(self):
        repo_de_url = self.cargar().repo_de_url
        for url, nombre in (
            ("https://github.com/x/app.git\n", "app"),
            ("https://github.com/x/app/", "app"),
            ("https://ana:s3cr3t0@host/x/app.git/", "app"),
            ("https://host/x/app.git?token=a/s3cr3t0", "app"),
            ("https://ana:s3cr3t0@host", ""),
            ("https://ana:s3cr3t0@host/", ""),
            ("ssh://git@host:2222/x/app.git", "app"),
            ("git@github.com:x/app.git", "app"),
            ("host:app.git", "app"),
            ("/srv/git/app.git", "app"),
            ("C:\\repos\\app.git", "app"),
            ("C:\\repos\\app\\", "app"),
            ("..", ""),
            ("", ""),
        ):
            with self.subTest(url=url):
                self.assertEqual(repo_de_url(url), nombre)

    def test_repositorio_incorrecto_vuelve_a_preguntar(self):
        codigo, out, err = self.en_proceso([], self.preguntas_config("bitbucket", "gitlab", "", "", ""))
        self.assertEqual(codigo, 0, err)
        self.assertIn("repositorio tiene que ser github o gitlab", err)
        self.assertEqual(json.loads((self.proj / "agents.config.json").read_text())["repositorio"], "gitlab")

    def test_solo_añade_su_clave_a_un_agents_config_json_existente_y_crea_sus_carpetas(self):
        escribir(self.proj / "agents.config.json", '{"wiki": "/docs/wiki", "planes": "pl"}\n')
        escribir(self.proj / "docs" / "wiki" / "index.md", "# ya existe\n")
        r = self.lanzar("--groups", "")
        self.assertEqual(r.returncode, 0, r.stderr)
        datos = json.loads((self.proj / "agents.config.json").read_text())
        self.assertEqual(datos, {"wiki": "/docs/wiki", "planes": "pl", "logongas/agent-kit": {"grupos": [], "aplicaciones": []}})
        self.assertEqual(list(datos), ["wiki", "planes", "logongas/agent-kit"])
        self.assertEqual((self.proj / "docs" / "wiki" / "index.md").read_text(), "# ya existe\n")  # no se pisa
        self.assertTrue((self.proj / "pl" / ".gitkeep").is_file())  # la ruta con / inicial parte de la raíz

    def test_valores_por_defecto_de_las_carpetas_si_faltan_en_el_config(self):
        escribir(self.proj / "agents.config.json", "{}\n")
        r = self.lanzar("--groups", "")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue((self.proj / "agents_wiki" / "index.md").is_file())
        self.assertTrue((self.proj / "agents_plans" / ".gitkeep").is_file())

    def test_config_ilegible_avisa(self):
        escribir(self.proj / "agents.config.json", "{no es json")
        r = self.lanzar("--groups", "java")
        self.assertEqual(r.returncode, 1)
        self.assertIn("no es un JSON válido", r.stderr)
        self.assertEqual((self.proj / "agents.config.json").read_text(), "{no es json")
        self.assertNoExiste(self.proj / ".claude")
        self.assertNoExiste(self.proj / "agents_wiki")

    def test_no_config_no_lo_crea(self):
        codigo, out, err = self.en_proceso(["--no-config"], ["", "-"])
        self.assertEqual(codigo, 0, err)
        self.assertNoExiste(self.proj / "agents.config.json")
        self.assertNoExiste(self.proj / "agents_wiki")

    def test_sin_terminal_avisa_de_que_no_lo_crea(self):
        r = self.lanzar()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("no tiene agents.config.json y no hay terminal", r.stderr)
        self.assertNoExiste(self.proj / "agents.config.json")

    def test_cancelar_en_las_preguntas_sale_con_error(self):
        codigo, out, err = self.en_proceso([], ["", EOFError()])
        self.assertEqual(codigo, 1)
        self.assertIn("Cancelado.", out)
        self.assertNoExiste(self.proj / "agents.config.json")

    def test_no_instalar_los_de_proyecto(self):
        codigo, out, err = self.en_proceso([], ["n"])
        self.assertEqual(codigo, 0, err)
        self.assertNoExiste(self.proj / ".claude")
        self.assertNoExiste(self.proj / "agents.config.json")
        self.assertIn("s-global-1", self.nombres(self.home / ".claude" / "skills"))


class MenuTest(Base):
    def elegir(self, entradas, marcados=("java",), disponibles=("angular", "java", "nestjs")):
        mod = self.cargar()
        out, err = io.StringIO(), io.StringIO()
        with mock.patch("builtins.input", side_effect=itertools.chain(entradas, itertools.repeat(""))), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            r = mod.elegir_grupos(list(disponibles), set(marcados))
        return r, out.getvalue(), err.getvalue()

    def test_intro_deja_los_marcados(self):
        r, out, _ = self.elegir([""])
        self.assertEqual(r, ["java"])
        self.assertIn("1) [ ] angular", out)
        self.assertIn("2) [x] java", out)
        self.assertIn("3) [ ] nestjs", out)

    def test_numeros(self):
        self.assertEqual(self.elegir(["1 3"])[0], ["angular", "nestjs"])
        self.assertEqual(self.elegir(["3 1 1"])[0], ["angular", "nestjs"])  # sin orden ni repetidos
        self.assertEqual(self.elegir(["1,2"])[0], ["angular", "java"])
        self.assertEqual(self.elegir(["  2  "])[0], ["java"])

    def test_guion_es_ninguno(self):
        self.assertEqual(self.elegir(["-"])[0], [])

    def test_numero_malo_vuelve_a_preguntar(self):
        for malo in ("4", "0", "x", "1 9", "-1"):
            r, _, err = self.elegir([malo, "2"])
            self.assertEqual(r, ["java"], malo)
            self.assertIn("no es un número de la lista (del 1 al 3)", err)

    def test_sin_grupos_no_pregunta(self):
        self.assertEqual(self.elegir([], disponibles=())[0], [])

    def test_resumen_de_cada_grupo(self):
        escribir(self.kit / "agents" / "soloagentes" / "x.md", "# x\n")
        escribir(self.kit / "skills" / "soloskill" / "s" / "SKILL.md", "# s\n")
        mod = self.cargar()
        self.assertEqual(mod.resumen_grupo("java"), "2 skills, 1 agente")
        self.assertEqual(mod.resumen_grupo("soloagentes"), "1 agente")
        self.assertEqual(mod.resumen_grupo("soloskill"), "1 skill")
        self.assertEqual(mod.resumen_grupo("nada"), "vacío")

    def test_eof_cancela(self):
        mod = self.cargar()
        with mock.patch("builtins.input", side_effect=EOFError()), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(mod.Cancelado):
                mod.elegir_grupos(["java"], set())

    def test_menu_en_main_enlaza_lo_elegido_y_no_marca_lo_enlazado(self):
        self.lanzar("--groups", "java", "--no-config")
        # Intro: se quedan los marcados; los enlazados no cuentan (solo el config) y sin config no hay ninguno
        codigo, out, err = self.en_proceso(["--no-config"], ["", ""])
        self.assertEqual(codigo, 0, err)
        self.assertIn("2) [ ] java", out)
        self.assertEqual(self.nombres(self.proj / ".claude" / "skills"), [])
        # 2: java
        codigo, out, err = self.en_proceso(["--no-config"], ["", "2"])
        self.assertEqual(codigo, 0, err)
        self.assertEqual(self.nombres(self.proj / ".claude" / "skills"), ["s-java-1", "s-java-2"])
        # 1: solo angular
        codigo, out, err = self.en_proceso(["--no-config"], ["", "1"])
        self.assertEqual(codigo, 0, err)
        self.assertEqual(self.nombres(self.proj / ".claude" / "skills"), ["s-angular-1", "s-angular-2"])
        # número malo y luego -: ninguno
        codigo, out, err = self.en_proceso(["--no-config"], ["s", "9", "-"])
        self.assertEqual(codigo, 0, err)
        self.assertIn("'9' no es un número", err)
        self.assertEqual(self.nombres(self.proj / ".claude" / "skills"), [])


class RequisitosTest(Base):
    """Los <nombre>.instalar.py que hay junto a los skills y agentes."""

    def test_cada_requisito_se_lanza_una_sola_vez_por_ejecucion(self):
        g = self.kit / "skills" / "global"
        escribir(g / "s-global-1.instalar.py", script_marca(self.base))
        os.symlink("s-global-1.instalar.py", str(g / "s-global-2.instalar.py"))  # comparten script
        escribir(self.kit / "agents" / "global" / "a-global.instalar.py", script_marca(self.base))
        escribir(self.kit / "skills" / "java" / "s-java-1.instalar.py", script_marca(self.base))
        r = self.lanzar("--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(sorted(self.lineas_marca()), ["a-global.instalar.py", "s-global-1.instalar.py"])
        # Una segunda vez ya están (lo dicen con --check): solo se lanza el del grupo nuevo
        self.lanzar("--groups", "java", "--no-config")
        self.assertEqual(self.lineas_marca()[2:], ["s-java-1.instalar.py"])

    def test_el_requisito_no_se_lanza_si_el_grupo_no_se_elige(self):
        escribir(self.kit / "skills" / "java" / "s-java-1.instalar.py", script_marca(self.base))
        self.lanzar("--groups", "angular", "--no-config")
        self.assertEqual(self.lineas_marca(), [])

    def test_requisito_que_falla_avisa_sigue_y_sale_con_error(self):
        escribir(self.kit / "skills" / "global" / "s-global-1.instalar.py", "import sys\nsys.exit(3)\n")
        r = self.lanzar("--human-markdown")
        self.assertEqual(r.returncode, 1)
        self.assertIn("s-global-1: falló skills/global/s-global-1.instalar.py", r.stderr)
        self.assertIn("No se ha podido instalar: s-global-1", r.stderr)
        self.assertIn("s-global-2", self.nombres(self.home / ".claude" / "skills"))

    def test_update_no_instala_programas_y_avisa_de_los_que_faltan(self):
        escribir(self.kit / "agents" / "global" / "a-global.instalar.py", script_marca(self.base))
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0)
        self.assertIn("Faltan programas (a-global): lanza agent-kit-install.sh", r.stderr)
        self.assertEqual(self.lineas_marca(), [])

    def test_los_instalar_py_no_son_agentes_ni_skills(self):
        escribir(self.kit / "agents" / "global" / "a-global.instalar.py", "")
        self.lanzar("--update")
        self.assertEqual(self.nombres(self.home / ".claude" / "agents"), ["a-global.md"])


class AplicacionesTest(Base):
    def setUp(self):
        super().setUp()
        self.bin = self.home / ".local" / "bin"
        self.hook = self.kit / ".git" / "hooks" / "pre-commit"

    def test_sin_con_no_se_instalan_las_aplicaciones(self):
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNoExiste(self.bin / "human-markdown.sh")
        self.assertNoExiste(self.bin / "agent-sandbox.sh")
        self.assertNoExiste(self.hook)
        self.assertNotIn("human-markdown", r.stdout)
        self.assertNotIn("agent-sandbox", r.stdout)
        self.assertNotIn("Software Factory", r.stdout)  # sin nada que limpiar, no dice nada
        self.assertNotIn("Software Factory", r.stderr)

    def test_con_human_markdown_enlaza_el_lanzador_y_pone_el_hook(self):
        r = self.lanzar("--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")
        self.assertTrue(es_ejecutable(self.hook))
        self.assertIn("human-markdown/lib/pre-commit", self.hook.read_text())

    def test_con_human_markdown_no_pisa_un_hook_existente(self):
        escribir(self.hook, "#!/bin/sh\necho mio\n", True)
        r = self.lanzar("--human-markdown")
        self.assertEqual(self.hook.read_text(), "#!/bin/sh\necho mio\n")
        self.assertIn("añádele la llamada a human-markdown/lib/pre-commit", r.stderr)
        self.assertNotIn("~ hook pre-commit", r.stdout)

    def test_un_hook_con_la_ruta_antigua_se_migra(self):
        antiguo = (
            "#!/bin/sh\n"
            "echo antes\n"
            'script="$(git rev-parse --show-toplevel)/human-markdown/bin/pre-commit"\n'
            '[ ! -x "$script" ] || exec "$script"\n'
        )
        escribir(self.hook, antiguo, True)
        permisos = self.hook.stat().st_mode
        r = self.lanzar("--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        nuevo = antiguo.replace("human-markdown/bin/pre-commit", "human-markdown/lib/pre-commit")
        self.assertEqual(self.hook.read_text(), nuevo)
        self.assertEqual(self.hook.stat().st_mode, permisos)
        self.assertTrue(es_ejecutable(self.hook))
        self.assertIn("~ hook pre-commit: human-markdown/bin/pre-commit → human-markdown/lib/pre-commit", r.stdout)
        self.assertNotIn("añádele la llamada", r.stderr)
        # La segunda vez ya está bien: ni se toca ni se avisa
        r = self.lanzar("--update")
        self.assertEqual(self.hook.read_text(), nuevo)
        self.assertNotIn("~ hook pre-commit", r.stdout)
        self.assertNotIn("añádele la llamada", r.stderr)

    def test_con_el_lanzador_ya_enlazado_al_kit_se_actualiza_sin_con(self):
        self.lanzar("--human-markdown")
        self.hook.unlink()
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(es_ejecutable(self.hook))  # se ha vuelto a ejecutar la instalación
        self.assertIn("human-markdown", r.stdout)

    def test_un_lanzador_que_apunta_a_otro_sitio_no_cuenta_como_instalado(self):
        self.bin.mkdir(parents=True)
        ajeno = escribir(self.base / "otro" / "human-markdown", "#!/bin/sh\n", True)
        os.symlink(str(ajeno), str(self.bin / "human-markdown.sh"))
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(os.readlink(str(self.bin / "human-markdown.sh")), str(ajeno))
        self.assertNoExiste(self.hook)
        # Con --con sí se rehace, y se quita ese enlace
        r = self.lanzar("--human-markdown")
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")

    def test_un_fichero_real_en_el_destino_del_lanzador_se_deja(self):
        self.bin.mkdir(parents=True)
        escribir(self.bin / "human-markdown.sh", "binario viejo")
        r = self.lanzar("--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse((self.bin / "human-markdown.sh").is_symlink())
        self.assertEqual((self.bin / "human-markdown.sh").read_text(), "binario viejo")
        self.assertIn("no es un enlace", r.stderr)

    def test_el_enlace_con_el_nombre_antiguo_roto_se_cambia_por_el_nuevo_sin_con(self):
        self.bin.mkdir(parents=True)
        viejo = self.kit / "human-markdown" / "bin" / "human-markdown"  # ya no existe
        os.symlink(str(viejo), str(self.bin / "human-markdown"))
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNoExiste(self.bin / "human-markdown")
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")
        self.assertIn("- human-markdown (ahora human-markdown.sh)", r.stdout)
        self.assertTrue(es_ejecutable(self.hook))

    def test_un_enlace_con_el_nombre_antiguo_fuera_del_kit_se_respeta_en_human_markdown(self):
        antiguo = self.bin / "human-markdown"
        self.bin.mkdir(parents=True)
        os.symlink(str(self.base / "otro"), str(antiguo))
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNoExiste(self.bin / "human-markdown.sh")  # no cuenta como instalado
        r = self.lanzar("--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(os.readlink(str(antiguo)), str(self.base / "otro"))
        self.assertNotIn("(ahora human-markdown.sh)", r.stdout)
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")

    def test_un_fichero_real_con_el_nombre_antiguo_se_respeta_en_human_markdown(self):
        propio = escribir(self.bin / "human-markdown", "#!/bin/sh\necho mio\n", True)
        r = self.lanzar("--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse(propio.is_symlink())
        self.assertEqual(propio.read_text(), "#!/bin/sh\necho mio\n")
        self.assertNotIn("(ahora human-markdown.sh)", r.stdout)

    def test_borra_la_copia_antigua_de_human_markdown(self):
        vieja = self.xdg / "human-markdown" / "app"
        escribir(vieja / "back" / "dist" / "x.js", "x")
        r = self.lanzar("--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNoExiste(vieja)
        self.assertIn("copia antigua", r.stdout)

    def test_human_markdown_tambien_con_un_proyecto(self):
        r = self.lanzar("--groups", "java", "--no-config", "--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")
        self.assertEqual(len(self.nombres(self.proj / ".claude" / "skills")), 2)

    # agent-sandbox: en el mismo proceso, con la máquina sustituida

    def test_con_agent_sandbox_enlaza_el_lanzador_y_avisa_de_setup(self):
        escribir(self.kit / "agent-sandbox" / "agent-sandbox.sh", "#!/bin/sh\nexit 1\n", True)  # falta el setup
        codigo, out, err = self.en_maquina(["--agent-sandbox"])
        self.assertEqual(codigo, 0, err)
        self.assertEnlace(self.bin / "agent-sandbox.sh", self.kit / "agent-sandbox" / "agent-sandbox.sh")
        self.assertIn("agent-sandbox.sh setup", out)
        self.assertIn("falta sbx", err)  # el PATH está vacío
        self.assertIn("falta Docker", err)
        self.assertIn("python 3.10", err)
        self.assertNoExiste(self.bin / "human-markdown.sh")
        self.assertNoExiste(self.hook)

    def test_agent_sandbox_sin_permisos_pide_volver_a_iniciar_sesion(self):
        codigo, out, err = self.en_maquina(["--agent-sandbox"], permisos=((str(self.home / "no-existe"), "kvm"),))
        self.assertEqual(codigo, 0, err)
        pendiente = out[out.index("Te queda por hacer:"):]
        self.assertIn("  1. Cierra la sesión del ordenador", pendiente)
        self.assertNotIn("Abre una terminal nueva", pendiente)
        self.assertLess(pendiente.index("Cierra la sesión"), pendiente.index("agent-sandbox.sh setup"))

    def test_agent_sandbox_ya_instalado_se_actualiza_sin_con(self):
        self.en_maquina(["--agent-sandbox"])
        codigo, out, err = self.en_maquina(["--update"])
        self.assertEqual(codigo, 0, err)
        self.assertIn("\nagent-sandbox\n", out)  # se ha vuelto a ejecutar la instalación
        self.assertEnlace(self.bin / "agent-sandbox.sh", self.kit / "agent-sandbox" / "agent-sandbox.sh")

    def test_agent_sandbox_con_el_enlace_antiguo_roto_se_rehace_sin_con(self):
        self.bin.mkdir(parents=True)
        viejo = self.kit / "agent-sandbox" / "bin" / "agent-sandbox.sh"  # ya no existe
        os.symlink(str(viejo), str(self.bin / "agent-sandbox.sh"))
        codigo, out, err = self.en_maquina(["--update"])
        self.assertEqual(codigo, 0, err)
        self.assertEnlace(self.bin / "agent-sandbox.sh", self.kit / "agent-sandbox" / "agent-sandbox.sh")

    def test_agent_sandbox_que_apunta_a_otro_sitio_no_cuenta_como_instalado(self):
        self.bin.mkdir(parents=True)
        ajeno = escribir(self.base / "otro" / "agent-sandbox.sh", "#!/bin/sh\n", True)
        os.symlink(str(ajeno), str(self.bin / "agent-sandbox.sh"))
        codigo, out, err = self.en_maquina(["--update"])
        self.assertEqual(codigo, 0, err)
        self.assertEqual(os.readlink(str(self.bin / "agent-sandbox.sh")), str(ajeno))
        self.assertNotIn("agent-sandbox", out)

    def test_agent_sandbox_en_una_maquina_no_admitida_no_se_instala(self):
        for sistema, maquina in (("Windows", "AMD64"), ("Linux", "aarch64"), ("Darwin", "arm64")):
            codigo, out, err = self.en_maquina(["--agent-sandbox"], sistema, maquina)
            self.assertEqual(codigo, 1)  # se ha pedido y no se puede
            self.assertIn("agent-sandbox: solo funciona en Linux x86-64: no se instala", err, sistema)
            self.assertNoExiste(self.bin / "agent-sandbox.sh")

    def test_agent_sandbox_ya_instalado_en_una_maquina_no_admitida_no_hace_ruido(self):
        self.en_maquina(["--agent-sandbox"])
        codigo, out, err = self.en_maquina(["--update"], "Linux", "aarch64")
        self.assertEqual(codigo, 0, err)
        self.assertNotIn("agent-sandbox", out + err)

    def test_aviso_de_agent_sandbox_en_windows(self):
        mod = self.cargar()
        with mock.patch.object(mod, "es_windows", return_value=True):
            self.assertFalse(mod.agent_sandbox_admitida())
            self.assertIn("no está soportado en Windows", mod.aviso_agent_sandbox_no_admitida())

    def test_agent_sandbox_sale_en_la_ayuda(self):
        r = self.lanzar("--help")
        self.assertIn("--agent-sandbox", r.stdout)

    def test_con_factory_ya_no_existe(self):
        r = self.lanzar("--update", "--con-factory")
        self.assertEqual(r.returncode, 1)
        self.assertIn("Opción desconocida", r.stderr)
        self.assertNotIn("--con-factory", self.lanzar("--help").stdout)

    def test_agent_sandbox_solo_se_instala_con_su_opcion_o_si_ya_esta_instalado(self):
        # Una Software Factory que quedó instalada ya no arrastra agent-sandbox
        self.bin.mkdir(parents=True)
        os.symlink(str(self.kit / "software-factory" / "bin" / "software-factory"), str(self.bin / "software-factory"))
        codigo, out, err = self.en_maquina(["--update"])
        self.assertEqual(codigo, 0, err)
        self.assertNoExiste(self.bin / "agent-sandbox.sh")
        self.assertNotIn("agent-sandbox", out)
        # Con --agent-sandbox sí, y entonces se sigue actualizando sin la opción
        self.en_maquina(["--agent-sandbox"])
        self.assertEnlace(self.bin / "agent-sandbox.sh", self.kit / "agent-sandbox" / "agent-sandbox.sh")

    def test_las_funciones_de_red_no_se_llaman_sin_la_fabrica(self):
        mod = self.cargar()
        self.assertFalse(hasattr(mod, "descargar_engine"))
        self.assertFalse(hasattr(mod, "instalar_software_factory"))
        self.assertNotIn("software-factory", mod.APLICACIONES)


class LimpiarSoftwareFactoryTest(Base):
    """La Software Factory ya no existe: el instalador quita lo seguro que dejó y avisa del resto.
    HOME, XDG_DATA_HOME y XDG_CONFIG_HOME son temporales: no se toca el ordenador real."""

    def setUp(self):
        super().setUp()
        self.bin = self.home / ".local" / "bin"
        self.datos = self.xdg / "software-factory"
        self.configs = self.xdg_config / "software-factory"
        self.systemd = self.xdg_config / "systemd" / "user"

    def con_fabrica(self):
        """Un ordenador donde estaba la fábrica: el enlace roto (el kit ya no la tiene), el
        Engine, y lo que solo se avisa."""
        self.bin.mkdir(parents=True)
        os.symlink(str(self.kit / "software-factory" / "bin" / "software-factory"), str(self.bin / "software-factory"))
        escribir(self.datos / "engine", "engine", True)
        escribir(self.datos / "engine.version", "v0.2.0\n")
        escribir(self.datos / "factorias" / "f1" / "x", "x")
        escribir(self.configs / "mia.json", '{"token": "secreto"}')
        escribir(self.systemd / "software-factory@.service", "[Unit]\n")
        escribir(self.systemd / "sbx-daemon.service", "[Unit]\n")

    def limpiar(self, argv=("--update",), **kw):
        codigo, out, err = self.en_maquina(list(argv), **kw)
        self.assertEqual(codigo, 0, err)
        return out, err

    def test_sin_nada_que_limpiar_no_dice_nada(self):
        out, err = self.limpiar()
        self.assertNotIn("Software Factory", out + err)
        self.assertNotIn("software-factory", out + err)
        self.assertNoExiste(self.datos)

    def test_quita_el_enlace_al_kit_aunque_este_roto(self):
        self.con_fabrica()
        self.assertFalse((self.bin / "software-factory").exists())  # roto
        out, err = self.limpiar()
        self.assertNoExiste(self.bin / "software-factory")
        self.assertIn("software-factory", out)

    def test_quita_el_enlace_al_kit_que_funciona(self):
        self.bin.mkdir(parents=True)
        escribir(self.kit / "software-factory" / "bin" / "software-factory", "#!/bin/sh\n", True)
        os.symlink(str(self.kit / "software-factory" / "bin" / "software-factory"), str(self.bin / "software-factory"))
        self.limpiar()
        self.assertNoExiste(self.bin / "software-factory")
        self.assertTrue((self.kit / "software-factory" / "bin" / "software-factory").is_file())  # el kit no se toca

    def test_no_toca_un_software_factory_que_no_es_del_kit(self):
        self.bin.mkdir(parents=True)
        otro = escribir(self.base / "otro" / "software-factory", "#!/bin/sh\n", True)
        os.symlink(str(otro), str(self.bin / "software-factory"))
        out, err = self.limpiar()
        self.assertEnlace(self.bin / "software-factory", otro)
        self.assertNotIn("software-factory", out + err)
        # Ni un fichero real con ese nombre
        (self.bin / "software-factory").unlink()
        real = escribir(self.bin / "software-factory", "binario")
        self.limpiar()
        self.assertEqual(real.read_text(), "binario")

    def test_borra_el_engine_y_su_version_y_no_lo_demas(self):
        self.con_fabrica()
        self.limpiar()
        self.assertNoExiste(self.datos / "engine")
        self.assertNoExiste(self.datos / "engine.version")
        self.assertTrue((self.datos / "factorias" / "f1" / "x").is_file())
        self.assertEqual((self.configs / "mia.json").read_text(), '{"token": "secreto"}')
        self.assertTrue((self.systemd / "software-factory@.service").is_file())
        self.assertTrue((self.systemd / "sbx-daemon.service").is_file())

    def test_borra_la_carpeta_de_datos_si_solo_tenia_el_engine(self):
        escribir(self.datos / "engine", "engine", True)
        escribir(self.datos / "engine.version", "v0.2.0\n")
        self.limpiar()
        self.assertNoExiste(self.datos)

    def test_avisa_de_lo_que_no_borra_con_la_orden_para_quitarlo(self):
        self.con_fabrica()
        out, err = self.limpiar()
        self.assertIn("rm -rf %s" % (self.datos / "factorias"), err)
        self.assertIn("token de GitHub", err)
        self.assertIn("rm -rf %s" % self.configs, err)
        self.assertIn("systemctl --user disable --now software-factory@.service", err)
        self.assertIn("systemctl --user disable --now sbx-daemon.service", err)

    def test_una_segunda_vez_no_repite_lo_borrado(self):
        self.con_fabrica()
        self.limpiar()
        out, err = self.limpiar()
        self.assertNotIn("engine", out)
        self.assertNotIn("software-factory (", out)
        self.assertNotIn(str(self.bin / "software-factory"), out + err)

    def test_funciona_tambien_sin_solo_global(self):
        self.con_fabrica()
        self.limpiar(["--no-config", "--groups", ""])
        self.assertNoExiste(self.bin / "software-factory")
        self.assertNoExiste(self.datos / "engine")

    def test_avisa_de_la_imagen_de_docker_solo_si_existe(self):
        mod = self.cargar()
        llamadas = []

        def docker(cmd, **kw):
            llamadas.append(cmd)
            if cmd[:3] == ["docker", "image", "ls"]:
                return (0, "software-factory-java-angular:390fd1967d62\n")
            return (1, "")

        with mock.patch.object(mod.shutil, "which", side_effect=lambda n, **k: "/usr/bin/docker" if n == "docker" else None), \
                mock.patch.object(mod, "ejecutar", side_effect=docker):
            codigo, out, err = self.en_proceso(["--update"], tty=False, mod=mod)
        self.assertEqual(codigo, 0, err)
        self.assertIn(
            ["docker", "image", "ls", "--format", "{{.Repository}}:{{.Tag}}", "software-factory-java-angular"], llamadas
        )
        self.assertIn("docker image rm software-factory-java-angular:390fd1967d62", err)
        # Sin la imagen (ls no da nada), no avisa
        with mock.patch.object(mod.shutil, "which", side_effect=lambda n, **k: "/usr/bin/docker" if n == "docker" else None), \
                mock.patch.object(mod, "ejecutar", return_value=(0, "")):
            codigo, out, err = self.en_proceso(["--update"], tty=False, mod=mod)
        self.assertNotIn("docker image rm", err)

    def test_no_llama_a_docker_ni_a_systemctl_si_no_existen(self):
        self.con_fabrica()
        mod = self.cargar()
        with mock.patch.object(mod.shutil, "which", return_value=None), mock.patch.object(
            mod, "programas_necesarios", return_value=[]
        ), mock.patch.object(mod, "requisitos_que_faltan", return_value=[]), mock.patch.object(mod, "ejecutar", side_effect=AssertionError("no debe lanzar nada")) as ejecutar:
            codigo, out, err = self.en_proceso(["--update"], tty=False, mod=mod)
        self.assertEqual(codigo, 0, err)
        ejecutar.assert_not_called()
        self.assertNoExiste(self.bin / "software-factory")

    def test_sin_xdg_config_home_usa_home_config(self):
        mod = self.cargar()
        with mock.patch.dict(os.environ, {"HOME": str(self.home)}):
            os.environ.pop("XDG_CONFIG_HOME", None)
            self.assertEqual(mod.config_usuario(), self.home / ".config")


class ConfigKitTest(Base):
    """La clave "logongas/agent-kit" de agents.config.json: grupos y aplicaciones del proyecto."""

    CLAVE = "logongas/agent-kit"

    def setUp(self):
        super().setUp()
        self.config = self.proj / "agents.config.json"
        self.bin = self.home / ".local" / "bin"
        self.skills = self.proj / ".claude" / "skills"
        self.agents = self.proj / ".claude" / "agents"

    def escribir_config(self, grupos=None, aplicaciones=None, **resto):
        """Escribe un agents.config.json con las cuatro claves de siempre, las extra y, si se
        da alguna lista, la clave del kit."""
        datos = {"repositorio": "github", "ramaPrincipalDesarrollo": "develop", "wiki": "agents_wiki", "planes": "agents_plans"}
        datos.update(resto)
        if grupos is not None or aplicaciones is not None:
            datos[self.CLAVE] = {"grupos": grupos or [], "aplicaciones": aplicaciones or []}
        escribir(self.config, json.dumps(datos, indent=4, ensure_ascii=False) + "\n")
        return datos

    def leer(self):
        return json.loads(self.config.read_text(encoding="utf-8"))

    def clave(self):
        return self.leer()[self.CLAVE]

    # Grupos

    def test_el_menu_propone_marcados_los_grupos_del_config(self):
        self.escribir_config(grupos=["java"])
        codigo, out, err = self.en_proceso([], ["", ""])  # ¿instalar proyecto? sí; Intro: se dejan los marcados
        self.assertEqual(codigo, 0, err)
        self.assertIn("1) [ ] angular", out)
        self.assertIn("2) [x] java", out)
        self.assertEqual(self.nombres(self.skills), ["s-java-1", "s-java-2"])
        self.assertEqual(self.clave()["grupos"], ["java"])

    def test_el_menu_guarda_lo_elegido_en_el_config(self):
        self.escribir_config(grupos=["java"])
        codigo, out, err = self.en_proceso([], ["", "1"])
        self.assertEqual(codigo, 0, err)
        self.assertEqual(self.nombres(self.skills), ["s-angular-1", "s-angular-2"])
        self.assertEqual(self.clave()["grupos"], ["angular"])
        self.assertEqual(self.nombres(self.agents), [])

    def test_config_sin_la_clave_y_con_grupos_enlazados_sale_el_menu_desmarcado(self):
        self.lanzar("--groups", "java", "--no-config")
        self.escribir_config()
        codigo, out, err = self.en_proceso([], ["", ""])
        self.assertEqual(codigo, 0, err)
        self.assertIn("1) [ ] angular", out)
        self.assertIn("2) [ ] java", out)  # estar enlazado no cuenta: solo el config
        self.assertEqual(self.nombres(self.skills), [])
        self.assertEqual(self.clave(), {"grupos": [], "aplicaciones": []})

    def test_sin_terminal_instala_los_del_config_y_quita_los_demas_enlaces_del_kit(self):
        self.lanzar("--groups", "angular", "--no-config")
        ajeno = self.base / "ajeno"
        ajeno.mkdir()
        os.symlink(str(ajeno), str(self.skills / "ajeno"))
        self.escribir_config(grupos=["java"])
        r = self.lanzar()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("se instalan los grupos de agents.config.json (java)", r.stdout)
        self.assertEqual(self.nombres(self.skills), ["ajeno", "s-java-1", "s-java-2"])
        self.assertEqual(self.nombres(self.agents), ["a-java.md"])
        self.assertEnlace(self.skills / "s-java-1", self.kit / "skills" / "java" / "s-java-1")
        self.assertNotIn("angular", self.exclude())

    def test_sin_terminal_con_config_sin_grupos_quita_los_enlaces_y_avisa(self):
        self.lanzar("--groups", "java", "--no-config")
        self.escribir_config(grupos=[])
        r = self.lanzar()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("no tiene grupos", r.stderr)
        self.assertEqual(self.nombres(self.skills), [])
        self.assertEqual(self.nombres(self.agents), [])

    def test_grupos_manda_sobre_el_config_y_se_guarda(self):
        self.escribir_config(grupos=["java"])
        r = self.lanzar("--groups", "angular")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.nombres(self.skills), ["s-angular-1", "s-angular-2"])
        self.assertEqual(self.nombres(self.agents), [])
        self.assertEqual(self.clave()["grupos"], ["angular"])

    def test_sin_config_sin_terminal_y_sin_grupos_no_toca_nada_y_avisa(self):
        self.lanzar("--groups", "java", "--no-config")
        antes = (self.nombres(self.skills), self.nombres(self.agents), self.exclude())
        r = self.lanzar()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("sin agents.config.json no se sabe qué grupos lleva el proyecto", r.stderr)
        self.assertEqual((self.nombres(self.skills), self.nombres(self.agents), self.exclude()), antes)
        self.assertEqual(self.nombres(self.skills), ["s-java-1", "s-java-2"])
        self.assertNoExiste(self.config)
        self.assertNoExiste(self.proj / "agents_wiki")

    def test_un_grupo_del_config_que_ya_no_existe_se_avisa_y_se_quita(self):
        self.escribir_config(grupos=["java", "viejo"])
        r = self.lanzar()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('El grupo "viejo" de agents.config.json ya no existe en el kit: se quita', r.stderr)
        self.assertEqual(self.nombres(self.skills), ["s-java-1", "s-java-2"])
        self.assertEqual(self.clave()["grupos"], ["java"])

    def test_el_menu_no_marca_un_grupo_del_config_que_ya_no_existe(self):
        self.escribir_config(grupos=["viejo"])
        codigo, out, err = self.en_proceso([], ["", ""])
        self.assertEqual(codigo, 0, err)
        self.assertIn('El grupo "viejo"', err)
        self.assertNotIn("[x]", out)
        self.assertEqual(self.clave()["grupos"], [])

    def test_proyecto_nuevo_guarda_en_el_config_creado_los_grupos_elegidos(self):
        codigo, out, err = self.en_proceso([], ["", "", "", "", "", "2"])  # sí; cuatro valores por defecto; java
        self.assertEqual(codigo, 0, err)
        self.assertEqual(self.nombres(self.skills), ["s-java-1", "s-java-2"])
        datos = self.leer()
        self.assertEqual(list(datos), ["repositorio", "ramaPrincipalDesarrollo", "wiki", "planes", self.CLAVE])
        self.assertEqual(datos[self.CLAVE], {"grupos": ["java"], "aplicaciones": [], "java": "25"})

    def test_proyecto_nuevo_con_no_config_no_guarda_nada(self):
        codigo, out, err = self.en_proceso(["--no-config"], ["", "2"])
        self.assertEqual(codigo, 0, err)
        self.assertEqual(self.nombres(self.skills), ["s-java-1", "s-java-2"])
        self.assertNoExiste(self.config)

    def test_proyecto_nuevo_con_aplicacion_pedida_la_guarda(self):
        # sí; cuatro valores por defecto; ningún grupo; human-markdown sí
        codigo, out, err = self.en_proceso([], ["", "", "", "", "", "-", "s"])
        self.assertEqual(codigo, 0, err)
        self.assertEqual(self.clave(), {"grupos": [], "aplicaciones": ["human-markdown"]})

    # Aplicaciones

    def test_con_human_markdown_lo_anade_a_las_aplicaciones_y_lo_instala(self):
        self.escribir_config(grupos=["java"])
        r = self.lanzar("--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": ["human-markdown"]})
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")
        self.assertTrue(es_ejecutable(self.kit / ".git" / "hooks" / "pre-commit"))

    def test_una_aplicacion_del_config_se_instala_sin_con(self):
        self.escribir_config(grupos=[], aplicaciones=["human-markdown"])
        r = self.lanzar()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")
        self.assertEqual(self.clave()["aplicaciones"], ["human-markdown"])

    def test_una_aplicacion_del_config_se_instala_aunque_se_den_los_grupos(self):
        self.escribir_config(grupos=[], aplicaciones=["human-markdown"])
        r = self.lanzar("--groups", "java")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")
        self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": ["human-markdown"]})

    def test_una_aplicacion_solo_instalada_en_la_maquina_se_actualiza_pero_no_se_anade_al_config(self):
        self.lanzar("--human-markdown")
        (self.kit / ".git" / "hooks" / "pre-commit").unlink()
        self.escribir_config(grupos=["java"])
        r = self.lanzar()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(es_ejecutable(self.kit / ".git" / "hooks" / "pre-commit"))  # se ha actualizado
        self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": []})

    def test_una_aplicacion_desconocida_del_config_se_avisa_y_se_quita(self):
        self.escribir_config(grupos=[], aplicaciones=["human-markdown", "otra"])
        r = self.lanzar()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('La aplicación "otra" de agents.config.json no existe', r.stderr)
        self.assertEqual(self.clave()["aplicaciones"], ["human-markdown"])

    def test_software_factory_del_config_se_avisa_y_se_quita(self):
        for argv in ([], ["--human-markdown"]):
            self.escribir_config(grupos=["java"], aplicaciones=["human-markdown", "software-factory"])
            codigo, out, err = self.en_maquina(argv)
            self.assertEqual(codigo, 0, err)
            self.assertIn('La aplicación "software-factory" de agents.config.json ya no existe: se quita', err)
            self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": ["human-markdown"]})
            self.assertNoExiste(self.bin / "software-factory")
            self.assertNoExiste(self.bin / "agent-sandbox.sh")  # ya no arrastra agent-sandbox
            self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")

    def test_software_factory_sola_en_el_config_deja_las_aplicaciones_vacias(self):
        self.escribir_config(grupos=["java"], aplicaciones=["software-factory"])
        codigo, out, err = self.en_maquina([])
        self.assertEqual(codigo, 0, err)
        self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": []})

    # agent-sandbox es de la máquina: nunca se guarda en el config

    def test_con_agent_sandbox_lo_instala_y_no_lo_guarda(self):
        self.escribir_config(grupos=["java"], aplicaciones=["human-markdown"])
        codigo, out, err = self.en_maquina(["--agent-sandbox"])
        self.assertEqual(codigo, 0, err)
        self.assertEnlace(self.bin / "agent-sandbox.sh", self.kit / "agent-sandbox" / "agent-sandbox.sh")
        self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": ["human-markdown"]})
        self.assertNotIn("agent-sandbox", self.config.read_text(encoding="utf-8"))

    def test_agent_sandbox_en_el_config_se_instala_y_se_quita_del_config(self):
        self.escribir_config(grupos=["java"], aplicaciones=["agent-sandbox", "human-markdown"])
        codigo, out, err = self.en_maquina([])
        self.assertEqual(codigo, 0, err)
        self.assertIn("agent-sandbox es de la máquina", err)
        self.assertNotIn("no existe", err)
        self.assertEnlace(self.bin / "agent-sandbox.sh", self.kit / "agent-sandbox" / "agent-sandbox.sh")
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")
        self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": ["human-markdown"]})

    def test_agent_sandbox_ya_instalado_no_se_guarda_en_el_config(self):
        self.en_maquina(["--agent-sandbox"])
        self.escribir_config(grupos=["java"])
        codigo, out, err = self.en_maquina([])
        self.assertEqual(codigo, 0, err)
        self.assertIn("\nagent-sandbox\n", out)  # se actualiza
        self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": []})

    def test_agent_sandbox_en_una_maquina_no_admitida_se_quita_del_config_y_no_se_instala(self):
        for sistema, maquina in (("Windows", "AMD64"), ("Linux", "aarch64"), ("Darwin", "arm64")):
            self.escribir_config(grupos=["java"], aplicaciones=["human-markdown", "agent-sandbox"])
            codigo, out, err = self.en_maquina([], sistema, maquina)
            self.assertEqual(codigo, 0, err)
            self.assertIn("solo funciona en Linux x86-64: no se instala y se quita de agents.config.json", err)
            self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": ["human-markdown"]}, sistema)
            self.assertNoExiste(self.bin / "agent-sandbox.sh")

    def test_con_agent_sandbox_en_una_maquina_no_admitida_no_se_guarda(self):
        self.escribir_config(grupos=["java"])
        codigo, out, err = self.en_maquina(["--agent-sandbox"], "Linux", "aarch64")
        self.assertEqual(codigo, 1)
        self.assertIn("no se instala", err)
        self.assertNotIn("quita de agents.config.json", err)
        self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": []})
        self.assertNoExiste(self.bin / "agent-sandbox.sh")

    def test_solo_global_no_lee_ni_escribe_el_config(self):
        self.escribir_config(grupos=["java"], aplicaciones=["human-markdown"])
        antes = self.config.read_bytes()
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.config.read_bytes(), antes)
        self.assertNoExiste(self.bin / "human-markdown.sh")  # las del config no cuentan sin proyecto
        self.assertNoExiste(self.proj / ".claude")
        # Ni siquiera lo lee: un JSON roto no lo impide
        self.config.write_text("{roto", encoding="utf-8")
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.config.read_text(), "{roto")

    # Forma del JSON

    def test_el_resto_del_json_queda_igual(self):
        escribir(
            self.config,
            '{\n    "wiki": "wiki-ñ",\n    "descripción": "áéíóú ñ — «tildes»",\n    "z": 1,\n'
            '    "a": {"b": [1, 2], "c": null},\n    "planes": "pl"\n}\n',
        )
        r = self.lanzar("--groups", "java")
        self.assertEqual(r.returncode, 0, r.stderr)
        texto = self.config.read_text(encoding="utf-8")
        datos = json.loads(texto)
        self.assertEqual(list(datos), ["wiki", "descripción", "z", "a", "planes", self.CLAVE])  # la nueva, al final
        self.assertEqual(datos["descripción"], "áéíóú ñ — «tildes»")
        self.assertEqual(datos["a"], {"b": [1, 2], "c": None})
        self.assertIn('"descripción": "áéíóú ñ — «tildes»"', texto)  # sin á
        self.assertNotIn("\\u", texto)
        self.assertTrue(texto.startswith('{\n    "wiki": "wiki-ñ",\n'))  # 4 espacios
        self.assertTrue(texto.endswith("}\n"))
        self.assertFalse(texto.endswith("\n\n"))

    def test_lo_que_ya_hay_en_la_clave_del_kit_se_conserva_y_mantiene_su_sitio(self):
        escribir(
            self.config,
            json.dumps({self.CLAVE: {"extra": 1, "grupos": ["angular"]}, "wiki": "w"}, indent=4) + "\n",
        )
        r = self.lanzar("--groups", "java")
        self.assertEqual(r.returncode, 0, r.stderr)
        datos = self.leer()
        self.assertEqual(list(datos), [self.CLAVE, "wiki"])
        self.assertEqual(datos[self.CLAVE], {"extra": 1, "grupos": ["java"], "aplicaciones": []})

    def test_las_claves_de_la_raiz_siguen_en_una_linea_cada_una(self):
        self.escribir_config()
        r = self.lanzar("--groups", "java,angular", "--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        lineas = self.config.read_text(encoding="utf-8").splitlines()
        # Como las leen los sed de human-markdown/lib/pre-commit y git-manager/lib/common.sh
        for clave, valor in (
            ("repositorio", "github"),
            ("ramaPrincipalDesarrollo", "develop"),
            ("wiki", "agents_wiki"),
            ("planes", "agents_plans"),
        ):
            self.assertEqual([l for l in lineas if l.lstrip().startswith('"%s"' % clave)], ['    "%s": "%s",' % (clave, valor)])
        self.assertIn('    "logongas/agent-kit": {', lineas)

    def test_las_listas_se_guardan_ordenadas_y_sin_repetidos(self):
        self.escribir_config(grupos=["java", "angular", "java"], aplicaciones=["human-markdown", "human-markdown"])
        r = self.lanzar()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.clave(), {"grupos": ["angular", "java"], "aplicaciones": ["human-markdown"]})
        # Y las que se piden por la línea de órdenes
        r = self.lanzar("--groups", "java angular java", "--human-markdown", "--human-markdown")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.clave(), {"grupos": ["angular", "java"], "aplicaciones": ["human-markdown"]})

    def test_sin_cambios_el_fichero_no_se_reescribe(self):
        self.escribir_config(grupos=["java"], aplicaciones=["human-markdown"])
        os.utime(str(self.config), (1000000000, 1000000000))
        antes = (self.config.read_bytes(), self.config.stat().st_mtime_ns)
        for args in ([], ["--groups", "java"], ["--human-markdown"]):
            r = self.lanzar(*args)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual((self.config.read_bytes(), self.config.stat().st_mtime_ns), antes, args)
        # El menú, dejando lo marcado; la versión de Java, que no tenía, sí se guarda
        codigo, out, err = self.en_proceso([], ["", ""])
        self.assertEqual(self.clave(), {"grupos": ["java"], "aplicaciones": ["human-markdown"], "java": "25"})
        os.utime(str(self.config), (1000000000, 1000000000))
        antes = (self.config.read_bytes(), self.config.stat().st_mtime_ns)
        codigo, out, err = self.en_proceso([], ["", ""])
        self.assertEqual(codigo, 0, err)
        self.assertEqual((self.config.read_bytes(), self.config.stat().st_mtime_ns), antes)

    def test_un_config_con_la_clave_a_mano_y_otro_formato_se_reescribe_solo_si_cambia_algo(self):
        # Mismas listas, distinto formato: el contenido no cambia, así que no se toca
        escribir(self.config, '{"wiki":"w","%s":{"grupos":["java"],"aplicaciones":[]}}' % self.CLAVE)
        antes = self.config.read_bytes()
        r = self.lanzar("--groups", "java")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.config.read_bytes(), antes)
        # Si cambia algo, se reescribe con el formato de siempre
        r = self.lanzar("--groups", "angular")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(self.config.read_text().startswith('{\n    "wiki": "w",\n'))

    # JSON inválido

    def test_un_json_invalido_para_sin_tocar_nada(self):
        for texto in ("{no es json", "[1, 2]", '{"%s": 3}' % self.CLAVE, '{"%s": {"grupos": "java"}}' % self.CLAVE,
                      '{"%s": {"aplicaciones": [1]}}' % self.CLAVE):
            escribir(self.config, texto)
            for args in ([], ["--groups", "java"], ["--human-markdown"], ["--groups", "java", "--human-markdown"]):
                r = self.lanzar(*args)
                self.assertEqual(r.returncode, 1, (texto, args, r.stderr))
                self.assertEqual(self.config.read_text(), texto)
                self.assertNoExiste(self.proj / ".claude")
                self.assertNoExiste(self.proj / "agents_wiki")
                self.assertNoExiste(self.proj / "agents_plans")
                self.assertNoExiste(self.bin / "human-markdown.sh")
                self.assertNoExiste(self.kit / ".git" / "hooks" / "pre-commit")
                self.assertNotIn("agent-kit", self.exclude())
                self.assertIn("no lo toco", r.stderr)

    def test_un_json_invalido_con_menu_tambien_para(self):
        escribir(self.config, "{no es json")
        codigo, out, err = self.en_proceso([], [""])
        self.assertEqual(codigo, 1)
        self.assertIn("no es un JSON válido", err)
        self.assertNotIn("Grupos de skills", out)
        self.assertEqual(self.config.read_text(), "{no es json")
        self.assertNoExiste(self.proj / ".claude")


class ComandoAgentProgress:
    """Ayudas para probar el comando agent-progress del instalador con el venv y pip simulados:
    nunca se crea un venv de verdad ni se va a la red."""

    @property
    def venv(self):
        return self.xdg / "agent-progress" / "venv"

    def python_venv(self, subcarpeta="bin"):
        return self.venv / subcarpeta / ("python.exe" if subcarpeta == "Scripts" else "python")

    def kit_con_agent_progress(self, kit=None, requisitos=True):
        """El kit falso con el lanzador de agent-progress (sin él, el instalador no hace nada) y,
        si se pide, su requirements.txt (sin él, no prepara el venv)."""
        kit = kit or self.kit
        escribir(kit / "agent-progress" / "agent-progress.sh", "#!/bin/sh\n", True)
        if requisitos:
            escribir(kit / "agent-progress" / "lib" / "requirements.txt", "rich\n")
        return kit

    def poner_venv(self, rich=True, subcarpeta="bin"):
        """Un venv ya hecho: su python «importa rich» si el fichero dice rich."""
        escribir(self.python_venv(subcarpeta), "rich" if rich else "roto")

    def simular_venv(self, mod, resultado=True, subcarpeta="bin"):
        """Parches para en_proceso / windows: crear_venv_agent_progress (venv + pip) deja un python
        falso y devuelve resultado, y ejecutar contesta a «import rich» según el python falso.
        Anota en self.creados cada (venv, requisitos) con que se crea."""
        self.creados = []
        original = mod.ejecutar

        def crear(venv, requisitos):
            self.creados.append((Path(venv), Path(requisitos)))
            shutil.rmtree(str(venv), ignore_errors=True)  # como venv --clear
            escribir(self.python_venv(subcarpeta), "rich" if resultado else "roto")
            return resultado

        def ejecutar(cmd, **kw):
            if str(cmd[0]).startswith(str(self.venv)):
                self.assertEqual(list(cmd[1:]), ["-c", "import rich"])
                return (0 if Path(cmd[0]).read_text() == "rich" else 1), ""
            return original(cmd, **kw)

        return {
            "crear_venv_agent_progress": {"side_effect": crear},
            "ejecutar": {"side_effect": ejecutar},
        }


class AgentProgressTest(ComandoAgentProgress, Base):
    def setUp(self):
        super().setUp()
        self.bin = self.home / ".local" / "bin"
        self.kit_con_agent_progress()

    def instalar(self, *argv, resultado=True, **kw):
        """main() en el mismo proceso, sin terminal ni red y con el venv simulado."""
        mod = self.cargar()
        parches = self.simular_venv(mod, resultado)
        codigo, out, err = self.en_proceso(list(argv), tty=False, mod=mod, **parches, **kw)
        self.assertEqual(codigo, 0, err)
        return out, err

    # El enlace

    def test_el_enlace_se_crea_siempre_tambien_con_solo_global(self):
        lanzador = self.kit / "agent-progress" / "agent-progress.sh"
        self.kit_con_agent_progress(requisitos=False)  # sin requirements.txt no hay venv que preparar
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(self.bin / "agent-progress.sh", lanzador)
        self.assertIn("+ agent-progress.sh enlazado en %s" % self.bin, r.stdout)
        self.assertNoExiste(self.bin / "agent-progress.cmd")  # el .cmd es solo de Windows
        # Con un proyecto también, y una segunda vez no repite nada
        r = self.lanzar("--groups", "java", "--no-config")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(self.bin / "agent-progress.sh", lanzador)
        self.assertNotIn("agent-progress", r.stdout)
        self.assertEqual(r.stderr, "")

    def test_el_enlace_se_crea_sin_terminal_ni_config(self):
        self.instalar("--update")
        self.assertEnlace(self.bin / "agent-progress.sh", self.kit / "agent-progress" / "agent-progress.sh")

    def test_un_enlace_a_otro_sitio_se_rehace(self):
        self.bin.mkdir(parents=True)
        os.symlink(str(self.base / "otro"), str(self.bin / "agent-progress.sh"))
        self.instalar("--update")
        self.assertEnlace(self.bin / "agent-progress.sh", self.kit / "agent-progress" / "agent-progress.sh")

    def test_un_fichero_real_en_su_sitio_se_deja_y_se_avisa(self):
        self.kit_con_agent_progress(requisitos=False)
        propio = escribir(self.bin / "agent-progress.sh", "#!/bin/sh\necho mio\n", True)
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(propio.read_text(), "#!/bin/sh\necho mio\n")
        self.assertFalse(propio.is_symlink())
        self.assertIn("agent-progress.sh existe y no es un enlace", r.stderr)

    def test_sin_el_lanzador_en_el_kit_no_hace_nada(self):
        (self.kit / "agent-progress" / "agent-progress.sh").unlink()
        self.instalar("--update")
        self.assertNoExiste(self.bin / "agent-progress.sh")
        self.assertEqual(self.creados, [])
        self.assertNoExiste(self.venv)

    # El enlace antiguo, sin extensión

    def test_el_enlace_antiguo_roto_al_kit_se_quita_y_queda_el_nuevo(self):
        antiguo = self.bin / "agent-progress"
        self.bin.mkdir(parents=True)
        os.symlink(str(self.kit / "agent-progress" / "bin" / "agent-progress"), str(antiguo))
        self.assertFalse(antiguo.exists())  # está roto: el lanzador ya no está en bin/
        out, err = self.instalar("--update")
        self.assertNoExiste(antiguo)
        self.assertEnlace(self.bin / "agent-progress.sh", self.kit / "agent-progress" / "agent-progress.sh")
        self.assertIn("- agent-progress (ahora agent-progress.sh)", out)
        self.assertEqual(err, "")
        out, _ = self.instalar("--update")
        self.assertNotIn("agent-progress", out)

    def test_un_fichero_real_con_el_nombre_antiguo_se_respeta(self):
        propio = escribir(self.bin / "agent-progress", "#!/bin/sh\necho mio\n", True)
        out, _ = self.instalar("--update")
        self.assertFalse(propio.is_symlink())
        self.assertEqual(propio.read_text(), "#!/bin/sh\necho mio\n")
        self.assertNotIn("(ahora agent-progress.sh)", out)
        self.assertEnlace(self.bin / "agent-progress.sh", self.kit / "agent-progress" / "agent-progress.sh")

    def test_un_enlace_con_el_nombre_antiguo_fuera_del_kit_se_respeta(self):
        antiguo = self.bin / "agent-progress"
        self.bin.mkdir(parents=True)
        os.symlink(str(self.base / "otro"), str(antiguo))
        out, _ = self.instalar("--update")
        self.assertEqual(os.readlink(str(antiguo)), str(self.base / "otro"))
        self.assertNotIn("(ahora agent-progress.sh)", out)
        self.assertEnlace(self.bin / "agent-progress.sh", self.kit / "agent-progress" / "agent-progress.sh")

    # El venv

    def test_el_venv_se_crea_si_falta(self):
        out, _ = self.instalar("--update")
        self.assertEqual(self.creados, [(self.venv, self.kit / "agent-progress" / "lib" / "requirements.txt")])
        self.assertTrue(self.python_venv().is_file())
        self.assertIn("entorno con Rich creado", out)

    def test_el_venv_respeta_xdg_data_home(self):
        otro = self.base / "otros-datos"
        mod = self.cargar()
        with mock.patch.dict(os.environ, {"XDG_DATA_HOME": str(otro)}):
            self.assertEqual(mod.ruta_venv_agent_progress(), otro / "agent-progress" / "venv")
        with mock.patch.dict(os.environ, {"XDG_DATA_HOME": "", "HOME": str(self.home)}):
            self.assertEqual(mod.ruta_venv_agent_progress(), self.home / ".local" / "share" / "agent-progress" / "venv")

    def test_el_venv_se_rehace_si_no_importa_rich(self):
        self.poner_venv(rich=False)
        out, _ = self.instalar("--update")
        self.assertEqual(len(self.creados), 1)
        self.assertEqual(self.python_venv().read_text(), "rich")
        self.assertIn("entorno con Rich creado", out)

    def test_un_venv_sin_python_se_rehace(self):
        (self.venv / "bin").mkdir(parents=True)  # un venv a medias, sin python
        self.instalar("--update")
        self.assertEqual(len(self.creados), 1)
        self.assertTrue(self.python_venv().is_file())

    def test_un_venv_con_rich_no_se_toca(self):
        self.poner_venv(rich=True)
        out, err = self.instalar("--update")
        self.assertEqual(self.creados, [])
        self.assertEqual(self.python_venv().read_text(), "rich")
        self.assertNotIn("entorno con Rich", out)
        self.assertEqual(err, "")

    def test_una_segunda_vez_no_vuelve_a_crear_el_venv(self):
        self.instalar("--update")
        self.assertEqual(len(self.creados), 1)
        out, err = self.instalar("--update")
        self.assertEqual(self.creados, [])
        self.assertNotIn("agent-progress", out)
        self.assertEqual(err, "")

    def test_sin_requirements_no_se_prepara_el_venv(self):
        (self.kit / "agent-progress" / "lib" / "requirements.txt").unlink()
        self.instalar("--update")
        self.assertEqual(self.creados, [])
        self.assertNoExiste(self.venv)
        self.assertEnlace(self.bin / "agent-progress.sh", self.kit / "agent-progress" / "agent-progress.sh")

    def test_si_pip_falla_avisa_no_deja_venv_a_medias_y_sigue(self):
        self.poner_venv(rich=False)
        out, err = self.instalar("--update", resultado=False)  # el venv a medias lo deja la simulación
        self.assertEqual(len(self.creados), 1)
        self.assertNoExiste(self.venv)
        self.assertIn("no se pudo crear el entorno con Rich", err)
        self.assertIn("python3-venv", err)
        self.assertNotIn("entorno con Rich creado", out)
        # El resto del instalador sigue: el comando y los globales
        self.assertEnlace(self.bin / "agent-progress.sh", self.kit / "agent-progress" / "agent-progress.sh")
        self.assertEnlace(
            self.home / ".claude" / "skills" / "s-global-1", self.kit / "skills" / "global" / "s-global-1"
        )
        self.assertTrue((self.bin / "agent-kit-install.sh").is_symlink())

    def test_tras_un_fallo_la_siguiente_vez_lo_vuelve_a_intentar(self):
        self.instalar("--update", resultado=False)
        self.assertNoExiste(self.venv)
        out, err = self.instalar("--update")
        self.assertEqual(len(self.creados), 1)
        self.assertTrue(self.python_venv().is_file())
        self.assertEqual(err, "")

    # Las órdenes de crear_venv_agent_progress (todas las llamadas a python y pip)

    def ordenes_de_crear(self, falla=None):
        """Lanza crear_venv_agent_progress con ejecutar simulado. falla: 'venv' o 'pip'.
        Devuelve (resultado, órdenes lanzadas)."""
        mod = self.cargar()
        requisitos = self.kit / "agent-progress" / "lib" / "requirements.txt"
        ordenes = []

        def ejecutar(cmd, **kw):
            ordenes.append(list(cmd))
            if "venv" in cmd:
                escribir(self.python_venv(), "rich")
                return (1 if falla == "venv" else 0), ""
            return (1 if falla == "pip" else 0), ""

        with mock.patch.object(mod, "ejecutar", side_effect=ejecutar):
            resultado = mod.crear_venv_agent_progress(self.venv, requisitos)
        return resultado, ordenes

    def test_crear_el_venv_lanza_venv_clear_y_pip_install_de_los_requisitos(self):
        resultado, ordenes = self.ordenes_de_crear()
        self.assertTrue(resultado)
        self.assertEqual(
            ordenes,
            [
                [sys.executable, "-m", "venv", "--clear", str(self.venv)],
                [
                    str(self.python_venv()),
                    "-m",
                    "pip",
                    "install",
                    "--quiet",
                    "--disable-pip-version-check",
                    "-r",
                    str(self.kit / "agent-progress" / "lib" / "requirements.txt"),
                ],
            ],
        )

    def test_si_falla_pip_crear_el_venv_devuelve_false(self):
        resultado, ordenes = self.ordenes_de_crear(falla="pip")
        self.assertFalse(resultado)
        self.assertEqual(len(ordenes), 2)

    def test_si_falla_venv_no_se_lanza_pip(self):
        resultado, ordenes = self.ordenes_de_crear(falla="venv")
        self.assertFalse(resultado)
        self.assertEqual(len(ordenes), 1)


class GithubTest(Base):
    ORDENES = ("github-issue.sh", "github-kanban.sh")

    def setUp(self):
        super().setUp()
        self.bin = self.home / ".local" / "bin"
        for n in self.ORDENES:
            escribir(self.kit / "github" / n, "#!/bin/sh\n", True)

    def path(self, gh=True):
        """Un PATH con solo los programas falsos, con o sin gh."""
        if not gh:
            (self.sin_docker / "gh").unlink()
        return str(self.sin_docker)

    def test_solo_global_deja_los_dos_enlaces(self):
        r = self.lanzar("--update", PATH=self.path())
        self.assertEqual(r.returncode, 0, r.stderr)
        for n in self.ORDENES:
            self.assertEnlace(self.bin / n, self.kit / "github" / n)
            self.assertIn("+ %s enlazado en %s" % (n, self.bin), r.stdout)
        self.assertEqual(r.stderr, "")

    def test_un_fichero_real_en_su_sitio_se_deja_y_se_avisa(self):
        propio = escribir(self.bin / "github-issue.sh", "#!/bin/sh\necho mio\n", True)
        r = self.lanzar("--update", PATH=self.path())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse(propio.is_symlink())
        self.assertEqual(propio.read_text(), "#!/bin/sh\necho mio\n")
        self.assertIn("github-issue.sh existe y no es un enlace", r.stderr)
        self.assertEnlace(self.bin / "github-kanban.sh", self.kit / "github" / "github-kanban.sh")

    def test_sin_gh_avisa_y_enlaza_igual(self):
        r = self.lanzar("--update", PATH=self.path(gh=False))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("github-issue.sh y github-kanban.sh necesitan gh (https://cli.github.com)", r.stderr)
        for n in self.ORDENES:
            self.assertEnlace(self.bin / n, self.kit / "github" / n)


class SalidaTest(Base):
    """Cómo se escribe: los pasos, los avisos, los colores y el final."""

    class Terminal(io.StringIO):
        def isatty(self):
            return True

    def escribir_en(self, flujo, hacer, **entorno):
        mod = self.cargar()
        with mock.patch.dict(os.environ, dict({"TERM": "xterm", "NO_COLOR": ""}, **entorno)), \
                contextlib.redirect_stdout(flujo), contextlib.redirect_stderr(flujo):
            hacer(mod)
        return flujo.getvalue()

    def test_solo_hay_colores_en_una_terminal_y_sin_no_color(self):
        def hacer(mod):
            mod.info("  + uno con `orden`")
            mod.aviso("  dos")

        plano = "  + uno con `orden`\n  ⚠ dos\n"
        self.assertEqual(self.escribir_en(io.StringIO(), hacer), plano)
        self.assertEqual(self.escribir_en(self.Terminal(), hacer, NO_COLOR="1"), plano)
        self.assertEqual(self.escribir_en(self.Terminal(), hacer, TERM="dumb"), plano)
        en_color = self.escribir_en(self.Terminal(), hacer)
        self.assertIn("\033[1;32m+\033[0m uno", en_color)
        self.assertIn("\033[36m`orden`\033[0m", en_color)
        self.assertIn("\033[1;33m⚠\033[0m dos", en_color)

    def test_el_titulo_de_un_paso_solo_sale_si_cambia_algo(self):
        def hacer(mod):
            with mod.paso("uno"):
                mod.info("  + algo")
            with mod.paso("dos"):
                pass
            with mod.paso("tres", callado=True):
                pass

        self.assertEqual(self.escribir_en(io.StringIO(), hacer), "uno\n  + algo\n✓ dos: sin cambios\n")

    def test_lo_que_queda_por_hacer_es_lo_ultimo(self):
        for fallos, codigo in (([], 0), (["gh"], 1)):
            def hacer(mod):
                mod.FALLOS.extend(fallos)
                mod.PENDIENTE.append("una tarea\ncon su detalle")
                self.assertEqual(mod.resumen_final("hecho"), codigo)

            texto = self.escribir_en(io.StringIO(), hacer)
            self.assertEqual("✓ hecho" in texto, not fallos)
            self.assertEqual("✗ No se ha podido instalar: gh." in texto, bool(fallos))
            self.assertTrue(texto.endswith("\n\nTe queda por hacer:\n  1. una tarea\n     con su detalle\n"), texto)


class AgentCloudTest(Base):
    """--agent-cloud. El gh es falso: apunta lo que le piden y guarda las etiquetas en un
    fichero, así que nada llega a GitHub."""

    ORIGEN = "https://github.com/ejemplo/proyecto.git"

    def setUp(self):
        super().setUp()
        self.bin = self.home / ".local" / "bin"
        self.enlace = self.bin / "agent-cloud.sh"
        self.config = self.proj / "agents.config.json"
        self.log = self.base / "gh.log"
        self.etiquetas = self.base / "etiquetas"
        self.origen(self.ORIGEN)
        self.gh()

    def origen(self, url):
        subprocess.run(["git", "config", "remote.origin.url", url], cwd=str(self.proj), check=True)

    def gh(self, falla=False):
        escribir(
            self.sin_docker / "gh",
            "#!/bin/sh\n"
            'echo "$*" >> "%s"\n' % self.log
            + ("exit 1\n" if falla else
               'case "$1 $2" in\n'
               '"label list") [ ! -f "{0}" ] || cat "{0}" ;;\n'
               '"label create") echo "$3" >> "{0}" ;;\n'
               "esac\n".format(self.etiquetas)),
            True,
        )

    def ordenes_gh(self):
        """Lo pedido a gh, sin la consulta de si hay sesión, que se hace siempre al acabar."""
        lineas = self.log.read_text().splitlines() if self.log.exists() else []
        return [x for x in lineas if x != "auth token"]

    def escribir_config(self, repositorio="github", aplicaciones=()):
        datos = {"repositorio": repositorio,
                 "logongas/agent-kit": {"grupos": [], "aplicaciones": list(aplicaciones)}}
        escribir(self.config, json.dumps(datos, indent=4) + "\n")

    def aplicaciones(self):
        return json.loads(self.config.read_text(encoding="utf-8"))["logongas/agent-kit"]["aplicaciones"]

    def instalar(self, *args, **kw):
        r = self.lanzar("--groups", "java", *args, **kw)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r

    def assertSinProyecto(self):
        self.assertNoExiste(self.proj / ".github")
        self.assertEqual(self.ordenes_gh(), [])

    def test_instala_el_comando_los_ficheros_y_la_etiqueta_sin_pisar(self):
        self.escribir_config()
        propio = escribir(self.proj / PLANTILLA_AGENT_CLOUD[1], "# el mío\n")
        r = self.instalar("--agent-cloud")
        self.assertEnlace(self.enlace, self.kit / "agent-cloud" / "agent-cloud.sh")
        self.assertEqual(propio.read_text(), "# el mío\n")
        for ruta in (PLANTILLA_AGENT_CLOUD[0], PLANTILLA_AGENT_CLOUD[2]):
            self.assertFalse((self.proj / ruta).is_symlink())
            self.assertEqual((self.proj / ruta).read_text(), "# plantilla %s\n" % ruta)
            self.assertIn("+ " + ruta, r.stdout)
        self.assertNotIn("+ " + PLANTILLA_AGENT_CLOUD[1], r.stdout)
        self.assertNotIn("agent-cloud", self.exclude())  # las copias se commitean
        self.assertEqual(self.etiquetas.read_text(), "agent-cloud\n")
        for orden in self.ordenes_gh():
            self.assertIn("ejemplo/proyecto", orden)  # nunca el repositorio que elija gh
        self.assertEqual(self.aplicaciones(), ["agent-cloud"])
        for texto in ("claude setup-token", "gh secret set CLAUDE_CODE_OAUTH_TOKEN", "OPENCODE_API_KEY",
                      "«GitHub Actions»",
                      "https://github.com/ejemplo/proyecto/settings/pages", "justfile", "Commitea y sube",
                      "agents.config.json", PLANTILLA_AGENT_CLOUD[2]):
            self.assertIn(texto, self.pendiente(r))

    def pendiente(self, r):
        return r.stdout.partition("Te queda por hacer:")[2]

    def test_lo_que_ya_esta_hecho_no_queda_por_hacer(self):
        self.escribir_config()
        escribir(self.sin_docker / "just", "#!/bin/sh\n[ \"$1\" = --summary ] && echo 'setup build start info stop "
                 "test-offline-fast test-offline-slow test-online-slow' || echo 'just 1.59.0'\n", True)
        escribir(self.sin_docker / "gh", "#!/bin/sh\ncase \"$1\" in\nsecret) echo CLAUDE_CODE_OAUTH_TOKEN ;;\n"
                 "api) echo workflow ;;\nlabel) echo agent-cloud ;;\nesac\n", True)
        pendiente = self.pendiente(self.instalar("--agent-cloud"))
        for texto in ("setup-token", "Pages", "justfile"):
            self.assertNotIn(texto, pendiente)
        self.assertIn("Commitea y sube", pendiente)
        subprocess.run(["git", "add", "."], cwd=str(self.proj), check=True)
        subprocess.run(["git", "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-qm", "x"],
                       cwd=str(self.proj), check=True)
        self.assertNotIn("Commitea y sube", self.instalar("--agent-cloud").stdout)

    def test_la_segunda_vez_con_el_config_no_pisa_ni_repite_la_etiqueta(self):
        self.escribir_config()
        self.instalar("--agent-cloud")
        escribir(self.proj / PLANTILLA_AGENT_CLOUD[2], "# adaptado\n")
        (self.proj / PLANTILLA_AGENT_CLOUD[0]).unlink()
        self.log.unlink()
        r = self.instalar()  # ya está en "aplicaciones"
        self.assertEqual((self.proj / PLANTILLA_AGENT_CLOUD[2]).read_text(), "# adaptado\n")
        self.assertTrue((self.proj / PLANTILLA_AGENT_CLOUD[0]).is_file())
        self.assertNotIn("+ " + PLANTILLA_AGENT_CLOUD[2], r.stdout)
        self.assertEqual([o for o in self.ordenes_gh() if o.startswith("label create")], [])
        self.assertEqual(self.aplicaciones(), ["agent-cloud"])

    def test_desde_una_subcarpeta_los_ficheros_van_a_la_raiz_del_repositorio(self):
        sub = self.proj / "back"
        sub.mkdir()
        self.instalar("--agent-cloud", "--no-config", cwd=sub)
        self.assertTrue((self.proj / PLANTILLA_AGENT_CLOUD[2]).is_file())
        self.assertNoExiste(sub / ".github")

    def test_en_gitlab_avisa_no_instala_y_lo_quita_del_config(self):
        self.escribir_config("gitlab", ["agent-cloud"])
        r = self.lanzar("--agent-cloud")
        self.assertEqual(r.returncode, 1)
        self.assertIn("el proyecto es de GitLab: no se instala y se quita de agents.config.json", r.stderr)
        self.assertEqual(self.aplicaciones(), [])
        self.assertNoExiste(self.enlace)
        self.assertSinProyecto()

    def test_en_gitlab_sin_config_lo_dice_origin(self):
        self.origen("git@gitlab.com:ejemplo/proyecto.git")
        r = self.lanzar("--agent-cloud", "--no-config")
        self.assertEqual(r.returncode, 1)
        self.assertIn("el proyecto es de GitLab: no se instala", r.stderr)
        self.assertNoExiste(self.enlace)
        self.assertSinProyecto()

    def test_en_gitlab_el_comando_ya_instalado_se_sigue_manteniendo(self):
        self.lanzar("--agent-cloud", cwd=self.home)
        self.escribir_config("gitlab", ["agent-cloud"])
        self.instalar()
        self.assertEnlace(self.enlace, self.kit / "agent-cloud" / "agent-cloud.sh")
        self.assertEqual(self.aplicaciones(), [])
        self.assertSinProyecto()

    def test_solo_global_deja_el_comando_y_lo_mantiene_sin_con(self):
        r = self.lanzar("--agent-cloud", cwd=self.home)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(self.enlace, self.kit / "agent-cloud" / "agent-cloud.sh")
        self.enlace.unlink()
        os.symlink(str(self.kit / "agent-cloud" / "antiguo"), str(self.enlace))  # roto
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(self.enlace, self.kit / "agent-cloud" / "agent-cloud.sh")
        self.assertSinProyecto()

    def test_instalado_en_la_maquina_no_toca_un_proyecto_que_no_lo_lleva(self):
        self.lanzar("--agent-cloud", cwd=self.home)
        self.escribir_config()
        self.instalar()
        self.assertEqual(self.aplicaciones(), [])
        self.assertSinProyecto()

    def test_si_gh_falla_avisa_y_sigue(self):
        self.gh(falla=True)
        self.escribir_config()
        r = self.instalar("--agent-cloud")
        self.assertIn("no se pudo crear la etiqueta", r.stderr)
        self.assertIn("gh label create agent-cloud", self.pendiente(r))
        self.assertTrue((self.proj / PLANTILLA_AGENT_CLOUD[2]).is_file())
        self.assertEqual(self.aplicaciones(), ["agent-cloud"])
        self.assertIn("claude setup-token", r.stdout)

    def test_sin_gh_avisa_y_sigue(self):
        self.escribir_config()
        mod = self.cargar()
        which = shutil.which
        with mock.patch.object(mod.shutil, "which", side_effect=lambda n, *a, **k: None if n == "gh" else which(n, *a, **k)):
            codigo, out, err = self.en_proceso(
                ["--groups", "java", "--agent-cloud"], mod=mod, tty=False,
                instalar_gh={"side_effect": mod.ErrorInstalacion("sin red")})
        self.assertEqual(codigo, 1)  # gh es de la base: se sigue, pero se dice
        self.assertIn("No se ha podido instalar: gh", err)
        self.assertIn("falta gh (https://cli.github.com)", err)
        self.assertTrue((self.proj / PLANTILLA_AGENT_CLOUD[2]).is_file())
        self.assertEqual(self.ordenes_gh(), [])
        self.assertEqual(self.aplicaciones(), ["agent-cloud"])


class McpAntiguoTest(Base):
    """El servidor MCP playwright-test de usuario lo dejaba una versión anterior del kit: el
    instalador lo quita con `claude mcp remove -s user playwright-test`. El claude es falso."""

    def setUp(self):
        super().setUp()
        self.registro = self.base / "claude-llamadas.txt"
        self.claude_json = self.home / ".claude.json"

    def path(self, claude=True, codigo=0):
        """Un PATH con solo un claude falso, que apunta sus argumentos y sale con el código dado (o sin nada)."""
        (self.sin_docker / "claude").unlink(missing_ok=True)
        carpeta = self.base / "path"
        carpeta.mkdir(exist_ok=True)
        if claude:
            escribir(
                carpeta / "claude",
                '#!/bin/sh\necho "$@" >> "%s"\nexit %d\n' % (self.registro, codigo),
                True,
            )
        return str(carpeta) + os.pathsep + str(self.sin_docker)

    def con_entrada(self, **servidores):
        servidores = servidores or {"playwright-test": {"command": "npx", "args": ["playwright", "run-test-mcp-server"]}}
        escribir(self.claude_json, json.dumps({"numStartups": 3, "mcpServers": servidores}))

    def llamadas(self):
        return self.registro.read_text().splitlines() if self.registro.exists() else []

    def test_con_la_entrada_la_quita_con_claude(self):
        self.con_entrada()
        r = self.lanzar("--update", PATH=self.path())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.llamadas(), ["mcp remove -s user playwright-test"])
        self.assertIn("- servidor MCP playwright-test", r.stdout)
        self.assertEqual(r.stderr, "")

    def test_sin_la_entrada_no_hace_nada_ni_avisa(self):
        for contenido in (None, {}, {"mcpServers": {}}, {"mcpServers": {"otro": {"command": "x"}}}):
            with self.subTest(contenido=contenido):
                if self.claude_json.exists():
                    self.claude_json.unlink()
                if contenido is not None:
                    escribir(self.claude_json, json.dumps(contenido))
                r = self.lanzar("--update", PATH=self.path())
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(self.llamadas(), [])
                self.assertNotIn("playwright-test", r.stdout)
                self.assertEqual(r.stderr, "")

    def test_un_claude_json_que_no_es_json_se_ignora(self):
        escribir(self.claude_json, "esto no es json")
        r = self.lanzar("--update", PATH=self.path())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.llamadas(), [])
        self.assertEqual(r.stderr, "")

    def test_deja_las_demas_entradas_sin_tocar(self):
        # El claude falso no escribe nada: el instalador no edita ~/.claude.json por su cuenta
        self.con_entrada(**{"playwright-test": {"command": "npx"}, "otro": {"command": "x"}})
        antes = self.claude_json.read_text()
        r = self.lanzar("--update", PATH=self.path())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.claude_json.read_text(), antes)

    def test_sin_claude_avisa_y_sigue(self):
        self.con_entrada()
        r = self.lanzar("--update", PATH=self.path(claude=False))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("playwright-test", r.stderr)
        self.assertIn("claude mcp remove -s user playwright-test", r.stderr)
        self.assertEqual(self.llamadas(), [])
        self.assertEnlace(self.home / ".claude" / "skills" / "s-global-1", self.kit / "skills" / "global" / "s-global-1")

    def test_si_claude_falla_avisa_y_sigue(self):
        self.con_entrada()
        r = self.lanzar("--update", PATH=self.path(codigo=1))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.llamadas(), ["mcp remove -s user playwright-test"])
        self.assertIn("No se pudo quitar el servidor MCP playwright-test", r.stderr)
        self.assertNotIn("- servidor MCP", r.stdout)
        self.assertEnlace(self.home / ".claude" / "skills" / "s-global-1", self.kit / "skills" / "global" / "s-global-1")

    def test_tambien_lo_quita_al_lanzarlo_en_un_proyecto(self):
        self.con_entrada()
        r = self.lanzar("--groups", "", "--no-config", PATH=self.path())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.llamadas()[0], "mcp remove -s user playwright-test")

    def test_quita_los_enlaces_de_agentes_globales_que_ya_no_existen(self):
        # Los agentes playwright-test-* que se borraron del kit: sus enlaces en ~/.claude/agents sobran
        agents = self.home / ".claude" / "agents"
        agents.mkdir(parents=True)
        for n in ("playwright-test-planner.md", "playwright-test-generator.md", "playwright-test-healer.md"):
            os.symlink(str(self.kit / "agents" / "global" / n), str(agents / n))
        r = self.lanzar("--update", PATH=self.path())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.nombres(agents), ["a-global.md"])
        self.assertIn("- playwright-test-planner.md", r.stdout)


class GitManagerTest(Base):
    def setUp(self):
        super().setUp()
        self.bin = self.home / ".local" / "bin"
        self.orden = escribir(self.kit / "git-manager" / "git-manager.sh", "#!/bin/sh\n", True)

    def test_solo_global_deja_el_enlace(self):
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(self.bin / "git-manager.sh", self.orden)
        self.assertIn("+ git-manager.sh enlazado en %s" % self.bin, r.stdout)
        self.assertEqual(r.stderr, "")

    def test_solo_global_deja_tambien_git_clone(self):
        orden = escribir(self.kit / "git-manager" / "git-clone.sh", "#!/bin/sh\n", True)
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEnlace(self.bin / "git-clone.sh", orden)
        self.assertEnlace(self.bin / "git-manager.sh", self.orden)

    def test_un_fichero_real_en_su_sitio_se_deja_y_se_avisa(self):
        propio = escribir(self.bin / "git-manager.sh", "#!/bin/sh\necho mio\n", True)
        r = self.lanzar("--update")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse(propio.is_symlink())
        self.assertEqual(propio.read_text(), "#!/bin/sh\necho mio\n")
        self.assertIn("git-manager.sh existe y no es un enlace", r.stderr)


class ProgramasTest(Base):
    """Los programas. Nunca se baja nada: la «red» es un diccionario de URL a contenido."""

    def setUp(self):
        super().setUp()
        self.bin = self.home / ".local" / "bin"
        self.programas = self.xdg / "agent-kit"
        self.mod = self.cargar()
        self.red = {}

    def path_de_prueba(self):
        return str(self.sin_docker)  # sin los programas de verdad, para poder quitarlos

    def quitar(self, *nombres):
        for n in nombres:
            (self.sin_docker / n).unlink()

    def tar(self, ficheros):
        """Un .tar.gz con ejecutables falsos {ruta: lo que escribe}."""
        datos = io.BytesIO()
        with tarfile.open(fileobj=datos, mode="w:gz") as t:
            for ruta, salida in ficheros.items():
                contenido = ("#!/bin/sh\necho '%s'\n" % salida).encode()
                m = tarfile.TarInfo(ruta)
                m.size, m.mode = len(contenido), 0o755
                t.addfile(m, io.BytesIO(contenido))
        return datos.getvalue()

    def lanzar_main(self, argv, sistema="Linux", maquina="x86_64", tty=False, entradas=(), **parches):
        def bajar(url, destino):
            if url not in self.red:
                raise OSError("sin red: %s" % url)
            Path(str(destino)).write_bytes(self.red[url])

        parches.setdefault("bajar", {"side_effect": bajar})
        parches.setdefault("bajar_texto", {"side_effect": lambda url: self.red[url].decode()})
        with mock.patch.object(self.mod.platform, "system", return_value=sistema), mock.patch.object(
            self.mod.platform, "machine", return_value=maquina
        ):
            return self.en_proceso(argv, entradas, tty=tty, mod=self.mod, **parches)

    def poner_just(self, suma=None, arq="x86_64"):
        fichero = "just-1.59.0-%s-unknown-linux-musl.tar.gz" % arq
        paquete = self.tar({"just": "just 1.59.0", "README.md": ""})
        suma = suma or hashlib.sha256(paquete).hexdigest()
        self.red[self.mod.URL_JUST + fichero] = paquete
        self.red[self.mod.URL_JUST + "SHA256SUMS"] = ("%s  otro\n%s *%s\n" % ("0" * 64, suma, fichero)).encode()

    def poner_jdk(self, version="25", salida="javac 25.0.1"):
        paquete = self.tar({"jdk/bin/java": "", "jdk/bin/javac": salida})
        url = "https://api.adoptium.net/v3/assets/latest/%s/hotspot?os=linux&architecture=x64&image_type=jdk&vendor=eclipse"
        self.red["https://jdk"] = paquete
        self.red[url % version] = json.dumps([{
            "release_name": "jdk-%s+1" % version,
            "binary": {"package": {"link": "https://jdk", "checksum": hashlib.sha256(paquete).hexdigest()}},
        }]).encode()

    # Bajar un programa

    def test_si_esta_todo_no_instala_nada(self):
        codigo, out, err = self.lanzar_main(["--only-tools"])
        self.assertEqual(codigo, 0, err)
        self.assertIn("ya están: git, gh, node LTS, pnpm, just", out)
        self.assertNotIn("Instalando", out)
        self.assertNoExiste(self.programas)

    def test_baja_just_comprueba_su_suma_y_lo_enlaza_en_local_bin(self):
        for arq, maquina in (("x86_64", "x86_64"), ("aarch64", "aarch64")):
            with self.subTest(arq=arq):
                shutil.rmtree(str(self.programas), ignore_errors=True)
                if (self.sin_docker / "just").exists():
                    self.quitar("just")
                if self.bin.is_dir():
                    shutil.rmtree(str(self.bin))
                self.poner_just(arq=arq)
                codigo, out, err = self.lanzar_main(["--only-tools"], maquina=maquina)
                self.assertEqual(codigo, 0, err)
                self.assertIn("+ just (en ~/.local)", out)
                self.assertEnlace(self.bin / "just", self.programas / "just-1.59.0" / "just")
                self.assertEqual(self.nombres(self.programas), ["just-1.59.0"])  # sin restos de la descarga

    def test_con_la_suma_mal_no_instala_y_sale_con_error(self):
        self.quitar("just")
        self.poner_just(suma="1" * 64)
        codigo, out, err = self.lanzar_main(["--only-tools"])
        self.assertEqual(codigo, 1)
        self.assertIn("la suma de lo bajado no coincide", err)
        self.assertIn("No se ha podido instalar: just", err)
        self.assertNoExiste(self.bin / "just")
        self.assertEqual(self.nombres(self.programas), [])

    def test_si_un_programa_falla_sigue_con_los_demas(self):
        self.quitar("just", "gh")
        self.poner_just()
        with mock.patch.object(self.mod, "ultima_version", side_effect=OSError("sin red")):
            codigo, out, err = self.lanzar_main(["--only-tools"])
        self.assertEqual(codigo, 1)
        self.assertIn("No se ha podido instalar: gh.", err)
        self.assertTrue((self.bin / "just").exists())

    def test_gh_baja_la_ultima_version(self):
        self.quitar("gh")
        paquete = self.tar({"gh_2.9.0_linux_amd64/bin/gh": ""})
        base = "https://github.com/cli/cli/releases/download/v2.9.0/"
        self.red[base + "gh_2.9.0_linux_amd64.tar.gz"] = paquete
        self.red[base + "gh_2.9.0_checksums.txt"] = (
            "%s  gh_2.9.0_linux_amd64.tar.gz\n" % hashlib.sha256(paquete).hexdigest()).encode()
        codigo, out, err = self.lanzar_main(["--only-tools"], ultima_version={"return_value": "2.9.0"})
        self.assertEqual(codigo, 0, err)
        self.assertEnlace(self.bin / "gh", self.programas / "gh-2.9.0" / "bin" / "gh")

    def test_un_node_viejo_se_cambia_y_lo_de_npm_va_en_local(self):
        escribir(self.sin_docker / "node", "#!/bin/sh\necho v18.1.0\n", True)
        self.quitar("pnpm")
        paquete = self.tar({"n/bin/node": "v26.1.0", "n/bin/npm": "", "n/bin/npx": ""})
        base = "https://nodejs.org/dist/"
        self.red[base + "index.json"] = b'[{"version": "v27.0.0", "lts": false}, {"version": "v26.1.0", "lts": "X"}]'
        self.red[base + "v26.1.0/node-v26.1.0-linux-x64.tar.gz"] = paquete
        self.red[base + "v26.1.0/SHASUMS256.txt"] = (
            "%s  node-v26.1.0-linux-x64.tar.gz\n" % hashlib.sha256(paquete).hexdigest()).encode()
        real, ordenes = self.mod.ejecutar, []

        def ejecutar(cmd, **kw):
            if cmd[1:2] == ["prefix"]:
                return 0, str(self.programas / "node-v26.1.0") + "\n"
            if cmd[1:3] == ["install", "-g"]:
                ordenes.append((cmd[3], os.environ.get("NPM_CONFIG_PREFIX")))
                escribir(self.bin / cmd[3], "#!/bin/sh\n", True)
                return 0, ""
            return real(cmd, **kw)

        codigo, out, err = self.lanzar_main(["--only-tools"], ejecutar={"side_effect": ejecutar})
        self.assertEqual(codigo, 0, err)
        self.assertEnlace(self.bin / "node", self.programas / "node-v26.1.0" / "bin" / "node")
        self.assertEqual(ordenes, [("pnpm", str(self.home / ".local"))])

    def test_en_macos_dice_que_se_instale_a_mano(self):
        self.quitar("just")
        codigo, out, err = self.lanzar_main(["--only-tools"], sistema="Darwin", maquina="arm64")
        self.assertEqual(codigo, 1)
        self.assertIn("just: en este sistema no se instala solo: instálalo a mano", err)

    # Con apt

    def git_con_apt(self, euid, tty):
        ordenes = []
        with mock.patch.object(self.mod.shutil, "which", return_value="/usr/bin/apt-get"), mock.patch.object(
            self.mod.os, "geteuid", return_value=euid
        ), mock.patch.object(self.mod, "interactivo", return_value=tty), mock.patch.object(
            self.mod, "ejecutar", side_effect=lambda cmd, **k: ordenes.append(cmd) or (0, "")
        ):
            self.mod.instalar_con_apt("git")
        return ordenes[-1]

    def test_apt_usa_sudo_solo_si_hace_falta_y_sin_terminal_no_pide_la_contrasena(self):
        apt = ["apt-get", "install", "-y", "--no-install-recommends", "git"]
        self.assertEqual(self.git_con_apt(0, False), apt)
        self.assertEqual(self.git_con_apt(1000, True), ["sudo"] + apt)
        self.assertEqual(self.git_con_apt(1000, False), ["sudo", "-n"] + apt)

    # Qué programas

    def nombres_de(self, **kw):
        with mock.patch.dict(os.environ, {"HOME": str(self.home), "XDG_DATA_HOME": str(self.xdg)}):
            return [p.nombre for p in self.mod.programas_necesarios(solo_programas=True, **kw)]

    def test_los_programas_de_cada_grupo_y_aplicacion(self):
        base = ["git", "gh", "node LTS", "pnpm", "just"]
        self.assertEqual(self.nombres_de(), base)
        self.assertEqual(self.nombres_de(gitlab=True)[1], "glab")
        self.assertEqual(self.nombres_de(grupos=["java"], java="21"), base + ["JDK 21", "Maven"])
        self.assertEqual(self.nombres_de(grupos=["angular", "nestjs"]), base + ["Angular CLI", "NestJS CLI"])
        self.assertEqual(self.nombres_de(aplicaciones=["human-markdown", "agent-cloud"]), base + ["herdr"])
        self.assertEqual(
            self.nombres_de(aplicaciones=["agent-sandbox"]), base + ["docker y sbx", "permisos de KVM y docker"])

    # Java

    def test_sin_version_en_el_config_vale_el_jdk_que_haya(self):
        escribir(self.sin_docker / "javac", "#!/bin/sh\necho javac 17.0.1\n", True)
        codigo, out, err = self.lanzar_main(["--only-tools", "--groups", "java"])
        self.assertEqual(codigo, 0, err)
        self.assertNotIn("Instalando", out)

    def test_un_jdk_mas_viejo_que_el_del_config_se_cambia_y_pone_java_home(self):
        escribir(self.sin_docker / "javac", "#!/bin/sh\necho javac 21.0.1\n", True)
        escribir(self.proj / "agents.config.json", '{"logongas/agent-kit": {"grupos": ["java"], "java": "25"}}')
        bashrc = escribir(self.home / ".bashrc", "# mío\n")
        self.poner_jdk()
        codigo, out, err = self.lanzar_main(["--only-tools"])
        self.assertEqual(codigo, 0, err)
        self.assertEnlace(self.bin / "javac", self.programas / "jdk-25+1" / "bin" / "javac")
        self.assertIn('export JAVA_HOME="%s"' % (self.programas / "jdk"), bashrc.read_text())
        self.assertEnlace(self.programas / "jdk", self.programas / "jdk-25+1")

    def test_manda_el_jdk_de_java_home_porque_es_el_que_usa_maven(self):
        escribir(self.base / "jdk17" / "bin" / "javac", "#!/bin/sh\necho javac 17.0.1\n", True)
        with mock.patch.dict(os.environ, {"JAVA_HOME": str(self.base / "jdk17")}):
            self.assertEqual(self.mod.version_jdk(), 17)

    def test_una_version_de_java_que_no_es_un_numero_para_sin_tocar_nada(self):
        for malo in ('"21; rm -rf"', '"25\\n::error::x"', "true", "[]"):
            with self.subTest(malo=malo):
                escribir(self.proj / "agents.config.json", '{"logongas/agent-kit": {"grupos": ["java"], "java": %s}}' % malo)
                codigo, out, err = self.lanzar_main(["--only-tools"])
                self.assertEqual(codigo, 1)
                self.assertIn(".java tiene que ser un número de versión", err)
                self.assertNotIn("\n::", err)

    # --only-tools

    def test_only_tools_no_deja_skills_ni_comandos_ni_toca_el_proyecto(self):
        config = escribir(self.proj / "agents.config.json", '{"logongas/agent-kit": {"grupos": ["java"]}}')
        codigo, out, err = self.lanzar_main(["--only-tools"])
        self.assertEqual(codigo, 0, err)
        self.assertIn("JDK 25, Maven", out)  # los grupos salen del config
        self.assertNoExiste(self.home / ".claude")
        self.assertNoExiste(self.bin)
        self.assertNoExiste(self.kit / ".git" / "hooks" / "post-merge")
        self.assertEqual(self.nombres(self.proj), [".git", "agents.config.json"])
        self.assertEqual(config.read_text(), '{"logongas/agent-kit": {"grupos": ["java"]}}')

    def test_only_tools_en_github_actions_deja_el_path_y_java_home_a_los_pasos_siguientes(self):
        self.quitar("javac")
        self.poner_jdk()
        ruta, entorno = self.base / "github-path", self.base / "github-env"
        env = {"GITHUB_PATH": str(ruta), "GITHUB_ENV": str(entorno)}
        real = self.mod.preparar_path

        def preparar():
            os.environ.update(env)
            real()

        codigo, out, err = self.lanzar_main(["--only-tools", "--groups", "java"], preparar_path={"side_effect": preparar})
        self.assertEqual(codigo, 0, err)
        self.assertEqual(ruta.read_text(), "%s\n" % self.bin)
        self.assertEqual(entorno.read_text(), "JAVA_HOME=%s\n" % (self.programas / "jdk"))

    def test_only_tools_con_un_grupo_que_no_existe_da_error(self):
        codigo, out, err = self.lanzar_main(["--only-tools", "--groups", "cobol"])
        self.assertEqual(codigo, 1)
        self.assertIn("El grupo 'cobol' no existe", err)

    def test_en_windows_just_exe(self):
        fichero = "just-1.59.0-x86_64-pc-windows-msvc.zip"
        datos = io.BytesIO()
        with zipfile.ZipFile(datos, "w") as z:
            z.writestr("just.exe", "exe")
        self.red[self.mod.URL_JUST + fichero] = datos.getvalue()
        self.red[self.mod.URL_JUST + "SHA256SUMS"] = (
            "%s  %s\n" % (hashlib.sha256(datos.getvalue()).hexdigest(), fichero)).encode()
        with mock.patch.dict(os.environ, {"HOME": str(self.home)}), mock.patch.object(
            self.mod.platform, "machine", return_value="AMD64"
        ), mock.patch.object(self.mod, "bajar", side_effect=lambda u, d: Path(str(d)).write_bytes(self.red[u])), \
                mock.patch.object(self.mod, "bajar_texto", side_effect=lambda u: self.red[u].decode()):
            self.mod.instalar_just_windows()
        self.assertEqual((self.bin / "just.exe").read_bytes(), b"exe")


class OpcionesTest(Base):
    """Qué se pregunta, qué se enseña y qué hace cada opción."""

    def setUp(self):
        super().setUp()
        self.bin = self.home / ".local" / "bin"
        self.config = self.proj / "agents.config.json"

    def origen(self, url):
        subprocess.run(["git", "config", "remote.origin.url", url], cwd=str(self.proj), check=True)

    def test_las_opciones_antiguas_dicen_su_nombre_nuevo(self):
        for vieja, nueva in (("--grupos=java", "--groups"), ("--con-human-markdown", "--human-markdown"),
                             ("--con-agent-sandbox", "--agent-sandbox"), ("--con-agent-cloud", "--agent-cloud")):
            r = self.lanzar(vieja)
            self.assertEqual(r.returncode, 1)
            self.assertIn("ahora se llama " + nueva, r.stderr)
        self.assertNoExiste(self.home / ".claude")

    def test_combinaciones_que_no_valen(self):
        for args in (["--update", "--groups", "java"], ["--update", "--all"], ["--update", "--only-tools"],
                     ["--only-tools", "--agent-sandbox"]):
            self.assertEqual(self.lanzar(*args).returncode, 1, args)
        self.assertNoExiste(self.home / ".claude")

    def test_decir_que_no_en_la_confirmacion_no_toca_nada(self):
        self.origen("https://github.com/x/y.git")
        # proyecto sí; cuatro valores; java; su versión; las tres aplicaciones; continuar no
        codigo, out, err = self.en_proceso([], ["", "", "", "", "", "2", "21", "s", "s", "s", "n"])
        self.assertEqual(codigo, 1)
        self.assertIn("Cancelado.", out)
        for texto in ("Programas:", "gh, node LTS", "+ human-markdown", "+ agent-cloud", "repositorio: github"):
            self.assertIn(texto, out)
        self.assertNoExiste(self.home / ".claude")
        self.assertNoExiste(self.home / ".local")
        self.assertEqual(self.nombres(self.proj), [".git"])

    def test_las_respuestas_se_instalan_y_se_guardan(self):
        self.origen("https://github.com/x/y.git")
        mod = self.cargar()
        with mock.patch.object(mod, "agent_sandbox_admitida", return_value=False):
            codigo, out, err = self.en_proceso([], ["", "", "", "", "", "2", "x", "21", "s", "s", ""], mod=mod)
        self.assertEqual(codigo, 0, err)
        self.assertIn("La versión de Java tiene que ser un número", err)
        self.assertEqual(
            json.loads(self.config.read_text())["logongas/agent-kit"],
            {"grupos": ["java"], "aplicaciones": ["agent-cloud", "human-markdown"], "java": "21"})
        self.assertTrue((self.proj / PLANTILLA_AGENT_CLOUD[2]).is_file())
        self.assertTrue((self.bin / "human-markdown.sh").is_symlink())

    def test_con_una_opcion_no_pregunta_aunque_haya_terminal(self):
        codigo, out, err = self.en_proceso(["--human-markdown"], [AssertionError("no debe preguntar")])
        self.assertEqual(codigo, 0, err)
        self.assertTrue((self.bin / "human-markdown.sh").is_symlink())
        # Es de la máquina: no convierte la carpeta en un proyecto
        self.assertEqual(self.nombres(self.proj), [".git"])

    def test_agent_cloud_crea_el_config_sin_preguntar(self):
        self.origen("https://github.com/x/y.git")
        codigo, out, err = self.en_proceso(["--agent-cloud"], [AssertionError("no debe preguntar")])
        self.assertEqual(codigo, 0, err)
        datos = json.loads(self.config.read_text())
        self.assertEqual(datos["repositorio"], "github")
        self.assertEqual(datos["logongas/agent-kit"]["aplicaciones"], ["agent-cloud"])

    def test_una_aplicacion_no_toca_los_grupos_del_proyecto(self):
        self.lanzar("--groups", "java")
        self.lanzar("--human-markdown")
        self.assertEqual(self.nombres(self.proj / ".claude" / "skills"), ["s-java-1", "s-java-2"])
        self.assertEqual(json.loads(self.config.read_text())["logongas/agent-kit"]["grupos"], ["java"])

    def test_la_rama_por_defecto_es_la_de_origin_si_no_hay_develop(self):
        mod = self.cargar()
        self.assertEqual(mod.rama_por_defecto(self.proj), "develop")
        subprocess.run(["git", "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"],
                       cwd=str(self.proj), check=True)
        self.assertEqual(mod.rama_por_defecto(self.proj), "main")

    def test_all_instala_las_que_se_pueden_y_avisa_de_las_demas(self):
        self.origen("https://gitlab.com/x/y.git")
        mod = self.cargar()
        with mock.patch.object(mod, "agent_sandbox_admitida", return_value=False):
            codigo, out, err = self.en_proceso(["--all"], tty=False, mod=mod)
        self.assertEqual(codigo, 0, err)
        self.assertIn("agent-sandbox: solo funciona en Linux", err)
        self.assertIn("agent-cloud solo funciona con GitHub", err)
        self.assertTrue((self.bin / "human-markdown.sh").is_symlink())
        self.assertNoExiste(self.bin / "agent-cloud.sh")

    # El setup de agent-sandbox

    def preparar_sandbox(self, check, setup=0, permisos=True, tty=True, respuesta=""):
        mod = self.cargar()
        lanzadas = []
        with mock.patch.object(mod, "ejecutar", return_value=(check, "")), mock.patch.object(
            mod.subprocess, "call", side_effect=lambda cmd: lanzadas.append(cmd[1:]) or setup
        ), mock.patch.object(mod.os, "access", return_value=permisos), mock.patch.object(
            mod, "interactivo", return_value=tty
        ), mock.patch("builtins.input", return_value=respuesta), contextlib.redirect_stdout(io.StringIO()):
            mod.preparar_agent_sandbox()
        return lanzadas, mod.PENDIENTE

    def test_lo_primero_que_queda_es_volver_a_entrar_o_una_terminal_nueva(self):
        def pendiente(path, sandbox=False, permisos=True):
            mod = self.cargar()
            mod.PATH_ORIGINAL["valor"] = path or str(mod.bin_local())
            mod.PENDIENTE.append("otra cosa")
            with mock.patch.object(mod, "permisos_sandbox_activos", return_value=permisos):
                mod.apuntar_pendiente(sandbox)
            return mod.PENDIENTE

        self.assertEqual(pendiente(None), ["otra cosa"])
        self.assertIn("terminal nueva", pendiente("/usr/bin")[0])
        # Volver a entrar ya abre terminales nuevas
        textos = pendiente("/usr/bin", sandbox=True, permisos=False)
        self.assertEqual(len(textos), 2)
        self.assertIn("Cierra la sesión", textos[0])

    # Las sesiones

    def programa_con_sesion(self, nombre, sin_sesion, login=0):
        """Un programa falso sin sesión, que apunta en self.logins las veces que se le pide iniciarla."""
        self.logins = self.base / "logins"
        escribir(self.sin_docker / nombre, "#!/bin/sh\nif [ \"$1 $2\" = 'auth login' ]; then echo %s >> '%s'; exit %d; fi\n%s\n"
                 % (nombre, self.logins, login, sin_sesion), True)

    def test_ofrece_iniciar_las_sesiones_que_faltan(self):
        self.programa_con_sesion("gh", "exit 1")
        self.programa_con_sesion("claude", "echo '{\"loggedIn\": false}'; exit 1")
        codigo, out, err = self.en_proceso(["--groups", "java"], ["s", "s"])
        self.assertEqual(codigo, 0, err)
        self.assertEqual(self.logins.read_text(), "gh\nclaude\n")
        self.assertNotIn("auth login", out)

    def test_una_sesion_que_se_salta_o_falla_queda_por_hacer(self):
        for login, tty, respuestas in ((0, True, ["n", "n"]), (1, True, ["s", "s"]), (0, False, []),
                                       (0, True, [KeyboardInterrupt, EOFError])):
            with self.subTest(login=login, tty=tty, respuestas=respuestas):
                self.programa_con_sesion("gh", "exit 1", login)
                if self.logins.exists():
                    self.logins.unlink()
                self.programa_con_sesion("claude", "echo '{\"loggedIn\": false}'; exit 1", login)
                codigo, out, err = self.en_proceso(["--groups", "java"], respuestas, tty=tty)
                self.assertEqual(codigo, 0, err)
                pendiente = out[out.index("Te queda por hacer:"):]
                self.assertIn("gh auth login", pendiente)
                self.assertIn("claude auth login", pendiente)
                self.assertEqual(self.logins.exists(), login == 1)

    def test_en_gitlab_ofrece_la_sesion_de_glab(self):
        self.origen("https://gitlab.com/x/y.git")
        self.programa_con_sesion("glab", "exit 1")
        codigo, out, err = self.en_proceso(["--groups", "java"], ["s"])
        self.assertEqual(codigo, 0, err)
        self.assertEqual(self.logins.read_text(), "glab\n")

    def test_un_claude_antiguo_sin_auth_status_no_se_menciona(self):
        self.programa_con_sesion("claude", "echo 'unknown command' >&2; exit 1")
        codigo, out, err = self.en_proceso(["--groups", "java"], [AssertionError("no debe preguntar")])
        self.assertEqual(codigo, 0, err)
        self.assertNotIn("claude auth login", out)

    # Los requisitos

    def test_sin_los_requisitos_los_dice_todos_y_no_toca_nada(self):
        (self.home / ".gitconfig").unlink()
        for n in ("claude", "git"):
            (self.sin_docker / n).unlink()
        env = {"PATH": str(self.sin_docker), "GIT_CONFIG_NOSYSTEM": "1"}
        for args in ([], ["--all"], ["--groups", "java"]):
            r = self.lanzar(*args, **env)
            self.assertEqual(r.returncode, 1)
            for texto in ("apt install git", "git config --global user.name", "git config --global user.email",
                          "Claude Code"):
                self.assertIn(texto, r.stderr)
        self.assertNoExiste(self.home / ".claude")
        self.assertNoExiste(self.home / ".local")
        self.assertEqual(self.nombres(self.proj), [".git"])
        # Ni al preparar una máquina ni desde el hook post-merge se exigen
        self.assertNotIn("hace falta", self.lanzar("--update", **env).stderr)
        self.assertNotIn("Antes de instalar", self.lanzar("--only-tools", **env).stderr)

    def test_vale_solo_opencode_y_la_identidad_de_las_variables_de_git(self):
        (self.home / ".gitconfig").unlink()
        (self.sin_docker / "claude").rename(self.sin_docker / "opencode")
        r = self.lanzar("--groups", "java", PATH=str(self.sin_docker), GIT_CONFIG_NOSYSTEM="1",
                        GIT_AUTHOR_NAME="x", GIT_AUTHOR_EMAIL="x@x")
        self.assertEqual(r.returncode, 0, r.stderr)

    # Dentro de una VM de agent-sandbox o de GitHub Actions

    def test_en_el_sandbox_y_en_github_solo_instala_programas(self):
        self.config.write_text('{"logongas/agent-kit": {"grupos": ["java"], "aplicaciones": ["agent-cloud"]}}')
        (self.home / ".gitconfig").unlink()  # allí no se exige nada
        for marca, env, nombre in (("sandbox\n", {}, "agent-sandbox"), ("", {"AGENT_KIT_SITIO": "sandbox"}, "agent-sandbox"),
                                   ("", {"AGENT_KIT_SITIO": "cloud"}, "GitHub"), ("", {"GITHUB_ACTIONS": "true"}, "GitHub")):
            with self.subTest(marca=marca, env=env):
                self.sitio.write_text(marca)
                for args in ([], ["--groups", "java"], ["--only-tools"]):
                    r = self.lanzar(*args, **env)
                    self.assertEqual(r.returncode, 0, r.stderr)
                    self.assertIn("Maven", r.stdout)
                    self.assertEqual("Esto es" in r.stdout, args != ["--only-tools"])
                for opcion in ("--all", "--human-markdown", "--agent-sandbox", "--agent-cloud"):
                    r = self.lanzar(opcion, **env)
                    self.assertEqual(r.returncode, 1)
                    self.assertIn(nombre, r.stderr)
                r = self.lanzar("--update", **env)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertNoExiste(self.home / ".claude")
                self.assertNoExiste(self.bin)
                self.assertEqual(self.nombres(self.proj), [".git", "agents.config.json"])

    def test_otro_valor_en_la_marca_o_en_las_variables_es_una_maquina_de_verdad(self):
        self.sitio.write_text("otra cosa")
        r = self.lanzar("--groups", "java", AGENT_KIT_SITIO="local", GITHUB_ACTIONS="false")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue((self.home / ".claude").is_dir())

    def test_only_tools_y_update_no_dicen_lo_que_queda_por_hacer(self):
        for opcion in ("--only-tools", "--update"):
            self.assertNotIn("Te queda por hacer", self.en_maquina([opcion])[1])

    def test_setup_de_agent_sandbox(self):
        self.assertEqual(self.preparar_sandbox(check=0), ([], []))  # ya está preparado
        self.assertEqual(self.preparar_sandbox(check=0, tty=False), ([], []))
        self.assertEqual(self.preparar_sandbox(check=1), ([["setup"]], []))
        for lanzadas, caso in (([["setup"]], {"setup": 1}), ([], {"respuesta": "n"}), ([], {"permisos": False}),
                               ([], {"tty": False})):
            hechas, pendiente = self.preparar_sandbox(check=1, **caso)
            self.assertEqual(hechas, lanzadas, caso)
            self.assertIn("agent-sandbox.sh setup", pendiente[0])


class RegistroFalso:
    """winreg falso: un dict con los valores de HKCU\\Environment (nombre -> (valor, tipo))."""

    HKEY_CURRENT_USER = "HKCU"
    KEY_READ = 1
    KEY_WRITE = 2
    REG_SZ = 1
    REG_EXPAND_SZ = 2

    def __init__(self, path=None, tipo=2):
        self.valores = {} if path is None else {"Path": (path, tipo)}
        self.escrituras = []

    @contextlib.contextmanager
    def OpenKey(self, raiz, subclave, reservado=0, acceso=0):
        assert (raiz, subclave) == ("HKCU", "Environment"), (raiz, subclave)
        yield self

    def QueryValueEx(self, clave, nombre):
        if nombre not in self.valores:
            raise FileNotFoundError(nombre)
        return self.valores[nombre]

    def SetValueEx(self, clave, nombre, reservado, tipo, valor):
        self.valores[nombre] = (valor, tipo)
        self.escrituras.append((nombre, tipo, valor))


@contextlib.contextmanager
def os_path_como(**cambios):
    """os.path con algunas funciones sustituidas (p. ej. normcase=ntpath.normcase). Se parchea
    el atributo path de os, no posixpath, que usa pathlib."""

    class Ruta(object):
        def __getattr__(self, nombre):
            return cambios[nombre] if nombre in cambios else getattr(posixpath, nombre)

    with mock.patch.object(os, "path", Ruta()):
        yield


class WindowsTest(ComandoAgentProgress, Base):
    """Windows simulado en Linux: es_windows() → True, un winreg falso, ctypes.windll falso y
    os.symlink que falla (Modo de desarrollador). HOME, kit y proyecto, temporales."""

    def setUp(self):
        super().setUp()
        self.bin = self.home / ".local" / "bin"
        self.hook_pm = self.kit / ".git" / "hooks" / "post-merge"
        self.hook_pc = self.kit / ".git" / "hooks" / "pre-commit"
        self.preparar_kit(self.kit)
        self.registro = RegistroFalso("C:\\Windows;C:\\Otro")
        self.windll = mock.Mock()

    def preparar_kit(self, kit):
        # Git for Windows pone core.symlinks=true al clonar con -c core.symlinks=true; en Linux
        # git init no lo escribe
        subprocess.run(["git", "config", "core.symlinks", "true"], cwd=str(kit), check=True)

    def windows(self, argv, mod=None, registro=None, **parches):
        """main() con Windows simulado; sin red. Devuelve (código, salida, avisos)."""
        registro = registro or self.registro
        parches.setdefault("es_windows", {"return_value": True})
        with mock.patch.dict(sys.modules, {"winreg": registro}), mock.patch("ctypes.windll", self.windll, create=True):
            return self.en_proceso(argv, tty=False, mod=mod, **parches)

    def ok(self, argv, **kw):
        codigo, out, err = self.windows(argv, **kw)
        self.assertEqual(codigo, 0, err)
        return out, err

    def ruta_cmd(self, kit, *partes):
        return ntpath.join(str(kit), *partes)

    def leer_cmd(self, nombre):
        return (self.bin / nombre).read_bytes()

    def assertSinEnlaces(self):
        self.assertNoExiste(self.home / ".claude")
        self.assertNoExiste(self.bin)
        self.assertNoExiste(self.hook_pm)
        self.assertEqual(self.registro.escrituras, [])

    # .cmd

    def test_cmd_del_instalador_con_crlf_y_la_ruta_del_kit(self):
        self.ok(["--update"])
        esperado = '@echo off\r\n"%s" %%*\r\n' % self.ruta_cmd(self.kit, "agent-kit-install.cmd")
        datos = self.leer_cmd("agent-kit-install.cmd")
        self.assertEqual(datos, esperado.encode("utf-8"))
        self.assertNotIn(b"\n", datos.replace(b"\r\n", b""))  # ningún LF suelto
        self.assertIn(b"\\agent-kit-install.cmd", datos)
        # Y el enlace para Git Bash, como en Linux
        self.assertEqual(os.readlink(str(self.bin / "agent-kit-install.sh")), str(self.kit / "agent-kit-install.sh"))

    def test_cmd_de_human_markdown_con_crlf_llama_al_del_kit(self):
        self.ok(["--human-markdown"])
        esperado = '@echo off\r\n"%s" %%*\r\n' % self.ruta_cmd(self.kit, "human-markdown", "human-markdown.cmd")
        datos = self.leer_cmd("human-markdown.cmd")
        self.assertEqual(datos, esperado.encode("utf-8"))
        self.assertNotIn(b"\n", datos.replace(b"\r\n", b""))
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")

    def test_agent_cloud_en_windows_solo_el_enlace_para_git_bash(self):
        self.ok(["--agent-cloud"], cwd=self.home)
        self.assertEnlace(self.bin / "agent-cloud.sh", self.kit / "agent-cloud" / "agent-cloud.sh")
        self.assertNoExiste(self.bin / "agent-cloud.cmd")

    def test_sin_con_human_markdown_no_hay_cmd_de_human_markdown(self):
        self.ok(["--update"])
        self.assertNoExiste(self.bin / "human-markdown.cmd")
        self.assertNoExiste(self.bin / "human-markdown.sh")
        self.assertNoExiste(self.hook_pc)

    def test_el_porcentaje_de_la_ruta_del_kit_se_escribe_doble_en_el_cmd(self):
        kit = self.crear_kit(self.base / "kit%1")
        self.preparar_kit(kit)
        self.ok(["--update"], mod=self.cargar(kit))
        datos = self.leer_cmd("agent-kit-install.cmd").decode("utf-8")
        self.assertIn(self.ruta_cmd(kit, "agent-kit-install.cmd").replace("%", "%%"), datos)
        self.assertNotIn("kit%1", datos)

    def test_un_cmd_con_otro_contenido_se_rehace_y_el_igual_no_se_toca(self):
        self.ok(["--update"])
        cmd = self.bin / "agent-kit-install.cmd"
        bueno = cmd.read_bytes()
        cmd.write_bytes(b'@echo off\r\n"C:\\viejo\\bin\\agent-kit-install.cmd" %*\r\n')
        out, _ = self.ok(["--update"])
        self.assertEqual(cmd.read_bytes(), bueno)
        self.assertIn("~ agent-kit-install.cmd", out)
        out, _ = self.ok(["--update"])
        self.assertNotIn("agent-kit-install.cmd", out)

    def test_el_cmd_antiguo_que_llama_al_ps1_se_rehace(self):
        self.bin.mkdir(parents=True)
        cmd = self.bin / "agent-kit-install.cmd"
        cmd.write_bytes(
            b'@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -File '
            b'"C:\\viejo\\bin\\agent-kit-install.ps1" %*\r\n'
        )
        out, err = self.ok(["--update"])
        esperado = '@echo off\r\n"%s" %%*\r\n' % self.ruta_cmd(self.kit, "agent-kit-install.cmd")
        self.assertEqual(cmd.read_bytes(), esperado.encode("utf-8"))
        self.assertIn("~ agent-kit-install.cmd", out)
        self.assertNotIn("agent-kit-install.cmd existe", err)

    def test_un_cmd_ajeno_se_respeta_y_se_avisa(self):
        self.bin.mkdir(parents=True)
        ajeno = b"@echo off\r\necho mio\r\n"
        (self.bin / "agent-kit-install.cmd").write_bytes(ajeno)
        (self.bin / "human-markdown.cmd").write_bytes(ajeno)
        _, err = self.ok(["--human-markdown"])
        self.assertEqual(self.leer_cmd("agent-kit-install.cmd"), ajeno)
        self.assertEqual(self.leer_cmd("human-markdown.cmd"), ajeno)
        self.assertIn("agent-kit-install.cmd existe y no es de agent-kit", err)
        self.assertIn("human-markdown.cmd existe y no es de agent-kit", err)

    def test_cmd_de_agent_progress_con_crlf_llama_al_del_kit(self):
        self.kit_con_agent_progress()
        mod = self.cargar()
        self.ok(["--update"], mod=mod, **self.simular_venv(mod, subcarpeta="Scripts"))
        esperado = '@echo off\r\n"%s" %%*\r\n' % self.ruta_cmd(self.kit, "agent-progress", "agent-progress.cmd")
        datos = self.leer_cmd("agent-progress.cmd")
        self.assertEqual(datos, esperado.encode("utf-8"))
        self.assertNotIn(b"\n", datos.replace(b"\r\n", b""))  # ningún LF suelto
        self.assertIn(b"\\agent-progress\\agent-progress.cmd", datos)

    def test_agent_progress_enlaza_para_git_bash_y_crea_el_cmd_sin_con(self):
        self.kit_con_agent_progress(requisitos=False)
        self.ok(["--update"])
        self.assertEnlace(self.bin / "agent-progress.sh", self.kit / "agent-progress" / "agent-progress.sh")
        self.assertTrue((self.bin / "agent-progress.cmd").is_file())

    def test_el_porcentaje_de_la_ruta_del_kit_se_escribe_doble_en_el_cmd_de_agent_progress(self):
        kit = self.crear_kit(self.base / "kit%1")
        self.preparar_kit(kit)
        self.kit_con_agent_progress(kit, requisitos=False)
        self.ok(["--update"], mod=self.cargar(kit))
        datos = self.leer_cmd("agent-progress.cmd").decode("utf-8")
        self.assertIn(self.ruta_cmd(kit, "agent-progress", "agent-progress.cmd").replace("%", "%%"), datos)
        self.assertNotIn("kit%1", datos)

    def test_el_cmd_de_agent_progress_con_la_ruta_de_otro_kit_se_rehace_y_el_igual_no_se_toca(self):
        self.kit_con_agent_progress(requisitos=False)
        self.ok(["--update"])
        cmd = self.bin / "agent-progress.cmd"
        bueno = cmd.read_bytes()
        cmd.write_bytes(b'@echo off\r\n"python" -B "C:\\viejo\\agent-progress\\progreso.py" %*\r\n')
        out, _ = self.ok(["--update"])
        self.assertEqual(cmd.read_bytes(), bueno)
        self.assertIn("~ agent-progress.cmd", out)
        out, _ = self.ok(["--update"])
        self.assertNotIn("agent-progress.cmd", out)
        # También el de la forma nueva que apunta a otro kit
        cmd.write_bytes(b'@echo off\r\n"C:\\viejo\\agent-progress\\agent-progress.cmd" %*\r\n')
        out, _ = self.ok(["--update"])
        self.assertEqual(cmd.read_bytes(), bueno)
        self.assertIn("~ agent-progress.cmd", out)

    def test_en_windows_tambien_se_quita_el_enlace_antiguo_de_git_bash(self):
        self.kit_con_agent_progress(requisitos=False)
        self.bin.mkdir(parents=True)
        os.symlink(str(self.kit / "agent-progress" / "bin" / "agent-progress"), str(self.bin / "agent-progress"))
        out, _ = self.ok(["--update"])
        self.assertNoExiste(self.bin / "agent-progress")
        self.assertIn("- agent-progress (ahora agent-progress.sh)", out)

    def test_un_agent_progress_cmd_ajeno_se_respeta_y_se_avisa(self):
        self.kit_con_agent_progress(requisitos=False)
        self.bin.mkdir(parents=True)
        ajeno = b"@echo off\r\necho mio\r\n"
        (self.bin / "agent-progress.cmd").write_bytes(ajeno)
        _, err = self.ok(["--update"])
        self.assertEqual(self.leer_cmd("agent-progress.cmd"), ajeno)
        self.assertIn("agent-progress.cmd existe y no es de agent-kit", err)
        # el enlace para Git Bash y el resto siguen
        self.assertEnlace(self.bin / "agent-progress.sh", self.kit / "agent-progress" / "agent-progress.sh")
        self.assertTrue((self.bin / "agent-kit-install.cmd").is_file())

    def test_las_ordenes_de_github_solo_se_enlazan_para_git_bash_sin_cmd(self):
        for n in GithubTest.ORDENES:
            escribir(self.kit / "github" / n, "#!/bin/sh\n", True)
        self.ok(["--update"])
        for n in GithubTest.ORDENES:
            self.assertEnlace(self.bin / n, self.kit / "github" / n)
        self.assertEqual(sorted(p.name for p in self.bin.glob("github*")), list(GithubTest.ORDENES))

    def test_git_manager_solo_se_enlaza_para_git_bash_sin_cmd(self):
        ordenes = ["git-clone.sh", "git-manager.sh"]
        for n in ordenes:
            escribir(self.kit / "git-manager" / n, "#!/bin/sh\n", True)
        self.ok(["--update"])
        for n in ordenes:
            self.assertEnlace(self.bin / n, self.kit / "git-manager" / n)
        self.assertEqual(sorted(p.name for p in self.bin.glob("git-*")), ordenes)

    def test_el_venv_de_windows_esta_en_scripts_python_exe(self):
        self.kit_con_agent_progress()
        self.poner_venv(rich=True, subcarpeta="Scripts")
        mod = self.cargar()
        self.ok(["--update"], mod=mod, **self.simular_venv(mod, subcarpeta="Scripts"))
        self.assertEqual(self.creados, [])  # ya estaba bien: no se toca
        self.poner_venv(rich=False, subcarpeta="Scripts")
        mod = self.cargar()
        self.ok(["--update"], mod=mod, **self.simular_venv(mod, subcarpeta="Scripts"))
        self.assertEqual(len(self.creados), 1)  # no importaba Rich: se rehace

    # Aplicación «ya instalada»

    def test_una_aplicacion_con_su_cmd_que_nombra_al_kit_cuenta_como_instalada(self):
        self.ok(["--human-markdown"])
        self.hook_pc.unlink()
        (self.bin / "human-markdown.sh").unlink()  # solo queda el .cmd
        out, _ = self.ok(["--update"])
        self.assertTrue(es_ejecutable(self.hook_pc))  # se ha vuelto a instalar sin --con
        self.assertIn("human-markdown", out)
        self.assertEnlace(self.bin / "human-markdown.sh", self.kit / "human-markdown" / "human-markdown.sh")

    def test_un_cmd_antiguo_de_human_markdown_se_rehace(self):
        self.bin.mkdir(parents=True)
        cmd = self.bin / "human-markdown.cmd"
        viejo = self.ruta_cmd(self.kit, "human-markdown", "app", "back", "dist", "cli.js")
        cmd.write_bytes(('@echo off\r\nnode "%s" %%*\r\n' % viejo).encode("utf-8"))
        out, err = self.ok(["--update"])  # ya cuenta como instalada, sin --con
        esperado = '@echo off\r\n"%s" %%*\r\n' % self.ruta_cmd(self.kit, "human-markdown", "human-markdown.cmd")
        self.assertEqual(self.leer_cmd("human-markdown.cmd"), esperado.encode("utf-8"))
        self.assertIn("~ human-markdown.cmd", out)
        self.assertNotIn("human-markdown.cmd existe", err)

    def test_un_cmd_que_nombra_a_otro_kit_no_cuenta_como_instalada(self):
        self.bin.mkdir(parents=True)
        (self.bin / "human-markdown.cmd").write_bytes(
            b'@echo off\r\nnode "/otro\\kit\\human-markdown\\app\\back\\dist\\cli.js" %*\r\n'
        )
        self.ok(["--update"])
        self.assertNoExiste(self.hook_pc)
        self.assertNoExiste(self.bin / "human-markdown.sh")

    def test_el_cmd_se_reconoce_aunque_cambien_las_mayusculas_de_la_ruta(self):
        mod = self.cargar()
        self.bin.mkdir(parents=True)
        cmd = self.bin / "human-markdown.cmd"
        cmd.write_bytes(('node "%s" %%*\r\n' % self.ruta_cmd(str(self.kit).upper(), "human-markdown")).encode("utf-8"))
        with mock.patch.object(mod, "es_windows", return_value=True), mock.patch.dict(os.environ, {"HOME": str(self.home)}):
            self.assertFalse(mod.app_instalada(mod.LANZADOR_HUMAN_MARKDOWN, mod.LANZADORES_ANTIGUOS_HUMAN_MARKDOWN))  # Linux distingue mayúsculas
            with os_path_como(normcase=ntpath.normcase):
                self.assertTrue(mod.cmd_del_kit(cmd))
                self.assertTrue(mod.app_instalada(mod.LANZADOR_HUMAN_MARKDOWN, mod.LANZADORES_ANTIGUOS_HUMAN_MARKDOWN))

    def test_sin_el_cmd_ni_enlace_no_esta_instalada(self):
        mod = self.cargar()
        with mock.patch.object(mod, "es_windows", return_value=True), mock.patch.dict(os.environ, {"HOME": str(self.home)}):
            self.assertFalse(mod.app_instalada(mod.LANZADOR_HUMAN_MARKDOWN, mod.LANZADORES_ANTIGUOS_HUMAN_MARKDOWN))

    # PATH

    def test_el_path_se_anade_una_sola_vez_y_conserva_lo_que_habia(self):
        out, _ = self.ok(["--update"])
        valor, tipo = self.registro.valores["Path"]
        self.assertEqual(valor, "C:\\Windows;C:\\Otro;" + str(self.bin))
        self.assertEqual(tipo, RegistroFalso.REG_EXPAND_SZ)
        self.assertEqual(len(self.registro.escrituras), 1)
        self.assertIn("abre una terminal nueva", out)
        # Se avisa del cambio a las ventanas, con SendMessageTimeoutW(HWND_BROADCAST, WM_SETTINGCHANGE, …)
        enviar = self.windll.user32.SendMessageTimeoutW
        enviar.assert_called_once()
        self.assertEqual(enviar.call_args[0][:6], (0xFFFF, 0x1A, 0, "Environment", 2, 5000))
        # Una segunda ejecución no lo repite
        out, _ = self.ok(["--update"])
        self.assertEqual(self.registro.valores["Path"], (valor, tipo))
        self.assertEqual(len(self.registro.escrituras), 1)
        enviar.assert_called_once()
        self.assertNotIn("Path del usuario", out)

    def test_el_path_conserva_el_tipo_del_valor(self):
        self.registro = RegistroFalso("C:\\Windows", RegistroFalso.REG_SZ)
        self.ok(["--update"])
        self.assertEqual(self.registro.valores["Path"], ("C:\\Windows;" + str(self.bin), RegistroFalso.REG_SZ))

    def test_sin_path_en_el_registro_se_crea_con_expand_sz(self):
        self.registro = RegistroFalso()
        self.ok(["--update"])
        self.assertEqual(self.registro.valores["Path"], (str(self.bin), RegistroFalso.REG_EXPAND_SZ))

    def test_el_path_con_punto_y_coma_final_no_deja_uno_doble(self):
        self.registro = RegistroFalso("C:\\Windows;")
        self.ok(["--update"])
        self.assertEqual(self.registro.valores["Path"][0], "C:\\Windows;" + str(self.bin))

    def test_el_path_ya_con_la_carpeta_escrita_de_otra_forma_no_se_toca(self):
        mod = self.cargar()
        usuario = str(self.home)
        variantes = (
            "C:\\Windows;%USERPROFILE%\\.local\\bin",
            'C:\\Windows;"%s\\.local\\bin"' % usuario,
            "C:\\Windows;%s\\.local\\BIN\\;" % usuario,
        )
        for valor in variantes:
            registro = RegistroFalso(valor)
            with mock.patch.dict(sys.modules, {"winreg": registro}), mock.patch(
                "ctypes.windll", self.windll, create=True
            ), mock.patch.dict(os.environ, {"USERPROFILE": usuario}), mock.patch.object(
                mod, "es_windows", return_value=True
            ), os_path_como(normcase=ntpath.normcase, normpath=ntpath.normpath, expandvars=ntpath.expandvars):
                self.assertFalse(mod.anadir_al_path_windows(self.home / ".local" / "bin"), valor)
            self.assertEqual(registro.escrituras, [], valor)
        self.windll.user32.SendMessageTimeoutW.assert_not_called()

    def test_si_el_registro_falla_avisa_y_sigue(self):
        class Roto(RegistroFalso):
            def SetValueEx(self, *a):
                raise PermissionError(5, "denegado")

        self.registro = Roto("C:\\Windows")
        codigo, out, err = self.windows(["--update"])
        self.assertEqual(codigo, 0, err)
        self.assertIn("No se pudo añadir", err)
        self.assertIn("añádelo a mano", err)
        self.windll.user32.SendMessageTimeoutW.assert_not_called()

    def test_no_se_toca_bashrc_ni_zshrc(self):
        for rc in (".bashrc", ".zshrc", ".profile"):
            (self.home / rc).write_text("# mio\n")
        self.ok(["--human-markdown"])
        for rc in (".bashrc", ".zshrc", ".profile"):
            self.assertEqual((self.home / rc).read_text(), "# mio\n")
        # y sin ellos, no se crean
        for rc in (".bashrc", ".zshrc", ".profile"):
            (self.home / rc).unlink()
        self.ok(["--update"])
        self.assertEqual(sorted(p.name for p in self.home.iterdir()), [".claude", ".gitconfig", ".local"])

    # Comprobaciones al empezar

    def test_sin_poder_crear_enlaces_explica_el_modo_de_desarrollador_y_sale_con_1(self):
        with mock.patch("os.symlink", side_effect=OSError(1314, "Un cliente no dispone de un privilegio requerido")):
            codigo, out, err = self.windows(["--human-markdown"])
        self.assertEqual(codigo, 1)
        self.assertIn("No se pueden crear enlaces simbólicos", err)
        self.assertIn("Modo de desarrollador", err)
        self.assertIn("Para programadores", err)
        self.assertNotIn("Skills y agentes globales", out)
        self.assertSinEnlaces()
        self.assertNoExiste(self.hook_pc)

    def test_con_core_symlinks_a_false_explica_como_clonar_y_sale_con_1(self):
        subprocess.run(["git", "config", "core.symlinks", "false"], cwd=str(self.kit), check=True)
        codigo, out, err = self.windows(["--update"])
        self.assertEqual(codigo, 1)
        self.assertIn("core.symlinks", err)
        self.assertIn("git clone -c core.symlinks=true", err)
        self.assertIn("git checkout -- .", err)
        self.assertNotIn("Modo de desarrollador", err)
        self.assertSinEnlaces()

    def test_los_dos_problemas_se_dicen_a_la_vez(self):
        subprocess.run(["git", "config", "core.symlinks", "false"], cwd=str(self.kit), check=True)
        with mock.patch("os.symlink", side_effect=OSError(1314, "sin privilegio")):
            codigo, out, err = self.windows(["--update"])
        self.assertEqual(codigo, 1)
        self.assertIn("Modo de desarrollador", err)
        self.assertIn("core.symlinks", err)

    def test_ejemplo_spec_que_no_es_un_enlace_sale_con_1(self):
        destino = "../../../../human-markdown/lib/back/test/fixtures/banco-cuentas/spec.md"
        ejemplo = escribir(self.kit / "skills" / "global" / "k-human-markdown" / "references" / "ejemplo-spec.md", destino)
        codigo, out, err = self.windows(["--update"])
        self.assertEqual(codigo, 1)
        self.assertIn("skills/global/k-human-markdown/references/ejemplo-spec.md no es un enlace", err)
        self.assertIn("git clone -c core.symlinks=true", err)
        self.assertSinEnlaces()
        # Con un enlace de verdad (aunque cuelgue), pasa
        ejemplo.unlink()
        os.symlink(destino, str(ejemplo))
        self.ok(["--update"])

    def test_sin_ejemplo_spec_no_es_un_error(self):
        self.assertNoExiste(self.kit / "skills" / "global" / "k-human-markdown" / "references" / "ejemplo-spec.md")
        self.ok(["--update"])

    def test_sin_git_lo_dice(self):
        codigo, out, err = self.windows(["--update"], git={"return_value": (None, "")})
        self.assertEqual(codigo, 1)
        self.assertIn("Falta git (Git for Windows)", err)
        self.assertSinEnlaces()

    def test_las_comprobaciones_de_windows_no_se_hacen_en_linux(self):
        subprocess.run(["git", "config", "core.symlinks", "false"], cwd=str(self.kit), check=True)
        codigo, out, err = self.en_proceso(
            ["--update"], tty=False, puede_crear_enlaces={"side_effect": AssertionError("solo en Windows")}
        )
        self.assertEqual(codigo, 0, err)
        self.assertNotIn("core.symlinks", err)
        self.assertNoExiste(self.bin / "agent-kit-install.cmd")

    def test_core_longpaths_distinto_de_true_solo_avisa(self):
        _, err = self.ok(["--update"])
        self.assertIn("core.longpaths", err)
        self.assertTrue((self.bin / "agent-kit-install.cmd").is_file())  # y sigue
        subprocess.run(["git", "config", "core.longpaths", "false"], cwd=str(self.kit), check=True)
        _, err = self.ok(["--update"])
        self.assertIn("core.longpaths", err)
        subprocess.run(["git", "config", "core.longpaths", "true"], cwd=str(self.kit), check=True)
        _, err = self.ok(["--update"])
        self.assertNotIn("core.longpaths", err)
        self.assertEqual(err, "")

    # Software Factory

    def test_la_software_factory_del_config_se_quita_en_windows(self):
        config = self.proj / "agents.config.json"
        escribir(
            config,
            json.dumps(
                {
                    "repositorio": "github",
                    "ramaPrincipalDesarrollo": "develop",
                    "wiki": "agents_wiki",
                    "planes": "agents_plans",
                    "logongas/agent-kit": {"grupos": ["java"], "aplicaciones": ["human-markdown", "software-factory"]},
                }
            ),
        )
        _, err = self.ok([])
        self.assertIn('La aplicación "software-factory" de agents.config.json ya no existe: se quita', err)
        datos = json.loads(config.read_text(encoding="utf-8"))
        self.assertEqual(datos["logongas/agent-kit"], {"grupos": ["java"], "aplicaciones": ["human-markdown"]})
        self.assertNoExiste(self.bin / "software-factory")
        self.assertTrue((self.bin / "human-markdown.cmd").is_file())

    # human-markdown

    def test_no_se_borra_la_copia_antigua_ni_se_busca_con_pgrep_en_windows(self):
        vieja = self.xdg / "human-markdown" / "app"
        escribir(vieja / "back" / "dist" / "x.js", "x")
        self.ok(["--human-markdown"], hay_proceso={"side_effect": AssertionError("pgrep")})
        self.assertTrue((vieja / "back" / "dist" / "x.js").is_file())

    # Hooks y exclude

    def test_los_hooks_se_escriben_con_lf_y_la_ruta_del_kit_con_barras(self):
        self.ok(["--human-markdown"])
        post_merge = self.hook_pm.read_bytes()
        self.assertEqual(post_merge, b'#!/bin/sh\nexec "%s/agent-kit-install.sh" --update\n' % str(self.kit).encode())
        pre_commit = self.hook_pc.read_bytes()
        self.assertIn(b"human-markdown/lib/pre-commit", pre_commit)
        for datos in (post_merge, pre_commit):
            self.assertNotIn(b"\r", datos)
            self.assertNotIn(b"\\", datos)

    def test_escribir_texto_no_traduce_los_fines_de_linea(self):
        mod = self.cargar()
        destino = self.base / "hook"
        with mock.patch("builtins.open", wraps=open) as abrir:
            mod.escribir_texto(destino, "a\nb\n")
        self.assertEqual(abrir.call_args[1]["newline"], "\n")  # en Windows, sin esto saldría \r\n
        self.assertEqual(destino.read_bytes(), b"a\nb\n")

    def test_las_entradas_del_exclude_van_con_barras_aunque_la_ruta_lleve_contrabarras(self):
        relpath = os.path.relpath
        with mock.patch("os.path.relpath", side_effect=lambda p, base: relpath(p, base).replace("/", "\\")):
            self.ok(["--groups", "java", "--no-config"])
        exclude = self.exclude()
        self.assertIn("/.claude/skills/s-java-1\n", exclude)
        self.assertIn("/.claude/agents/a-java.md\n", exclude)
        self.assertNotIn("\\", exclude)

    # Rutas

    def test_el_prefijo_de_rutas_largas_se_quita_solo_en_windows(self):
        mod = self.cargar()
        self.assertEqual(mod.sin_prefijo_largo("\\\\?\\C:\\kit"), "\\\\?\\C:\\kit")  # en Linux no se toca
        with mock.patch.object(mod, "es_windows", return_value=True):
            self.assertEqual(mod.sin_prefijo_largo("\\\\?\\C:\\kit\\skills"), "C:\\kit\\skills")
            self.assertEqual(mod.sin_prefijo_largo("\\\\?\\UNC\\srv\\share\\kit"), "\\\\srv\\share\\kit")
            self.assertEqual(mod.sin_prefijo_largo("C:\\kit"), "C:\\kit")
            with mock.patch("os.path.realpath", return_value="\\\\?\\C:\\kit"):
                self.assertEqual(mod.real("x"), "C:\\kit")
            with mock.patch("os.readlink", return_value="\\\\?\\C:\\kit\\skills\\x"):
                self.assertEqual(mod.leer_enlace("x"), "C:\\kit\\skills\\x")

    def test_rutas_con_prefijo_largo_y_otras_mayusculas_son_la_misma(self):
        mod = self.cargar()
        resueltas = {"a": "\\\\?\\C:\\Kit\\Skills\\X", "b": "c:\\kit\\skills\\x", "c": "C:\\Otro\\Skills\\X"}
        with mock.patch.object(mod, "es_windows", return_value=True), mock.patch(
            "os.path.realpath", side_effect=lambda r: resueltas[r]
        ), os_path_como(normcase=ntpath.normcase):
            self.assertEqual(mod.norm("a"), mod.norm("b"))
            self.assertNotEqual(mod.norm("a"), mod.norm("c"))

    def test_un_enlace_del_kit_con_otras_mayusculas_se_reconoce_como_del_kit(self):
        mod = self.cargar()
        skills = self.home / ".claude" / "skills"
        skills.mkdir(parents=True)
        mayusculas = str(self.kit).upper()
        os.symlink(mayusculas + "/skills/global/s-global-1", str(skills / "s-global-1"))  # el mismo, escrito en mayúsculas
        os.symlink(mayusculas + "/skills/global/borrado", str(skills / "borrado"))  # del kit y ya no existe
        os.symlink(str(self.base / "ajeno"), str(skills / "ajeno"))
        with mock.patch.object(mod, "es_windows", return_value=True), os_path_como(normcase=ntpath.normcase):
            self.assertTrue(mod.en_kit(skills / "s-global-1"))
            self.assertTrue(mod.enlace_al_kit(skills / "borrado"))
            self.assertFalse(mod.enlace_al_kit(skills / "ajeno"))
            self.assertEqual(mod.resto_bajo(mayusculas + "/skills/java/s-java-1", self.kit / "skills"), "java/s-java-1")
        # Control: sin el normcase de Windows (Linux distingue mayúsculas) no son del kit
        with mock.patch.object(mod, "es_windows", return_value=True):
            self.assertFalse(mod.en_kit(skills / "s-global-1"))

    def test_en_el_run_completo_el_enlace_en_mayusculas_no_se_toca_ni_se_avisa(self):
        skills = self.home / ".claude" / "skills"
        skills.mkdir(parents=True)
        mayusculas = str(self.kit).upper()
        os.symlink(mayusculas + "/skills/global/s-global-1", str(skills / "s-global-1"))
        os.symlink(mayusculas + "/skills/global/borrado", str(skills / "borrado"))
        with os_path_como(normcase=ntpath.normcase):
            codigo, out, err = self.windows(["--update"])
        self.assertEqual(codigo, 0, err)
        self.assertNotIn("no lo toco", err)
        self.assertNotIn("s-global-1", out)  # ni + ni ~: ya estaba
        self.assertEqual(os.readlink(str(skills / "s-global-1")), mayusculas + "/skills/global/s-global-1")
        self.assertNoExiste(skills / "borrado")  # era del kit y ya no existe: se quita
        self.assertEnlace(skills / "s-global-2", self.kit / "skills" / "global" / "s-global-2")


if __name__ == "__main__":
    unittest.main()
