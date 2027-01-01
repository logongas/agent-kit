import os
import subprocess
import tempfile
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx

from agent_sandbox import sbx, setup, template


class Base(unittest.TestCase):
    def setUp(self):
        self.fake = fakesbx.FakeSbx(self)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.cache = os.path.join(self.tmp.name, "cache")
        patch = unittest.mock.patch.dict(os.environ, {"XDG_CACHE_HOME": self.cache})
        patch.start()
        self.addCleanup(patch.stop)
        self.log = []
        # La salida de `docker build` (la que ve la persona en la terminal) no va al informe de los tests.
        salida = unittest.mock.patch.object(template, "BUILD_OUTPUT", subprocess.DEVNULL)
        salida.start()
        self.addCleanup(salida.stop)

    def build(self):
        return template.build(log=self.log.append)

    def tars(self):
        carpeta = os.path.join(self.cache, "agent-sandbox")
        return sorted(os.listdir(carpeta)) if os.path.isdir(carpeta) else []


class RutasTest(Base):
    def test_cache_dir_usa_xdg_cache_home(self):
        self.assertEqual(template.cache_dir(), os.path.join(self.cache, "agent-sandbox"))

    def test_cache_dir_sin_xdg_es_home_cache(self):
        with unittest.mock.patch.dict(os.environ, {"HOME": "/home/x"}):
            os.environ.pop("XDG_CACHE_HOME")
            self.assertEqual(template.cache_dir(), "/home/x/.cache/agent-sandbox")

    def test_template_dir_tiene_el_dockerfile(self):
        self.assertTrue(os.path.isfile(os.path.join(template.template_dir(), "Dockerfile")))

    def test_el_contexto_es_la_raiz_del_kit_con_lo_que_copia_el_dockerfile(self):
        for nombre in ("agent-kit-install.sh", "lib/agent-kit-install.py", "skills/global"):
            self.assertTrue(os.path.exists(os.path.join(template.kit_dir(), nombre)), nombre)

    def test_la_referencia_es_la_que_normaliza_sbx(self):
        self.assertEqual(template.REF, "docker.io/library/agent-sandbox:latest")


class DockerfileTest(unittest.TestCase):
    """El Dockerfile real lleva lo que pide la decisión «Plantilla propia» (no se construye aquí)."""

    @classmethod
    def setUpClass(cls):
        with open(os.path.join(template.template_dir(), "Dockerfile"), encoding="utf-8") as f:
            cls.texto = f.read()

    def test_parte_de_la_imagen_de_claude_code_de_sbx(self):
        self.assertIn("FROM docker/sandbox-templates:claude-code-docker\n", self.texto)

    def test_lleva_cada_herramienta(self):
        for trozo in (
            "https://opencode.ai/v2/install",
            "echo sandbox > /etc/agent-kit-sitio",  # con esto el instalador del kit sabe dónde está
            "openjdk-21-jdk-headless",
            "update-alternatives --set java ",
            "update-alternatives --set javac ",
            "JAVA_HOME=/usr/lib/jvm/java-25-openjdk-amd64",
            "https://start.spring.io/starter.zip",
            "javaVersion=25",
            "dependencies=web,data-jpa,validation,h2,postgresql",
            "mvn -B -q package",
            "https://nodejs.org/dist/index.json",
            "agent-kit-install.sh --only-tools --groups java,angular,nestjs",
            "google-chrome-stable_current_amd64.deb",
            "CHROME_BIN=/usr/bin/google-chrome-stable",
            "playwright install --with-deps chromium",
            "postgresql-client",
            "default-mysql-client",
            "python3-pip",
            "python3-venv",
            "uv",
            "claude update",
        ):
            with self.subTest(trozo=trozo):
                self.assertIn(trozo, self.texto)

    def test_claude_update_va_al_final_como_agent(self):
        despues = self.texto[self.texto.rindex("claude update"):]
        antes = self.texto[: self.texto.rindex("claude update")]
        self.assertEqual(antes.count("USER agent"), 1)
        self.assertGreater(antes.rindex("USER agent"), antes.rindex("USER root"))
        self.assertNotIn("USER root", despues)
        self.assertNotIn("RUN ", despues)

    def test_opencode_esta_en_el_path(self):
        self.assertIn("ENV PATH=/home/agent/.opencode/bin:$PATH", self.texto)


class BuildTest(Base):
    def test_construye_guarda_y_carga(self):
        medidas = self.build()
        build = self.fake.docker_calls("build")
        self.assertEqual(len(build), 1)
        self.assertEqual(
            build[0]["argv"],
            ["build", "--pull", "--no-cache", "-t", "agent-sandbox:latest",
             "-f", os.path.join(template.template_dir(), "Dockerfile"), template.kit_dir()],
        )
        self.assertEqual(build[0]["stdin_kind"], "devnull")
        self.assertTrue(build[0]["build"]["pull"] and build[0]["build"]["no_cache"])
        self.assertEqual(build[0]["build"]["context"], template.kit_dir())
        self.assertIn("FROM docker/sandbox-templates:claude-code-docker", build[0]["build"]["dockerfile"])
        guardar = self.fake.docker_calls("image save")
        self.assertEqual(len(guardar), 1)
        self.assertEqual(guardar[0]["argv"][:3], ["image", "save", "-o"])
        self.assertEqual(guardar[0]["argv"][4], "agent-sandbox:latest")
        cargar = self.fake.last_call("template load")
        self.assertEqual(cargar.rest, [guardar[0]["argv"][3]])
        self.assertTrue(cargar.no_input)
        self.assertIn("agent-sandbox:latest", self.fake.docker_images())
        self.assertGreater(medidas["seconds"], 0)
        self.assertEqual(medidas["image_bytes"], 4096)
        self.assertEqual(medidas["template_bytes"], 1048576)

    def test_el_orden_es_construir_guardar_cargar(self):
        self.build()
        docker = [c["command"] for c in self.fake.docker_calls()]
        self.assertEqual(docker, ["image inspect", "build", "image inspect", "image save", "image inspect"])
        self.assertEqual(self.fake.commands(), ["template load", "template ls"])

    def test_la_plantilla_queda_en_sbx_template_ls(self):
        self.assertFalse(template.exists())
        self.build()
        self.assertTrue(template.exists())
        plantilla = template.find()
        self.assertEqual((plantilla["repository"], plantilla["tag"]), ("docker.io/library/agent-sandbox", "latest"))

    def test_find_no_confunde_otras_plantillas(self):
        self.fake.add_template("docker.io/library/agent-sandbox-otra", "latest")
        self.fake.add_template("docker.io/library/agent-sandbox", "v1")
        self.assertIsNone(template.find())

    def test_el_tar_va_en_la_cache_no_en_tmp_y_se_borra(self):
        self.build()
        ruta = self.fake.docker_calls("image save")[0]["argv"][3]
        carpeta = os.path.join(self.cache, "agent-sandbox")
        self.assertEqual(os.path.dirname(ruta), carpeta)
        self.assertTrue(os.path.basename(ruta).startswith("template-"))
        self.assertTrue(ruta.endswith(".tar"))
        self.assertEqual(self.tars(), [])

    def test_borra_los_tar_que_dejo_un_proceso_muerto(self):
        carpeta = os.path.join(self.cache, "agent-sandbox")
        os.makedirs(carpeta)
        for nombre in ("template-vieja.tar", "otro.txt"):
            open(os.path.join(carpeta, nombre), "w").close()
        self.build()
        self.assertEqual(self.tars(), ["otro.txt"])

    def test_la_construccion_anterior_se_borra(self):
        self.build()
        primera = self.fake.docker_images()["agent-sandbox:latest"]["id"]
        self.build()
        segunda = self.fake.docker_images()["agent-sandbox:latest"]["id"]
        self.assertNotEqual(primera, segunda)
        borrados = [c["argv"] for c in self.fake.docker_calls("image rm")]
        self.assertEqual(borrados, [["image", "rm", primera]])

    def test_si_no_se_puede_borrar_la_anterior_no_falla(self):
        self.fake.add_docker_image("agent-sandbox:latest", image_id="sha256:" + "a" * 64)
        self.fake.docker_respond("image rm", code=1, stderr="in use")
        self.build()
        self.assertTrue(template.exists())

    def test_el_progreso_va_en_espanol(self):
        self.build()
        self.assertEqual(len(self.log), 3)
        self.assertIn("Construyendo", self.log[0])
        self.assertIn("Guardando", self.log[1])
        self.assertIn("Cargando", self.log[2])

    def test_falla_la_construccion(self):
        self.fake.docker_respond("build", code=1, stderr="ERROR: boom")
        with self.assertRaises(template.TemplateError) as ctx:
            self.build()
        self.assertIn("docker build", str(ctx.exception))
        self.assertEqual(self.fake.docker_calls("image save"), [])
        self.assertEqual(self.fake.calls("template load"), [])
        self.assertEqual(self.tars(), [])

    def test_falla_guardar_y_no_deja_el_tar(self):
        self.fake.docker_respond("image save", code=1, stderr="no space left on device")
        with self.assertRaises(template.TemplateError) as ctx:
            self.build()
        self.assertIn("no space left", str(ctx.exception))
        self.assertEqual(self.fake.calls("template load"), [])
        self.assertEqual(self.tars(), [])

    def test_falla_cargar_y_no_deja_el_tar(self):
        self.fake.respond("template load", code=1, stderr="error: boom")
        with self.assertRaises(sbx.SbxError):
            self.build()
        self.assertEqual(self.tars(), [])

    def test_si_sbx_no_la_lista_tras_cargar_es_un_error(self):
        self.fake.respond("template load", code=0, stdout="Loaded 0 image(s)\n")
        with self.assertRaises(template.TemplateError) as ctx:
            self.build()
        self.assertIn("sbx template ls", str(ctx.exception))
        self.assertEqual(self.tars(), [])

    def test_sin_docker_en_el_path(self):
        vacio = os.path.join(self.tmp.name, "vacio")
        os.mkdir(vacio)
        with unittest.mock.patch.dict(os.environ, {"PATH": vacio}):
            with self.assertRaises(template.TemplateError) as ctx:
                self.build()
        self.assertIn("No se encuentra docker", str(ctx.exception))
        self.assertEqual(self.tars(), [])

    def test_limite_de_la_construccion(self):
        self.fake.docker_configure(build_sleep=5)
        with unittest.mock.patch.object(template, "BUILD_LIMIT", 0.3):
            with self.assertRaises(template.TemplateError) as ctx:
                self.build()
        self.assertIn("límite", str(ctx.exception))

    def test_sin_dockerfile(self):
        with unittest.mock.patch.object(template, "template_dir", return_value=self.tmp.name):
            with self.assertRaises(template.TemplateError) as ctx:
                self.build()
        self.assertIn("Dockerfile", str(ctx.exception))
        self.assertEqual(self.fake.docker_calls(), [])


class FormatoTest(unittest.TestCase):
    def test_human_bytes(self):
        self.assertEqual(setup.human_bytes(None), "?")
        self.assertEqual(setup.human_bytes(512), "512 B")
        self.assertEqual(setup.human_bytes(1048576), "1,0 MB")
        self.assertEqual(setup.human_bytes(3698912727), "3,4 GB")

    def test_human_time(self):
        self.assertEqual(setup.human_time(7.2), "7 s")
        self.assertEqual(setup.human_time(753), "12 min 33 s")


if __name__ == "__main__":
    unittest.main()
