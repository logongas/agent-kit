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
from datetime import datetime, timezone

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

    def lanzar(self, *args, entrada="", sitio=None, claude=None, base=None,
               carpeta=None):
        # La carpeta personal es la del test, para no leer las sesiones de verdad.
        entorno = {k: v for k, v in os.environ.items()
                   if k not in ("AGENT_KIT_SITIO", "AGENT_KIT_SHA_BASE", "CLAUDE_CODE_SESSION_ID")}
        entorno["HOME"] = entorno["USERPROFILE"] = self.repo
        if sitio is not None:
            entorno["AGENT_KIT_SITIO"] = sitio
        if claude is not None:
            entorno["CLAUDE_CODE_SESSION_ID"] = claude
        if base is not None:
            entorno["AGENT_KIT_SHA_BASE"] = base
        return subprocess.run([sys.executable, "-I", PLANES_PY, *args],
                              cwd=carpeta or self.repo, capture_output=True, text=True, encoding="utf-8",
                              input=entrada, env=entorno)

    def ok(self, *args, **opciones):
        r = self.lanzar(*args, **opciones)
        self.assertEqual(r.returncode, 0, f"{args}: {r.stderr}")
        return r.stdout

    def error(self, *args, **opciones):
        r = self.lanzar(*args, **opciones)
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
        self.assertEqual(list(sesion), ["tipo", "sitio", "inicio", "fin", "duracion"])
        self.assertEqual(sesion["tipo"], "aplicar")
        self.assertEqual(sesion["sitio"], "local")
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

    # sesion-fin --aplicado con tareas

    def anadir(self, nombre, texto):
        with open(self.ruta(PROYECTO_A, nombre), "a", encoding="utf-8") as f:
            f.write(texto)

    def cerrar(self):
        self.ok("sesion-inicio", self.tareas())
        return self.ok("sesion-fin", self.tareas(), "--aplicado")

    def comprobar_no_aplicado(self):
        self.assertFalse(os.path.exists(self.definitivo()))
        self.assertIsNotNone(self.sesiones()[-1]["fin"])
        self.assertIn(f"{PROYECTO_A}/tareas.md", self.hojas())

    def comprobar_aplicado(self):
        self.assertFalse(os.path.exists(self.temporal()))
        self.assertNotIn(f"{PROYECTO_A}/tareas.md", self.hojas())

    def test_con_fases_pendientes_no_queda_aplicado(self):
        self.anadir("tareas-001.md", "\n- [✅] Uno\n- [x] Dos\n")
        self.escribir(PROYECTO_A, "tareas-002.md", "Tareas fase 2")
        self.anadir("tareas-002.md", "\n- [✅] Tres\n- [ ] Cuatro\n  Explicación.\n")
        salida = self.cerrar()
        self.assertEqual(salida.splitlines()[1:], ["- [ ] Cuatro (tareas-002.md)"])
        self.comprobar_no_aplicado()

    def test_con_todas_las_fases_hechas_queda_aplicado(self):
        self.anadir("tareas-001.md", "\n- [✅] Uno\n")
        self.escribir(PROYECTO_A, "tareas-002.md", "Tareas fase 2")
        self.anadir("tareas-002.md", "\n- [ ] Dos\n")
        self.cerrar()
        self.comprobar_no_aplicado()
        self.escribir(PROYECTO_A, "tareas-002.md", "Tareas fase 2")
        self.anadir("tareas-002.md", "\n- [x] Dos\n")
        self.cerrar()
        self.comprobar_aplicado()
        self.assertEqual(len(self.sesiones(definitivo=True)), 2)

    def test_con_una_tarea_fallida_no_queda_aplicado(self):
        self.anadir("tareas.md", "\n- [✅] Uno\n- [❌] Dos\n")
        self.assertIn("- [❌] Dos (tareas.md)", self.cerrar())
        self.comprobar_no_aplicado()

    def test_sin_tareas_queda_aplicado(self):
        # Ni los enlaces, ni lo sangrado (la explicación), ni los anexos son tareas.
        self.anadir("tareas.md", "\n- [a](a.md)\n- Texto con `- [ ]`\n  - [ ] Sangrada\n")
        self.anadir("diseno/anexo.md", "\n- [ ] De un anexo\n")
        self.cerrar()
        self.comprobar_aplicado()

    def test_las_tareas_de_un_bloque_de_codigo_no_cuentan(self):
        self.anadir("tareas.md", "\n- [✅] Uno\n\n````markdown\n```\n- [ ] A\n```bash\n"
                                 "- [ ] B\n````\n\n~~~\n- [ ] C\n```\n- [ ] D\n~~~\n")
        self.cerrar()
        self.comprobar_aplicado()

    def test_despues_de_un_bloque_de_codigo_las_tareas_cuentan(self):
        self.anadir("tareas.md", "\n- [✅] Uno\n  ```\n  - [ ] A\n  ```\n"
                                 "```en línea```\n- [ ] Dos\n")
        self.assertEqual(self.cerrar().splitlines()[1:], ["- [ ] Dos (tareas.md)"])
        self.comprobar_no_aplicado()

    # Tipo, sitio y tests

    def test_sesion_inicio_de_reparar(self):
        self.ok("sesion-inicio", self.tareas(), "--tipo", "reparar")
        self.assertEqual(self.sesiones()[0]["tipo"], "reparar")

    def test_sesion_inicio_con_un_tipo_no_valido_da_error(self):
        self.error("sesion-inicio", self.tareas(), "--tipo", "otro")
        self.assertFalse(os.path.exists(self.temporal()))

    def test_el_sitio_sale_de_la_variable(self):
        for sitio, esperado in (("sandbox", "sandbox"), ("cloud", "cloud"), ("", "local")):
            self.ok("sesion-inicio", self.tareas(), sitio=sitio)
            self.assertEqual(self.sesiones()[-1]["sitio"], esperado)
        self.error("sesion-inicio", self.tareas(), sitio="otro")
        self.assertEqual(len(self.sesiones()), 3)

    def test_sesion_fin_guarda_los_tests(self):
        for valor in ("pasan", "fallan", "sin comprobar", "no hacen falta"):
            self.ok("sesion-inicio", self.tareas())
            self.ok("sesion-fin", self.tareas(), "--tests", valor)
            self.assertEqual(self.sesiones()[-1]["tests"], valor)

    def test_sesion_fin_sin_tests_ni_gasto(self):
        self.ok("sesion-inicio", self.tareas())
        self.ok("sesion-fin", self.tareas())
        sesion = self.sesiones()[0]
        self.assertNotIn("tests", sesion)
        self.assertIsNone(sesion["modelos"])
        self.assertIsNone(sesion["total"])

    def test_sesion_fin_con_unos_tests_no_validos_da_error(self):
        self.ok("sesion-inicio", self.tareas())
        self.error("sesion-fin", self.tareas(), "--tests", "quizás")
        self.assertIsNone(self.sesiones()[0]["fin"])

    # sesion-datos

    MODELOS = {
        "claude-sonnet-5-6": {"entrada": 10, "salida": 20, "cache_leida": 300,
                              "cache_escrita": 40, "coste": 0.1},
        "claude-haiku-5-5": {"entrada": 1, "salida": 2, "cache_leida": 3,
                             "cache_escrita": 4, "coste": 0.2},
    }

    def sesiones(self, definitivo=False):
        nombre = "tareas.aplicado.json" if definitivo else ".tareas.aplicado.json"
        return self.leer(PROYECTO_A, nombre)["sesiones"]

    def datos(self, datos, tipo="aplicar"):
        self.ok("sesion-datos", self.tareas(), "--tipo", tipo, entrada=json.dumps(datos))

    def test_sesion_datos_en_el_temporal(self):
        self.ok("sesion-inicio", self.tareas())
        self.datos({"modelos": self.MODELOS, "tests": "pasan"})
        self.ok("sesion-fin", self.tareas())  # Cerrarla no pierde lo que ya tiene.
        sesion = self.sesiones()[0]
        self.assertEqual(sesion["modelos"], self.MODELOS)
        self.assertEqual(sesion["total"], {"tokens": 380, "coste": 0.3})
        self.assertEqual(sesion["tests"], "pasan")

    def test_sesion_datos_en_el_definitivo(self):
        self.ok("sesion-inicio", self.tareas())
        self.ok("sesion-fin", self.tareas(), "--aplicado", "--tests", "fallan")
        antes = self.leer(PROYECTO_A, "tareas.aplicado.json")
        self.datos({"modelos": self.MODELOS})
        despues = self.leer(PROYECTO_A, "tareas.aplicado.json")
        self.assertEqual(despues["duracion"], antes["duracion"])
        self.assertEqual(despues["sesiones"][0]["total"]["tokens"], 380)
        self.assertEqual(despues["sesiones"][0]["tests"], "fallan", "los tests no se tocan")
        self.assertFalse(os.path.exists(self.temporal()))

    def test_sesion_datos_solo_con_tests_no_toca_el_gasto(self):
        self.ok("sesion-inicio", self.tareas())
        self.datos({"modelos": self.MODELOS})
        self.datos({"tests": "fallan"})
        self.assertEqual(self.sesiones()[0]["modelos"], self.MODELOS)
        self.assertEqual(self.sesiones()[0]["tests"], "fallan")

    def test_sesion_datos_lo_que_no_se_sabe_es_null(self):
        self.ok("sesion-inicio", self.tareas())
        sin_coste = dict(self.MODELOS["claude-haiku-5-5"], coste=None)
        self.datos({"modelos": dict(self.MODELOS, **{"claude-haiku-5-5": sin_coste})})
        self.assertEqual(self.sesiones()[0]["total"], {"tokens": 380, "coste": None})
        self.datos({"modelos": {"claude-sonnet-5-6": {"salida": 5, "coste": 0}}})
        sesion = self.sesiones()[0]
        self.assertEqual(sesion["modelos"]["claude-sonnet-5-6"],
                         {"entrada": None, "salida": 5, "cache_leida": None,
                          "cache_escrita": None, "coste": 0})
        self.assertEqual(sesion["total"], {"tokens": None, "coste": 0})
        for vacio in (None, {}):
            self.datos({"modelos": vacio})
            self.assertIsNone(self.sesiones()[0]["modelos"])
            self.assertIsNone(self.sesiones()[0]["total"])

    def test_sesion_datos_va_a_la_ultima_del_tipo(self):
        for tipo in ("aplicar", "aplicar", "reparar"):
            self.ok("sesion-inicio", self.tareas(), "--tipo", tipo)
        self.datos({"tests": "pasan"})
        self.assertEqual([s.get("tests") for s in self.sesiones()], [None, "pasan", None])

    def test_sesion_datos_sin_sesion_de_ese_tipo_da_error(self):
        entrada = '{"tests": "pasan"}'
        self.error("sesion-datos", self.tareas(), "--tipo", "aplicar", entrada=entrada)
        self.ok("sesion-inicio", self.tareas())
        self.error("sesion-datos", self.tareas(), "--tipo", "reparar", entrada=entrada)
        self.error("sesion-datos", self.tareas(), entrada=entrada)

    def test_sesion_datos_con_una_entrada_no_valida_da_error(self):
        self.ok("sesion-inicio", self.tareas())
        antes = self.sesiones()
        for entrada in ("", "no es json", "[]", "{}", '{"otra": 1}', '{"tests": "quizás"}',
                        '{"tests": []}', '{"modelos": []}', '{"modelos": {"m": 3}}',
                        '{"modelos": {"m": {"cost_usd": 1}}}',
                        '{"modelos": {"m": {"entrada": "12"}}}',
                        '{"modelos": {"m": {"entrada": -1}}}'):
            with self.subTest(entrada=entrada):
                mensaje = self.error("sesion-datos", self.tareas(), "--tipo", "aplicar",
                                     entrada=entrada)
                self.assertNotIn("Traceback", mensaje)
        self.assertEqual(self.sesiones(), antes)

    # Los tokens en local (el cálculo se prueba en test_tokens.py)

    def sesion_claude(self, contenido=None):
        """Crea el .jsonl de la sesión «abc» de Claude, con un mensaje de ahora."""
        carpeta = os.path.join(self.repo, ".claude", "projects", "proyecto")
        os.makedirs(carpeta)
        if contenido is None:
            contenido = json.dumps({
                "type": "assistant",
                "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
                "message": {"id": "m1", "model": "claude-sonnet-5-6",
                            "usage": {"input_tokens": 1, "output_tokens": 2,
                                      "cache_read_input_tokens": 30,
                                      "cache_creation_input_tokens": 4}}})
        with open(os.path.join(carpeta, "abc.jsonl"), "w", encoding="utf-8") as f:
            f.write(contenido + "\n")

    def test_sesion_fin_en_local_calcula_los_tokens(self):
        self.ok("sesion-inicio", self.tareas())
        self.sesion_claude()
        self.ok("sesion-fin", self.tareas(), "--aplicado", claude="abc")
        sesion = self.sesiones(definitivo=True)[0]
        self.assertEqual(sesion["modelos"], {"claude-sonnet-5-6": {
            "entrada": 1, "salida": 2, "cache_leida": 30, "cache_escrita": 4, "coste": None}})
        self.assertEqual(sesion["total"], {"tokens": 37, "coste": None})
        self.assertIs(sesion["aproximado"], True)
        # Los datos de verdad quitan la marca; los tests, no.
        self.datos({"tests": "pasan"})
        self.assertIn("aproximado", self.sesiones(definitivo=True)[0])
        self.datos({"modelos": self.MODELOS})
        sesion = self.sesiones(definitivo=True)[0]
        self.assertEqual(sesion["modelos"], self.MODELOS)
        self.assertNotIn("aproximado", sesion)

    def test_sesion_fin_no_pisa_los_datos_que_ya_tiene(self):
        self.sesion_claude()
        self.ok("sesion-inicio", self.tareas())
        self.datos({"modelos": self.MODELOS})
        self.ok("sesion-fin", self.tareas(), claude="abc")
        self.assertEqual(self.sesiones()[0]["modelos"], self.MODELOS)
        self.assertNotIn("aproximado", self.sesiones()[0])

    def comprobar_sin_gasto(self):
        sesion = self.sesiones()[-1]
        self.assertIsNotNone(sesion["fin"])
        self.assertIsNone(sesion["modelos"])
        self.assertIsNone(sesion["total"])
        self.assertNotIn("aproximado", sesion)

    def test_sesion_fin_fuera_de_local_no_calcula_los_tokens(self):
        for sitio in ("sandbox", "cloud"):
            self.ok("sesion-inicio", self.tareas(), sitio=sitio)
            if sitio == "sandbox":
                self.sesion_claude()
            self.ok("sesion-fin", self.tareas(), sitio=sitio, claude="abc")
            self.comprobar_sin_gasto()

    def test_sesion_fin_cierra_aunque_no_se_puedan_calcular_los_tokens(self):
        self.ok("sesion-inicio", self.tareas())
        self.ok("sesion-fin", self.tareas(), claude="abc")  # Sin el fichero.
        self.comprobar_sin_gasto()
        self.sesion_claude('{"type": "assistant"}')  # Con otro formato.
        self.ok("sesion-inicio", self.tareas())
        self.ok("sesion-fin", self.tareas(), claude="abc")
        self.comprobar_sin_gasto()

    # Un JSON antiguo, sin tipo, sitio ni gasto

    ANTIGUA = {"inicio": "2026-12-09T10:00:00+01:00", "fin": "2026-12-09T10:01:40+01:00",
               "duracion": 100}

    def test_reparar_un_plan_ya_aplicado_con_un_json_antiguo(self):
        with open(self.definitivo(), "w", encoding="utf-8") as f:
            json.dump({"sesiones": [self.ANTIGUA], "duracion": 100}, f)
        self.ok("sesion-inicio", self.tareas(), "--tipo", "reparar")
        self.ok("sesion-fin", self.tareas(), "--aplicado", "--tests", "pasan")
        datos = self.leer(PROYECTO_A, "tareas.aplicado.json")
        antigua, reparar = datos["sesiones"]
        self.assertEqual(antigua, self.ANTIGUA)
        self.assertEqual((reparar["tipo"], reparar["tests"]), ("reparar", "pasan"))
        self.assertEqual(datos["duracion"], 100 + reparar["duracion"])
        self.assertFalse(os.path.exists(self.temporal()))
        # La sesión sin tipo cuenta como aplicar.
        self.datos({"modelos": self.MODELOS})
        self.datos({"tests": "fallan"}, tipo="reparar")
        antigua, reparar = self.sesiones(definitivo=True)
        self.assertEqual(antigua["total"]["tokens"], 380)
        self.assertNotIn("tests", antigua)
        self.assertEqual(reparar["tests"], "fallan")

    def test_sesion_fin_cierra_una_sesion_abierta_antigua(self):
        with open(self.temporal(), "w", encoding="utf-8") as f:
            json.dump({"sesiones": [dict(self.ANTIGUA, fin=None, duracion=None)]}, f)
        self.ok("sesion-fin", self.tareas(), "--aplicado")
        sesion = self.sesiones(definitivo=True)[0]
        self.assertIsNotNone(sesion["fin"])
        self.assertNotIn("tipo", sesion)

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

    # Si solo han cambiado ficheros .md

    def git(self, *args):
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com",
                               "-c", "commit.gpgSign=false", *args], cwd=self.repo,
                              check=True, capture_output=True, text=True).stdout.strip()

    def commit(self):
        """Commitea todo lo que hay y devuelve el SHA."""
        self.git("add", "--all")
        self.git("commit", "-q", "--allow-empty", "-m", "prueba")
        return self.git("rev-parse", "HEAD")

    def fichero(self, nombre, texto="texto\n"):
        ruta = os.path.join(self.repo, nombre)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "a", encoding="utf-8") as f:
            f.write(texto)

    def con_codigo(self):
        """Un repositorio con código y documentación, sin nada pendiente."""
        self.fichero("src/app.py", "print('hola')\n" * 20)
        self.fichero("docs/guía de uso.md")
        return self.commit()

    def comprobar_solo_md(self, esperado, **opciones):
        self.assertEqual(self.ok("solo-md", **opciones), esperado + "\n")

    def test_solo_md_sin_cambios(self):
        self.con_codigo()
        self.comprobar_solo_md("sí")

    def test_solo_md_con_solo_md(self):
        self.con_codigo()
        self.fichero("docs/guía de uso.md")
        self.fichero("docs/nueva/página ñ.md")
        self.comprobar_solo_md("sí")

    def test_solo_md_con_md_y_codigo(self):
        self.con_codigo()
        self.fichero("docs/guía de uso.md")
        self.fichero("src/app.py")
        self.comprobar_solo_md("no")
        self.git("add", "--all")
        self.comprobar_solo_md("no")

    def test_solo_md_con_codigo_borrado(self):
        self.con_codigo()
        os.remove(os.path.join(self.repo, "src/app.py"))
        self.comprobar_solo_md("no")

    def test_solo_md_no_cuenta_los_aplicado_json(self):
        self.con_codigo()
        self.ok("sesion-inicio", self.tareas())
        self.comprobar_solo_md("sí")
        self.ok("sesion-fin", self.tareas(), "--aplicado")
        self.assertTrue(os.path.isfile(self.definitivo()))
        self.comprobar_solo_md("sí")
        self.fichero("otro.json")
        self.comprobar_solo_md("no")

    def test_solo_md_con_un_renombrado_de_py_a_md(self):
        self.con_codigo()
        self.git("mv", "src/app.py", "src/app.md")
        self.comprobar_solo_md("no")
        base = self.git("rev-parse", "HEAD")
        self.commit()
        self.comprobar_solo_md("sí")
        self.comprobar_solo_md("no", base=base)

    def test_solo_md_con_un_fichero_nuevo(self):
        self.con_codigo()
        self.fichero("src/nueva carpeta/otro.py")
        self.comprobar_solo_md("no")

    def test_solo_md_no_cuenta_lo_que_ignora_git(self):
        self.fichero(".gitignore", "*.log\n")
        self.con_codigo()
        self.fichero("salida.log")
        self.comprobar_solo_md("sí")

    def test_solo_md_con_el_sha_base(self):
        base = self.con_codigo()
        self.fichero("docs/guía de uso.md")
        con_md = self.commit()
        self.comprobar_solo_md("sí", base=base)
        self.fichero("src/app.py")
        self.commit()
        self.comprobar_solo_md("sí")
        self.comprobar_solo_md("no", base=base)
        self.comprobar_solo_md("no", base=con_md)
        # Lo que está sin commitear cuenta igual.
        self.comprobar_solo_md("sí", base="HEAD")
        self.fichero("src/app.py")
        self.comprobar_solo_md("no", base="HEAD")

    def test_solo_md_desde_una_subcarpeta_mira_todo_el_repositorio(self):
        base = self.con_codigo()
        # Con esta opción, git diff solo daría lo de la carpeta actual.
        self.git("config", "diff.relative", "true")
        docs = os.path.join(self.repo, "docs")
        self.comprobar_solo_md("sí", carpeta=docs)
        self.fichero("otro.py")
        self.comprobar_solo_md("no", carpeta=docs)
        self.commit()
        self.comprobar_solo_md("no", carpeta=docs, base=base)

    def test_solo_md_en_un_repositorio_sin_commits(self):
        # El que deja setUp: solo agents.config.json no es .md.
        self.comprobar_solo_md("no")
        os.remove(os.path.join(self.repo, "agents.config.json"))
        self.comprobar_solo_md("sí")
        self.git("add", "--all")
        self.comprobar_solo_md("sí")

    def test_solo_md_da_error_si_git_falla(self):
        self.con_codigo()
        for opciones in ({"base": "0" * 40}, {"carpeta": tempfile.gettempdir()}):
            r = self.lanzar("solo-md", **opciones)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(r.stdout, "")
            self.assertIn("Ha fallado git", r.stderr)


if __name__ == "__main__":
    unittest.main()
