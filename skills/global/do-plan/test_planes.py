"""Tests de planes.py. Solo biblioteca estándar:

    python3 -m unittest discover -s skills/global/do-plan -p 'test_*.py'

Cada test monta un repositorio en un directorio temporal y lanza planes.py con
subprocess desde él, así que no toca nada fuera de ese directorio.
"""
import json
import os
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


if __name__ == "__main__":
    unittest.main()
