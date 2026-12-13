"""Tests de planes.py. Solo biblioteca estándar:

    python3 -m unittest discover -s skills/global/do-plan -p 'test_*.py'

Cada test monta un repositorio en un directorio temporal y lanza planes.py con
subprocess desde él, así que no toca nada fuera de ese directorio.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

PLANES_PY = os.path.join(os.path.dirname(os.path.abspath(__file__)), "planes.py")

PROYECTO_A = "20261210-100000-0-proyecto-a"
PROYECTO_B = "20261210-110000-0-proyecto-b"


class PlanesTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.repo = os.path.realpath(self._tmp.name)
        subprocess.run(["git", "init", "-q"], cwd=self.repo, check=True)
        with open(os.path.join(self.repo, "agents.config.json"), "w", encoding="utf-8") as f:
            json.dump({"planes": "agents_plans", "wiki": "agents_wiki"}, f)
        self.planes = os.path.join(self.repo, "agents_plans")
        os.makedirs(self.planes)
        # Proyecto A: especificacion <- diseno <- tareas (la hoja), con una parte
        # (tareas-001.md) y un anexo (diseno/anexo.md).
        self.escribir(PROYECTO_A, "especificacion.md", "Especificación")
        self.escribir(PROYECTO_A, "diseno.md", "Diseño", ["especificacion.md"])
        self.escribir(PROYECTO_A, "tareas.md", "Tareas", ["diseno.md"])
        self.escribir(PROYECTO_A, "tareas-001.md", "Tareas fase 1")
        self.escribir(PROYECTO_A, "diseno/anexo.md", "Anexo")
        # Proyecto B: un solo plan.
        self.escribir(PROYECTO_B, "unico.md", "Único")

    # Ayudas

    def escribir(self, proyecto, nombre, titulo, sources=()):
        ruta = os.path.join(self.planes, proyecto, nombre)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        cabecera = f"---\ndescription: {titulo}\n"
        if sources:
            cabecera += "sources:\n" + "".join(f"  - resource: {s}\n" for s in sources)
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(cabecera + f"---\n\n# {titulo}\n")
        return ruta

    def ruta(self, proyecto, nombre):
        return os.path.join(self.planes, proyecto, nombre)

    def lanzar(self, *args):
        return subprocess.run([sys.executable, "-I", PLANES_PY, *args], cwd=self.repo,
                              capture_output=True, text=True)

    def ok(self, *args):
        r = self.lanzar(*args)
        self.assertEqual(r.returncode, 0, f"{args}: {r.stderr}")
        return r.stdout

    def error(self, *args):
        r = self.lanzar(*args)
        self.assertNotEqual(r.returncode, 0, f"{args} debería fallar: {r.stdout}")
        self.assertTrue(r.stderr.strip(), "debería explicar el error por stderr")
        return r.stderr

    def hojas(self, *args):
        """Los nombres (carpeta/fichero) de las hojas que da `hojas`."""
        salida = self.ok("hojas", *args)
        return sorted(self.nombre(l.split("\t")[0], 2) for l in salida.splitlines())

    @staticmethod
    def nombre(ruta, niveles=1):
        """Los últimos `niveles` componentes de la ruta, separados por «/»."""
        partes = []
        for _ in range(niveles):
            ruta, ultimo = os.path.split(ruta)
            partes.insert(0, ultimo)
        return "/".join(partes)

    def marcar_aplicado(self, proyecto, nombre):
        base = nombre[:-len(".md")]
        with open(self.ruta(proyecto, f"{base}.aplicado.json"), "w", encoding="utf-8") as f:
            json.dump({"sesiones": [], "duracion": 0}, f)

    def leer(self, proyecto, nombre):
        with open(self.ruta(proyecto, nombre), encoding="utf-8") as f:
            return json.load(f)

    TAREAS = os.path.join("agents_plans", PROYECTO_A, "tareas.md")

    def tareas(self):
        return self.ruta(PROYECTO_A, "tareas.md")

    def temporal(self):
        return self.ruta(PROYECTO_A, ".tareas.aplicado.json")

    def definitivo(self):
        return self.ruta(PROYECTO_A, "tareas.aplicado.json")

    # hojas

    def test_hojas_sin_aplicados(self):
        self.assertEqual(self.hojas(), [f"{PROYECTO_A}/tareas.md", f"{PROYECTO_B}/unico.md"])

    def test_hojas_sin_los_aplicados(self):
        self.marcar_aplicado(PROYECTO_B, "unico.md")
        self.assertEqual(self.hojas(), [f"{PROYECTO_A}/tareas.md"])

    def test_hojas_de_un_proyecto_sin_los_aplicados(self):
        carpeta = os.path.join("agents_plans", PROYECTO_B)
        self.assertEqual(self.hojas(carpeta), [f"{PROYECTO_B}/unico.md"])
        self.marcar_aplicado(PROYECTO_B, "unico.md")
        self.assertEqual(self.hojas(carpeta), [])
        self.assertEqual(self.hojas("--todas", carpeta), [f"{PROYECTO_B}/unico.md"])
        self.assertEqual(self.hojas(carpeta, "--todas"), [f"{PROYECTO_B}/unico.md"])

    def test_hojas_todas_incluye_los_aplicados(self):
        self.marcar_aplicado(PROYECTO_B, "unico.md")
        self.assertEqual(self.hojas("--todas"),
                         [f"{PROYECTO_A}/tareas.md", f"{PROYECTO_B}/unico.md"])

    def test_proyecto_con_la_hoja_aplicada_no_sale(self):
        self.marcar_aplicado(PROYECTO_A, "tareas.md")
        # Los antecesores siguen nombrados por sources: no se vuelven hojas.
        self.assertEqual(self.hojas(), [f"{PROYECTO_B}/unico.md"])
        self.assertEqual(self.hojas("--todas"),
                         [f"{PROYECTO_A}/tareas.md", f"{PROYECTO_B}/unico.md"])

    def test_el_temporal_no_cuenta_como_aplicado(self):
        self.ok("sesion-inicio", self.tareas())
        self.assertEqual(self.hojas(), [f"{PROYECTO_A}/tareas.md", f"{PROYECTO_B}/unico.md"])

    # sesion-inicio

    def test_sesion_inicio_crea_el_temporal(self):
        self.ok("sesion-inicio", self.tareas())
        datos = self.leer(PROYECTO_A, ".tareas.aplicado.json")
        self.assertEqual(list(datos), ["sesiones"])
        self.assertEqual(len(datos["sesiones"]), 1)
        sesion = datos["sesiones"][0]
        self.assertEqual(list(sesion), ["inicio", "fin", "duracion"])
        self.assertTrue(sesion["inicio"])
        self.assertNotIn(".", sesion["inicio"], "sin microsegundos")
        self.assertIsNone(sesion["fin"])
        self.assertIsNone(sesion["duracion"])
        self.assertFalse(os.path.exists(self.definitivo()))

    def test_segunda_sesion_inicio_deja_la_anterior_sin_fin(self):
        self.ok("sesion-inicio", self.tareas())
        self.ok("sesion-inicio", self.tareas())
        sesiones = self.leer(PROYECTO_A, ".tareas.aplicado.json")["sesiones"]
        self.assertEqual(len(sesiones), 2)
        for s in sesiones:
            self.assertIsNone(s["fin"])
            self.assertIsNone(s["duracion"])

    def test_sesion_inicio_acepta_ruta_relativa(self):
        self.ok("sesion-inicio", self.TAREAS)
        self.assertTrue(os.path.isfile(self.temporal()))

    def test_sesion_inicio_no_toca_el_definitivo(self):
        previo = {"sesiones": [{"inicio": "2026-12-10T10:00:00+01:00",
                                "fin": "2026-12-10T10:01:00+01:00", "duracion": 60}],
                  "duracion": 60}
        with open(self.definitivo(), "w", encoding="utf-8") as f:
            json.dump(previo, f)
        self.ok("sesion-inicio", self.tareas())
        self.assertEqual(self.leer(PROYECTO_A, "tareas.aplicado.json"), previo)

    # sesion-fin

    def test_sesion_fin_sin_aplicado_cierra_la_sesion(self):
        self.ok("sesion-inicio", self.tareas())
        self.ok("sesion-fin", self.tareas())
        datos = self.leer(PROYECTO_A, ".tareas.aplicado.json")
        sesion = datos["sesiones"][0]
        self.assertIsNotNone(sesion["fin"])
        self.assertIsInstance(sesion["duracion"], int)
        self.assertGreaterEqual(sesion["duracion"], 0)
        self.assertNotIn("duracion", datos, "la duración total solo va en el definitivo")
        self.assertFalse(os.path.exists(self.definitivo()))

    def test_sesion_fin_aplicado_crea_el_definitivo(self):
        # Una sesión cortada (sin fin, no cuenta) y otra que se cierra.
        self.ok("sesion-inicio", self.tareas())
        self.ok("sesion-inicio", self.tareas())
        self.ok("sesion-fin", self.tareas(), "--aplicado")
        datos = self.leer(PROYECTO_A, "tareas.aplicado.json")
        self.assertEqual(len(datos["sesiones"]), 2)
        self.assertIsNone(datos["sesiones"][0]["fin"])
        self.assertIsNone(datos["sesiones"][0]["duracion"])
        self.assertIsNotNone(datos["sesiones"][1]["fin"])
        self.assertEqual(datos["duracion"], datos["sesiones"][1]["duracion"])
        self.assertFalse(os.path.exists(self.temporal()))
        self.assertEqual(self.hojas(), [f"{PROYECTO_B}/unico.md"])

    def test_sesion_fin_aplicado_suma_las_duraciones(self):
        temporal = {"sesiones": [
            {"inicio": "2026-12-10T10:00:00+01:00", "fin": "2026-12-10T10:00:30+01:00", "duracion": 30},
            {"inicio": "2026-12-10T11:00:00+01:00", "fin": "2026-12-10T11:01:10+01:00", "duracion": 70},
            {"inicio": "2026-12-10T12:00:00+01:00", "fin": None, "duracion": None},
        ]}
        with open(self.temporal(), "w", encoding="utf-8") as f:
            json.dump(temporal, f)
        self.ok("sesion-fin", self.tareas(), "--aplicado")
        datos = self.leer(PROYECTO_A, "tareas.aplicado.json")
        ultima = datos["sesiones"][2]
        self.assertEqual(datos["duracion"], 30 + 70 + ultima["duracion"])
        self.assertGreater(ultima["duracion"], 0)
        self.assertFalse(os.path.exists(self.temporal()))

    def test_sesion_fin_calcula_la_duracion_con_la_hora_de_inicio(self):
        # Inicio muy antiguo: la duración es fin - inicio, en segundos enteros.
        temporal = {"sesiones": [
            {"inicio": "2020-01-01T00:00:00+00:00", "fin": None, "duracion": None}]}
        with open(self.temporal(), "w", encoding="utf-8") as f:
            json.dump(temporal, f)
        self.ok("sesion-fin", self.tareas())
        sesion = self.leer(PROYECTO_A, ".tareas.aplicado.json")["sesiones"][0]
        self.assertGreater(sesion["duracion"], 6 * 365 * 24 * 3600)
        self.assertIsInstance(sesion["duracion"], int)

    def test_con_definitivo_previo_las_sesiones_nuevas_van_al_final(self):
        previas = [
            {"inicio": "2026-12-09T10:00:00+01:00", "fin": "2026-12-09T10:01:40+01:00", "duracion": 100},
            {"inicio": "2026-12-09T11:00:00+01:00", "fin": "2026-12-09T11:00:20+01:00", "duracion": 20},
        ]
        with open(self.definitivo(), "w", encoding="utf-8") as f:
            json.dump({"sesiones": previas, "duracion": 120}, f)
        self.ok("sesion-inicio", self.tareas())
        self.ok("sesion-fin", self.tareas(), "--aplicado")
        datos = self.leer(PROYECTO_A, "tareas.aplicado.json")
        self.assertEqual(datos["sesiones"][:2], previas)
        self.assertEqual(len(datos["sesiones"]), 3)
        nueva = datos["sesiones"][2]
        self.assertIsNotNone(nueva["fin"])
        self.assertEqual(datos["duracion"], 120 + nueva["duracion"])
        self.assertFalse(os.path.exists(self.temporal()))

    def test_sesion_fin_sin_sesion_abierta_da_error(self):
        self.error("sesion-fin", self.tareas())
        self.error("sesion-fin", self.tareas(), "--aplicado")
        self.assertFalse(os.path.exists(self.temporal()))
        self.assertFalse(os.path.exists(self.definitivo()))

    def test_sesion_fin_con_la_sesion_ya_cerrada_da_error(self):
        self.ok("sesion-inicio", self.tareas())
        self.ok("sesion-fin", self.tareas())
        antes = self.leer(PROYECTO_A, ".tareas.aplicado.json")
        self.error("sesion-fin", self.tareas())
        self.assertEqual(self.leer(PROYECTO_A, ".tareas.aplicado.json"), antes)

    # Rutas que no son un plan

    def test_sesion_inicio_sobre_una_parte_da_error(self):
        self.error("sesion-inicio", self.ruta(PROYECTO_A, "tareas-001.md"))
        self.assertFalse(os.path.exists(self.ruta(PROYECTO_A, ".tareas-001.aplicado.json")))

    def test_sesion_inicio_sobre_un_anexo_da_error(self):
        self.error("sesion-inicio", self.ruta(PROYECTO_A, "diseno/anexo.md"))
        self.assertFalse(os.path.exists(self.ruta(PROYECTO_A, "diseno/.anexo.aplicado.json")))

    def test_sesion_fin_sobre_una_parte_o_un_anexo_da_error(self):
        self.error("sesion-fin", self.ruta(PROYECTO_A, "tareas-001.md"))
        self.error("sesion-fin", self.ruta(PROYECTO_A, "diseno/anexo.md"))

    def test_sesion_sobre_un_plan_que_no_existe_da_error(self):
        self.error("sesion-inicio", self.ruta(PROYECTO_A, "no-existe.md"))

    # Lo que no cambia

    def test_cadena_no_cambia(self):
        salida = self.ok("cadena", self.tareas())
        nombres = [self.nombre(l.split("\t")[0]) for l in salida.splitlines()]
        self.assertEqual(nombres, ["especificacion.md", "diseno.md", "tareas.md", "tareas-001.md"])

    def test_carpetas(self):
        self.assertEqual(self.ok("carpetas").strip(), "agents_plans\tagents_wiki")


    def test_las_rutas_salen_con_barra_normal(self):
        for linea in self.ok("cadena", self.tareas()).splitlines():
            self.assertNotIn("\\", linea.split("\t")[0])

    def test_salida_en_utf8_y_con_lf(self):
        self.escribir(PROYECTO_B, "unico.md", "Único ✅")
        r = subprocess.run([sys.executable, "-I", PLANES_PY, "hojas"], cwd=self.repo,
                           capture_output=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("Único ✅".encode("utf-8"), r.stdout)
        self.assertNotIn(b"\r", r.stdout)

    def test_los_json_de_aplicado_llevan_lf(self):
        self.ok("sesion-inicio", self.tareas())
        with open(self.temporal(), "rb") as f:
            self.assertNotIn(b"\r", f.read())
        self.ok("sesion-fin", self.tareas(), "--aplicado")
        with open(self.definitivo(), "rb") as f:
            self.assertNotIn(b"\r", f.read())


GUARDIA_DIR = os.path.dirname(os.path.abspath(__file__))
GUARDIA_PY = os.path.join(GUARDIA_DIR, "guardia.py")
GUARDIA_SH = os.path.join(GUARDIA_DIR, "guardia.sh")

# Lanza guardia.es_plan con os.path de Windows (ntpath) y escribe los resultados en JSON.
# Va en un subproceso: guardia.py cambia la codificación de stdout y stderr al importarse.
SIMULAR_WINDOWS = r"""
import json, ntpath, os, sys
sys.path.insert(0, sys.argv[1])
import guardia
os.path = ntpath
raiz = os.environ["CLAUDE_PROJECT_DIR"]
print(json.dumps([guardia.es_plan(r, raiz, "agents_plans") for r in sys.argv[2:]]))
"""

PLAN_WIN = "20261211-003402-0-instalador"


class GuardiaTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.repo = os.path.realpath(self._tmp.name)
        subprocess.run(["git", "init", "-q"], cwd=self.repo, check=True)
        with open(os.path.join(self.repo, "agents.config.json"), "w", encoding="utf-8") as f:
            json.dump({"planes": "agents_plans", "wiki": "agents_wiki"}, f)
        self.plan = os.path.join(self.repo, "agents_plans", PLAN_WIN, "tareas.md")

    def hook(self, herramienta, entrada, comando=None, stdin=None, entorno=None, cwd=None):
        """Lanza guardia.py (por guardia.sh si comando es None) con la llamada dada."""
        datos = stdin if stdin is not None else json.dumps(
            {"tool_name": herramienta, "tool_input": entrada, "cwd": cwd or self.repo},
            ensure_ascii=False).encode("utf-8")
        env = dict(os.environ, CLAUDE_PROJECT_DIR=self.repo)
        env.update(entorno or {})
        return subprocess.run(comando or [sys.executable, GUARDIA_PY], input=datos,
                              cwd=self.repo, capture_output=True, env=env)

    def permitido(self, herramienta, entrada):
        r = self.hook(herramienta, entrada)
        self.assertEqual(r.returncode, 0, r.stderr.decode("utf-8"))

    def denegado(self, herramienta, entrada, texto="", entorno=None):
        r = self.hook(herramienta, entrada, entorno=entorno)
        self.assertEqual(r.returncode, 2, f"{herramienta} {entrada} debería denegarse")
        self.assertIn(texto, r.stderr.decode("utf-8"))

    def pregunta(self, herramienta, entrada, texto=""):
        """La guardia no deniega: pide al usuario que decida (permissionDecision «ask»)."""
        r = self.hook(herramienta, entrada)
        self.assertEqual(r.returncode, 0, r.stderr.decode("utf-8"))
        salida = json.loads(r.stdout.decode("utf-8"))["hookSpecificOutput"]
        self.assertEqual(salida["permissionDecision"], "ask", f"{herramienta} {entrada} debería preguntar")
        self.assertIn(texto, salida["permissionDecisionReason"])

    # Write y Edit

    def test_write_en_un_plan_se_permite(self):
        self.permitido("Write", {"file_path": self.plan})
        self.permitido("Edit", {"file_path": os.path.join(
            self.repo, "agents_plans", PLAN_WIN, "tareas", "anexo.md")})

    def test_write_en_el_repositorio_pregunta(self):
        self.pregunta("Write", {"file_path": os.path.join(self.repo, "src", "a.py")})
        self.pregunta("Write", {"file_path": "x.py"})  # relativa al cwd, que es el repositorio
        self.pregunta("Write", {})

    def test_write_fuera_del_repositorio_se_permite(self):
        self.permitido("Write", {"file_path": "/etc/hosts"})
        self.permitido("Write", {"file_path": "/tmp/do-plan-prueba/x.py"})
        self.permitido("Edit", {"file_path": os.path.join(tempfile.gettempdir(), "x.py")})
        self.permitido("NotebookEdit", {"notebook_path": "/tmp/prueba.ipynb"})

    def test_notebookedit_en_el_repositorio_pregunta(self):
        self.pregunta("NotebookEdit", {})
        self.pregunta("NotebookEdit", {"notebook_path": os.path.join(self.repo, "a.ipynb")})

    def test_write_con_punto_punto_pregunta_si_vuelve_al_repositorio(self):
        self.pregunta("Write", {"file_path": f"agents_plans/{PLAN_WIN}/../../x.md"})
        self.pregunta("Write", {"file_path": os.path.join(self.repo, "..", os.path.basename(self.repo), "x")})
        self.permitido("Write", {"file_path": "../../etc/x.md"})

    def test_write_por_un_enlace_al_repositorio_pregunta(self):
        enlace = os.path.join(tempfile.mkdtemp(), "enlace")
        self.addCleanup(shutil.rmtree, os.path.dirname(enlace), True)
        os.symlink(self.repo, enlace)
        self.pregunta("Write", {"file_path": os.path.join(enlace, "x.py")})

    def test_write_con_barras_invertidas_en_linux(self):
        self.permitido("Write", {"file_path": f"agents_plans\\{PLAN_WIN}\\tareas.md"})
        self.pregunta("Write", {"file_path": f"agents_plans\\{PLAN_WIN}\\..\\..\\x.md"})

    # Rutas de Windows simuladas (os.path = ntpath)

    def es_plan_windows(self, raiz, *rutas):
        r = subprocess.run([sys.executable, "-I", "-c", SIMULAR_WINDOWS, GUARDIA_DIR, *rutas],
                           cwd=self.repo, capture_output=True, text=True,
                           env=dict(os.environ, CLAUDE_PROJECT_DIR=raiz))
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_rutas_de_windows(self):
        raiz = "C:\\Users\\ana\\proyecto"
        casos = {
            f"C:\\Users\\ana\\proyecto\\agents_plans\\{PLAN_WIN}\\tareas.md": True,
            f"C:/Users/ana/proyecto/agents_plans/{PLAN_WIN}/tareas.md": True,
            f"c:\\Users\\ana\\proyecto\\agents_plans\\{PLAN_WIN}\\tareas.md": True,
            f"agents_plans\\{PLAN_WIN}\\tareas.md": True,
            f"C:\\Users\\ana\\proyecto\\agents_plans\\{PLAN_WIN}\\tareas\\sub\\a.md": True,
            "C:\\Users\\ana\\proyecto\\src\\x.py": False,
            f"C:\\Users\\ana\\proyecto\\agents_plans\\..\\src\\x.py": False,
            f"C:\\Users\\ana\\proyecto\\agents_plans\\{PLAN_WIN}\\..\\..\\x.md": False,
            f"D:\\otro\\agents_plans\\{PLAN_WIN}\\tareas.md": False,  # otra unidad
            f"C:\\Users\\ana\\proyecto\\agents_plans\\{PLAN_WIN}\\tareas.md.exe": False,
        }
        self.assertEqual(self.es_plan_windows(raiz, *casos), list(casos.values()))

    # Bash y PowerShell

    def test_bash_de_lectura_se_permite(self):
        self.permitido("Bash", {"command": "ls agents_plans | head"})
        self.permitido("Bash", {"command": "cat x 2>/dev/null"})
        self.permitido("Bash", {"command": "cat x 2>NUL"})
        self.permitido("Bash", {"command": "cat x >nul"})

    def test_bash_que_escribe_en_el_repositorio_pregunta(self):
        self.pregunta("Bash", {"command": "echo hola > salida.txt"})
        self.pregunta("Bash", {"command": "rm -rf x"})
        self.pregunta("Bash", {"command": "touch nuevo"})
        self.pregunta("Bash", {"command": "git commit -m x"})
        self.pregunta("Bash", {"command": "echo hola > nul.txt"})
        self.pregunta("Bash", {"command": "npm install"})
        self.pregunta("Bash", {"command": "echo hola > src/a.txt"})
        self.pregunta("Bash", {"command": f"cp /tmp/a {self.repo}/b"})
        self.pregunta("Bash", {"command": "cp /tmp/a src/b"})
        self.pregunta("Bash", {"command": "sed -i s/a/b/ x.py"})
        self.pregunta("Bash", {"command": "sh -c 'rm -rf x'"})
        self.pregunta("Bash", {"command": "ls && rm x"})

    def test_bash_que_escribe_fuera_del_repositorio_se_permite(self):
        self.permitido("Bash", {"command": "mkdir -p /tmp/do-plan-prueba/a"})
        self.permitido("Bash", {"command": "cp -r /tmp/a /tmp/b"})
        self.permitido("Bash", {"command": "rm -rf /tmp/do-plan-prueba"})
        self.permitido("Bash", {"command": "echo hola > /tmp/salida.txt"})
        self.permitido("Bash", {"command": "echo hola >> '/tmp/salida.txt'"})
        self.permitido("Bash", {"command": "mkdir -p /tmp/x && cp /tmp/a /tmp/x"})
        self.permitido("Bash", {"command": "sed s/a/b/ x.py"})

    def test_bash_trabajando_desde_otra_carpeta_se_permite(self):
        fuera = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, fuera, True)
        for orden in ("touch nuevo", "echo hola > salida.txt", "git init", "npm install", "rm -rf x"):
            r = self.hook("Bash", {"command": orden}, cwd=fuera)
            self.assertEqual((r.returncode, r.stdout), (0, b""), orden)
        r = self.hook("Bash", {"command": f"rm {self.repo}/x"}, cwd=fuera)
        self.assertIn(b'"ask"', r.stdout)

    def test_bash_rm_de_la_carpeta_temporal_o_el_repositorio_entero_pregunta(self):
        self.pregunta("Bash", {"command": "rm /tmp/../etc/x && rm x"})
        self.pregunta("Bash", {"command": f"rm -rf {self.repo}"})

    def test_bash_en_una_maquina_virtual_se_permite(self):
        self.permitido("Bash", {"command": "sbx exec prueba -- npm install"})
        self.permitido("Bash", {"command": "docker run --rm node:22 sh -c 'rm -rf x && mkdir y'"})
        self.permitido("Bash", {"command": "sudo docker exec c rm /a"})
        self.permitido("Bash", {"command": "multipass exec vm -- git commit -m x"})
        self.permitido("Bash", {"command": "docker run --rm -v /tmp/copia:/w node ls /w"})

    def test_bash_que_monta_el_repositorio_en_una_maquina_pregunta(self):
        self.pregunta("Bash", {"command": f"docker run -v {self.repo}:/w node rm -rf /w/src"})
        self.pregunta("Bash", {"command": "docker run -v .:/w node ls"})
        self.pregunta("Bash", {"command": "sbx run claude ."})
        self.pregunta("Bash", {"command": "docker run -v $PWD:/w node ls"})
        self.pregunta("Bash", {"command": "docker run --rm node echo hola > salida.txt"})

    def test_bash_prohibido_por_el_proyecto_se_deniega(self):
        os.makedirs(os.path.join(self.repo, ".claude"))
        with open(os.path.join(self.repo, ".claude", "do-plan-prohibido.txt"), "w", encoding="utf-8") as f:
            f.write("# comentario\n\ncurl .*-X (POST|DELETE)\n")
        self.denegado("Bash", {"command": "curl -X POST http://x"}, ".claude/do-plan-prohibido.txt")
        self.permitido("Bash", {"command": "curl http://x"})

    def test_powershell_pregunta_siempre(self):
        for orden in ("Get-ChildItem", "Set-Content a.txt hola", "ls | Out-File x"):
            self.pregunta("PowerShell", {"command": orden}, "usa la herramienta Bash (Git Bash)")

    def test_json_no_valido_se_deniega(self):
        r = self.hook("", {}, stdin=b"esto no es json")
        self.assertEqual(r.returncode, 2)

    def test_stdin_y_stdout_en_utf8(self):
        r = self.hook("Write", {"file_path": os.path.join(self.repo, "ñandú ✅", "x.md")},
                      entorno={"PYTHONIOENCODING": "ascii", "PYTHONUTF8": "0", "LC_ALL": "C"})
        self.assertEqual(r.returncode, 0, r.stderr.decode("utf-8"))
        motivo = json.loads(r.stdout.decode("ascii"))["hookSpecificOutput"]["permissionDecisionReason"]
        self.assertIn("ñandú ✅", motivo)

    def test_stderr_en_utf8_al_denegar(self):
        os.makedirs(os.path.join(self.repo, ".claude"))
        with open(os.path.join(self.repo, ".claude", "do-plan-prohibido.txt"), "w", encoding="utf-8") as f:
            f.write("ñandú\n")
        r = self.hook("Bash", {"command": "echo ñandú"},
                      entorno={"PYTHONIOENCODING": "ascii", "PYTHONUTF8": "0", "LC_ALL": "C"})
        self.assertEqual(r.returncode, 2)
        self.assertIn("ñandú".encode("utf-8"), r.stderr)

    # guardia.sh

    def carpeta_con(self, **programas):
        """Una carpeta con enlaces a los programas dados (nombre=ruta): sirve de PATH."""
        carpeta = tempfile.mkdtemp(dir=self.repo)
        for nombre, destino in programas.items():
            os.symlink(destino, os.path.join(carpeta, nombre))
        return carpeta

    def lanzar_sh(self, path, herramienta, entrada):
        return self.hook(herramienta, entrada, comando=[shutil.which("bash"), GUARDIA_SH],
                         entorno={"PATH": path})

    @unittest.skipUnless(shutil.which("bash") and shutil.which("dirname"), "hace falta bash")
    def test_guardia_sh_sin_python_bloquea_con_2(self):
        path = self.carpeta_con(dirname=shutil.which("dirname"))
        r = self.lanzar_sh(path, "Write", {"file_path": self.plan})
        self.assertEqual(r.returncode, 2)
        self.assertEqual(r.stderr.decode("utf-8").strip(),
                         "do-plan: falta python, se bloquea por seguridad")

    @unittest.skipUnless(shutil.which("bash") and shutil.which("dirname"), "hace falta bash")
    def test_guardia_sh_con_python_pasa_el_stdin_a_la_guardia(self):
        path = self.carpeta_con(dirname=shutil.which("dirname"), python3=sys.executable)
        r = self.lanzar_sh(path, "Write", {"file_path": self.plan})
        self.assertEqual(r.returncode, 0, r.stderr.decode("utf-8"))
        r = self.lanzar_sh(path, "Write", {"file_path": os.path.join(self.repo, "src", "a.py")})
        self.assertEqual(r.returncode, 0, r.stderr.decode("utf-8"))
        self.assertEqual(json.loads(r.stdout.decode("utf-8"))["hookSpecificOutput"]["permissionDecision"], "ask")
        r = self.lanzar_sh(path, "PowerShell", {"command": "ls"})
        self.assertEqual(json.loads(r.stdout.decode("utf-8"))["hookSpecificOutput"]["permissionDecision"], "ask")

    @unittest.skipUnless(shutil.which("bash") and shutil.which("dirname"), "hace falta bash")
    def test_guardia_sh_prueba_python_si_no_hay_python3(self):
        path = self.carpeta_con(dirname=shutil.which("dirname"), python=sys.executable)
        r = self.lanzar_sh(path, "Write", {"file_path": self.plan})
        self.assertEqual(r.returncode, 0, r.stderr.decode("utf-8"))

    def test_guardia_sh_es_ejecutable_y_con_lf(self):
        self.assertTrue(os.access(GUARDIA_SH, os.X_OK))
        with open(GUARDIA_SH, "rb") as f:
            self.assertNotIn(b"\r", f.read())


if __name__ == "__main__":
    unittest.main()
