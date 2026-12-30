"""Tests de progreso.py: python3 -m unittest discover -s agent-cloud/tests"""

import json
import os
import subprocess
import sys
import tempfile
import time
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))

import progreso  # noqa: E402

PROMPT = "/do-plan-aplicar planes/x/plan.md"
AHORA = "**Ahora:** "


class Base(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.raiz = temporal.name
        self.proyecto = os.path.join(self.raiz, "proyecto")
        os.makedirs(os.path.join(self.proyecto, "planes", "x"))

    def escribir(self, nombre, texto):
        """nombre es relativo a proyecto/."""
        ruta = os.path.join(self.proyecto, nombre)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as fichero:
            fichero.write(texto)
        return ruta

    def plan(self, texto, nombre="planes/x/plan.md"):
        return self.escribir(nombre, texto)

    def texto(self, terminado=False, url=None, prompt=PROMPT):
        ruta = progreso.buscar_plan(prompt, self.proyecto)
        self.assertIsNotNone(ruta)
        fases = progreso.leer_plan(ruta, self.proyecto)
        return progreso.texto_progreso(fases, terminado, url)


class Comentario(Base):
    def test_plan_sin_fases(self):
        self.plan("# Plan\n\n- [✅] Una\n  Explicación.\n- [ ] Dos\n")
        self.assertEqual(
            self.texto(url="https://github.com/a/b/actions/runs/1"),
            "### agent-cloud\n**Estado:** trabajando\n"
            + "🟨" * 10 + "⬜" * 10 + " 1/2 50%\n"
            "**Ahora:** Dos\n"
            "\n"
            "- [✅] Una\n"
            "- [ ] Dos\n"
            "\n"
            "[Ver la ejecución](https://github.com/a/b/actions/runs/1)\n")

    def test_plan_con_fases(self):
        self.plan("# Plan\n\nSin checks.\n")
        # Se escriben desordenadas, y un fichero que no es una fase no cuenta.
        self.escribir("planes/x/plan-002.md",
                      "---\n# comentario de la cabecera\n---\n# Fase 2 · B\n- [✅] c\n- [ ] d\n- [ ] e\n")
        self.escribir("planes/x/plan-001.md", "# Fase 1 · A\n\n- [✅] a\n- [✅] b\n")
        self.escribir("planes/x/otro-001.md", "- [ ] no\n")
        self.escribir("planes/x/plan-01.md", "- [ ] no\n")
        self.assertEqual(
            self.texto(),
            "### agent-cloud\n**Estado:** trabajando\n"
            + "🟨" * 12 + "⬜" * 8 + " 3/5 60%\n"
            "**Ahora:** d\n"
            "\n"
            "**Fase 1 · A**\n"
            + "🟩" * 20 + " 2/2 100%\n"
            "- [✅] a\n"
            "- [✅] b\n"
            "\n"
            "**Fase 2 · B**\n"
            + "🟨" * 6 + "⬜" * 14 + " 1/3 33%\n"
            "- [✅] c\n"
            "- [ ] d\n"
            "- [ ] e\n")

    def test_tareas_en_el_plan_y_en_las_fases(self):
        self.plan("- [ ] propia\n")
        self.escribir("planes/x/plan-001.md", "- [ ] de fase\n")
        texto = self.texto()
        self.assertIn("0/2 0%\n**Ahora:** propia\n\n- [ ] propia\n\n**plan-001**\n", texto)

    def test_lineas_de_estado(self):
        casos = [
            ("- [✅] a\n- [❌] b\n- [ ] c\n", False, "**Parado en:** b"),
            ("- [❌] b\n- [ ] c\n", True, "**Parado en:** b"),
            ("- [✅] a\n", False, "**Todo terminado**"),
            ("- [✅] a\n", True, "**Todo terminado**"),
            ("- [✅] a\n- [ ] b\n- [ ] c\n", False, AHORA + "b"),
            ("- [✅] a\n- [ ] b\n", True, "**El agente ha terminado con tareas pendientes**"),
        ]
        for plan, terminado, linea in casos:
            with self.subTest(plan=plan, terminado=terminado):
                self.plan(plan)
                self.assertEqual(self.texto(terminado).split("\n")[3], linea)

    def test_colores_y_redondeo_de_la_barra(self):
        casos = [
            ("- [✅] a\n", "🟩" * 20 + " 1/1 100%"),
            ("- [✅] a\n- [✅] b\n- [ ] c\n", "🟨" * 13 + "⬜" * 7 + " 2/3 66%"),
            ("- [ ] a\n", "⬜" * 20 + " 0/1 0%"),
            ("- [✅] a\n- [❌] b\n", "🟥" * 10 + "⬜" * 10 + " 1/2 50%"),
            ("- [❌] a\n- [ ] b\n", "🟥" + "⬜" * 19 + " 0/2 0%"),
        ]
        for plan, barra in casos:
            with self.subTest(plan=plan):
                self.plan(plan)
                self.assertEqual(self.texto().split("\n")[2], barra)

    def test_cada_fase_tiene_su_color(self):
        self.plan("# Plan\n")
        self.escribir("planes/x/plan-001.md", "# A\n- [✅] a\n")
        self.escribir("planes/x/plan-002.md", "# B\n- [❌] b\n")
        texto = self.texto()
        self.assertIn("**A**\n" + "🟩" * 20 + " 1/1 100%", texto)
        self.assertIn("**B**\n🟥" + "⬜" * 19 + " 0/1 0%", texto)
        self.assertIn("\n🟥" + "🟥" * 9 + "⬜" * 10 + " 1/2 50%", texto)

    def test_x_antiguo(self):
        self.plan("- [x] a\n- [X] b\n")
        texto = self.texto()
        self.assertIn("2/2 100%", texto)
        self.assertIn("- [✅] a\n- [✅] b\n", texto)

    def test_checks_en_bloques_de_codigo(self):
        self.plan(
            "```markdown\n- [ ] no\n```\n"
            "````\n```\n- [ ] no\n```\n- [ ] no\n````\n"
            "~~~\n- [ ] no\n```\n- [ ] no\n~~~\n"
            "- [✅] si\n"
            "  ```bash\n  - [❌] no\n  ```\n"
            "    - [ ] código sangrado\n"
            "```esto``` no abre un bloque\n"
            "- [ ] tambien\n"
            "```\n- [ ] sin cerrar\n")
        texto = self.texto()
        self.assertIn("1/2 50%", texto)
        self.assertTrue(texto.endswith("\n- [✅] si\n- [ ] tambien\n"), texto)

    def test_enlaces_y_arrobas(self):
        self.plan(
            "- [ ] Ver [tareas.md](tareas.md), [la `wiki`](../../w/a_(b).md#x \"t\") y [aquí](#ancla)\n"
            "- [ ] Dejar [GitHub](https://github.com/@a) y ![logo](img/logo.png)\n"
            "- [ ] Avisar a @logongas e instalar `@types/node`; no tocar `[a](b.md)`\n"
            "- [ ] [@octocat](perfil.md) [![icono](i.png)](doc.md)\n")
        texto = self.texto()
        self.assertIn("- [ ] Ver tareas.md, la `wiki` y aquí\n", texto)
        self.assertIn("- [ ] Dejar [GitHub](https://github.com/@a) y logo\n", texto)
        self.assertIn(
            "- [ ] Avisar a @\u200blogongas e instalar `@\u200btypes/node`; no tocar `[a](b.md)`\n", texto)
        self.assertIn("- [ ] @\u200boctocat icono\n", texto)
        # La línea de estado también se limpia.
        self.assertIn("**Ahora:** Ver tareas.md", texto)

    def test_titulo_de_fase_limpio(self):
        self.plan("# Plan\n")
        self.escribir("planes/x/plan-001.md", "```\n# no\n```\n# Fase de [@a](a.md) #\n- [ ] a\n")
        self.assertIn("**Fase de @\u200ba**\n", self.texto())

    def test_el_texto_no_se_recorta(self):
        larga = "palabra " * 200 + "fin"
        self.plan("- [ ] " + larga + "\n")
        self.assertIn("- [ ] " + larga + "\n", self.texto())


class RutaDelPrompt(Base):
    def test_formas_de_escribir_la_ruta(self):
        ruta = self.plan("- [ ] a\n")
        for prompt in [
                "/do-plan-aplicar planes/x/plan.md",
                "Ejecuta /do-plan-aplicar con el plan `planes/x/plan.md`.",
                "/do-plan-aplicar\n\n@planes/x/plan.md",
                "/do-plan-aplicar (planes/x/plan.md), gracias",
                "/do-plan-aplicar planes/x/plan.md y luego otro.md",
                "/do-plan-aplicar " + ruta]:
            with self.subTest(prompt=prompt):
                encontrada = progreso.buscar_plan(prompt, self.proyecto)
                self.assertEqual(os.path.realpath(encontrada), os.path.realpath(ruta))

    def test_ruta_desde_la_raiz_del_repositorio(self):
        ruta = self.plan("- [ ] a\n")
        for prompt in ("/do-plan-aplicar /planes/x/plan.md", "/do-plan-aplicar @/planes/x/plan.md"):
            with self.subTest(prompt=prompt):
                self.assertEqual(progreso.buscar_plan(prompt, self.proyecto), ruta)

    def test_proyecto_relativo(self):
        self.plan("- [ ] a\n")
        anterior = os.getcwd()
        self.addCleanup(os.chdir, anterior)
        os.chdir(self.raiz)
        ruta = progreso.buscar_plan(PROMPT, "proyecto")
        self.assertTrue(os.path.isabs(ruta))
        self.assertEqual(len(progreso.leer_plan(ruta, "proyecto")), 1)


class SinProgreso(Base):
    def sin_progreso(self, prompt):
        with self.subTest(prompt=prompt):
            self.assertIsNone(progreso.buscar_plan(prompt, self.proyecto))

    def test_prompt_sin_la_orden(self):
        self.plan("- [ ] a\n")
        self.sin_progreso("Aplica planes/x/plan.md")
        self.sin_progreso("/do-plan-aplicar-todo planes/x/plan.md")
        self.sin_progreso("planes/x/plan.md y después /do-plan-aplicar")

    def test_sin_md(self):
        self.plan("- [ ] a\n")
        self.sin_progreso("/do-plan-aplicar")
        self.sin_progreso("/do-plan-aplicar planes/x")
        self.sin_progreso("/do-plan-aplicar el último .md")

    def test_fichero_que_no_existe(self):
        self.plan("- [ ] a\n")
        self.sin_progreso("/do-plan-aplicar planes/x/no.md")
        # Vale la primera ruta, aunque la segunda exista.
        self.sin_progreso("/do-plan-aplicar no.md planes/x/plan.md")
        self.sin_progreso("/do-plan-aplicar " + "a" * 5000 + ".md")
        self.sin_progreso("/do-plan-aplicar a\0b.md")

    def fuera(self):
        ruta = os.path.join(self.raiz, "fuera.md")
        with open(ruta, "w", encoding="utf-8") as fichero:
            fichero.write("# Secreto\n- [ ] secreto\n")
        return ruta

    def test_ruta_que_sale_con_puntos(self):
        self.fuera()
        self.sin_progreso("/do-plan-aplicar ../fuera.md")
        self.sin_progreso("/do-plan-aplicar planes/../../fuera.md")

    def test_ruta_absoluta(self):
        self.sin_progreso("/do-plan-aplicar " + self.fuera())

    def test_carpeta_hermana_con_el_mismo_prefijo(self):
        self.escribir("../proyecto-2/plan.md", "- [ ] secreto\n")
        self.sin_progreso("/do-plan-aplicar ../proyecto-2/plan.md")

    def test_enlace_simbolico(self):
        fuera = self.fuera()
        os.symlink(fuera, os.path.join(self.proyecto, "planes/x/plan.md"))
        os.symlink(self.raiz, os.path.join(self.proyecto, "arriba"))
        self.sin_progreso(PROMPT)
        self.sin_progreso("/do-plan-aplicar arriba/fuera.md")

    def test_fase_que_es_un_enlace_hacia_fuera(self):
        fuera = self.fuera()
        self.plan("# Plan\n")
        os.symlink(fuera, os.path.join(self.proyecto, "planes/x/plan-001.md"))
        self.sin_progreso(PROMPT)
        self.escribir("planes/x/plan-002.md", "# B\n- [ ] b\n")
        self.assertNotIn("ecreto", self.texto())

    def test_plan_que_despues_se_cambia_por_un_enlace_hacia_fuera(self):
        ruta = self.plan("- [ ] a\n")
        encontrada = progreso.buscar_plan(PROMPT, self.proyecto)
        os.remove(ruta)
        os.symlink(self.fuera(), ruta)
        with self.assertRaises(OSError):
            progreso.leer_plan(encontrada, self.proyecto)

    def test_plan_pedido(self):
        pedido = lambda ruta: progreso.plan_pedido("/do-plan-aplicar " + ruta, self.proyecto)
        self.assertEqual(pedido("planes/x/plan.md"), ("", False))
        self.plan("# Sin checks\n")
        self.plan("- [ ] a\n", "planes/x/plan-001.md")
        self.plan("- [ ] a\n", "planes/x/otro-001.md")
        for ruta, esperado in [("planes/x/plan.md", ("planes/x/plan.md", False)),
                               ("/planes/y/../x/plan.md", ("planes/x/plan.md", False)),
                               ("@planes/x/plan-001.md", ("planes/x/plan.md", True)),
                               ("planes/x/otro-001.md", ("planes/x/otro-001.md", False)),
                               ("../fuera.md", ("", False))]:
            with self.subTest(ruta=ruta):
                self.assertEqual(pedido(ruta), esperado)
        self.assertEqual(progreso.plan_pedido("Arregla planes/x/plan.md", self.proyecto), ("", False))

    def test_enlace_que_no_sale_si_vale(self):
        self.plan("- [ ] a\n", "planes/x/real.md")
        os.symlink("real.md", os.path.join(self.proyecto, "planes/x/plan.md"))
        self.assertIn("- [ ] a\n", self.texto())

    def test_plan_sin_checks(self):
        self.plan("# Plan\n\n- Una lista\n- [enlace](a.md)\n```\n- [ ] no\n```\n")
        self.escribir("planes/x/plan-001.md", "# Fase sin checks\n")
        self.sin_progreso(PROMPT)

    def test_fichero_que_no_es_utf8(self):
        ruta = self.plan("")
        with open(ruta, "wb") as fichero:
            fichero.write(b"- [ ] \xff\n")
        self.sin_progreso(PROMPT)


# gh falso: apunta cada llamada en llamadas.jsonl al terminar, así que el orden es el de llegada.
# Si existe «fallar», falla; si existe «lento», tarda la primera edición, para que la puedan adelantar.
GH_FALSO = """#!{python}
import json, os, sys, time
carpeta = os.environ["GH_FALSO"]
metodo, ruta = sys.argv[3], sys.argv[4]
cuerpo = json.load(sys.stdin)["body"] if "--input" in sys.argv else None
guardado = os.path.join(carpeta, "cuerpo")
editando = os.path.join(carpeta, "editando")
if metodo == "PATCH" and os.path.exists(os.path.join(carpeta, "lento")) and not os.path.exists(editando):
    open(editando, "w").close()
    time.sleep(1)
falla = os.path.exists(os.path.join(carpeta, "fallar"))
with open(os.path.join(carpeta, "llamadas.jsonl"), "a") as fichero:
    fichero.write(json.dumps([metodo, ruta, cuerpo, falla]) + "\\n")
if falla:
    sys.exit("gh: Server Error (HTTP 500)")
if cuerpo is None:
    with open(guardado, encoding="utf-8") as fichero:
        cuerpo = fichero.read()
else:
    with open(guardado, "w", encoding="utf-8") as fichero:
        fichero.write(cuerpo)
print(json.dumps({{"id": 101, "body": cuerpo}}))
"""


class Ordenes(Base):
    INTERVALO = 0.05

    def setUp(self):
        super().setUp()
        self.temp = os.path.join(self.raiz, "temp")
        binarios = os.path.join(self.raiz, "bin")
        os.makedirs(self.temp)
        os.makedirs(binarios)
        gh = os.path.join(binarios, "gh")
        with open(gh, "w", encoding="utf-8") as fichero:
            fichero.write(GH_FALSO.format(python=sys.executable))
        os.chmod(gh, 0o755)
        prompt = os.path.join(self.raiz, "prompt.txt")
        with open(prompt, "w", encoding="utf-8") as fichero:
            fichero.write(PROMPT + "\nPALABRA-DEL-PROMPT\n")
        self.entorno = dict(
            os.environ, PATH=binarios + os.pathsep + os.environ["PATH"], GH_FALSO=self.raiz,
            GH_TOKEN="falso", RUNNER_TEMP=self.temp, FICHERO_PROMPT=prompt,
            CARPETA_PROYECTO=self.proyecto, NUMERO_ISSUE="7", GITHUB_REPOSITORY="a/b",
            GITHUB_SERVER_URL="https://github.com", GITHUB_RUN_ID="1",
            INTERVALO_PROGRESO=str(self.INTERVALO), AGENTE="", MODELO="")
        self.ruta = self.plan("- [ ] a\n- [ ] b\n")

    def lanzar(self, *argumentos):
        proceso = subprocess.Popen(
            [sys.executable, "-B", progreso.__file__, *argumentos], env=self.entorno,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

        def limpiar():
            if proceso.poll() is None:
                proceso.kill()
            proceso.wait()
            proceso.stdout.close()

        self.addCleanup(limpiar)
        return proceso

    def terminar(self, proceso):
        """Espera a que acabe bien y devuelve su log."""
        log = proceso.communicate(timeout=20)[0]
        self.assertEqual(proceso.returncode, 0, log)
        self.assertNotIn("PALABRA-DEL-PROMPT", log)
        self.assertNotIn("Traceback", log)
        return log

    def orden(self, nombre):
        return self.terminar(self.lanzar(nombre))

    def llamadas(self):
        try:
            with open(os.path.join(self.raiz, "llamadas.jsonl")) as fichero:
                return [json.loads(linea) for linea in fichero if linea.endswith("\n")]
        except FileNotFoundError:
            return []

    def metodos(self):
        return [llamada[0] for llamada in self.llamadas()]

    def esperar(self, condicion):
        plazo = time.monotonic() + 10
        while not condicion():
            self.assertLess(time.monotonic(), plazo, self.llamadas())
            time.sleep(0.02)

    def vigilante(self):
        """Lanza vigilar y espera a que tenga el cerrojo."""
        proceso = self.lanzar("vigilar")
        cerrojo = os.path.join(self.temp, "progreso.cerrojo")
        self.esperar(lambda: os.path.exists(cerrojo) and os.path.getsize(cerrojo))
        return proceso

    def unas_vueltas(self):
        time.sleep(self.INTERVALO * 10)

    def salidas(self):
        """Lanza acabar y devuelve lo que ha dejado en GITHUB_OUTPUT."""
        ruta = os.path.join(self.raiz, "salidas")
        if os.path.exists(ruta):
            os.remove(ruta)
        self.entorno["GITHUB_OUTPUT"] = ruta
        self.orden("acabar")
        if not os.path.exists(ruta):
            return None
        with open(ruta, encoding="utf-8") as fichero:
            return dict(linea.split("=", 1) for linea in fichero.read().splitlines())

    def estado(self, situacion, identificador="101"):
        """Como en otro job: sin RUNNER_TEMP ni la carpeta del proyecto."""
        entorno = self.entorno
        self.entorno = {k: v for k, v in entorno.items()
                        if k not in ("RUNNER_TEMP", "CARPETA_PROYECTO", "FICHERO_PROMPT")}
        self.entorno["ID_COMENTARIO"] = identificador
        try:
            return self.terminar(self.lanzar("estado", situacion))
        finally:
            self.entorno = entorno

    def sin_plan(self):
        with open(self.entorno["FICHERO_PROMPT"], "w", encoding="utf-8") as fichero:
            fichero.write("Arregla el login, PALABRA-DEL-PROMPT\n")

    def test_sin_plan(self):
        self.sin_plan()
        self.orden("empezar")
        enlace = "\n[Ver la ejecución](https://github.com/a/b/actions/runs/1)\n"
        self.assertEqual(self.llamadas()[0][2], "### agent-cloud\n**Estado:** en marcha\n" + enlace)
        vigilante = self.vigilante()
        self.esperar(lambda: len(self.llamadas()) == 2)
        self.unas_vueltas()
        self.assertEqual(self.salidas(), {"id-comentario": "101"})
        self.terminar(vigilante)
        self.assertEqual(self.metodos(), ["POST", "PATCH"])
        self.assertEqual(self.llamadas()[-1][2], "### agent-cloud\n**Estado:** trabajando\n" + enlace)

    def test_dice_el_agente_y_el_modelo_tambien_al_cambiar_de_estado(self):
        self.entorno.update(AGENTE="opencode", MODELO="opencode/big-pickle")
        self.orden("empezar")
        linea = "**Agente:** OpenCode · **Modelo:** `opencode/big-pickle`\n"
        self.assertIn("**Estado:** en marcha\n" + linea, self.llamadas()[-1][2])
        self.orden("acabar")
        self.estado("subiendo")
        self.assertIn("**Estado:** subiendo\n" + linea, self.llamadas()[-1][2])

    def test_dice_la_rama(self):
        self.entorno.update(RAMA="issue_7_con-@algo", AGENTE="claude")
        self.orden("empezar")
        self.assertIn("**Estado:** en marcha\n**Rama:** `issue_7_con-@algo`\n**Agente:** Claude\n",
                      self.llamadas()[-1][2])
        for rama in ("", "a` b", "a\nb"):
            self.assertNotIn("Rama", progreso.texto_progreso([], False, rama=rama))

    def test_cortado(self):
        self.orden("empezar")
        self.orden("acabar")
        anterior = self.llamadas()[-1][2]
        self.entorno["ID_COMENTARIO"] = "101"
        for cual, aviso in progreso.CORTES.items():
            with self.subTest(cual=cual):
                self.escribir("../cuerpo", anterior)
                self.terminar(self.lanzar("cortado", cual))
                linea = "**Estado:** en marcha\n"
                self.assertEqual(self.llamadas()[-1][2], anterior.replace(linea, linea + aviso + "\n"))
                # Ni se repite ni lo quitan los estados siguientes.
                ediciones = self.metodos().count("PATCH")
                self.terminar(self.lanzar("cortado", cual))
                self.assertEqual(self.metodos().count("PATCH"), ediciones)
                self.estado("subiendo")
                self.assertIn("**Estado:** subiendo\n" + aviso, self.llamadas()[-1][2])

    def test_agente_o_modelo_raros(self):
        self.assertIsNone(progreso.quien_trabaja("otro", "sonnet"))
        for modelo in ("", "x` @alguien", "-x", "a\nb"):
            with self.subTest(modelo=modelo):
                self.assertEqual(progreso.quien_trabaja("claude", modelo), "**Agente:** Claude")

    def test_empezar_da_el_plan_aunque_no_haya_issue(self):
        ruta = os.path.join(self.raiz, "salidas")
        self.entorno.update(NUMERO_ISSUE="", GITHUB_OUTPUT=ruta)
        self.orden("empezar")
        self.sin_plan()
        self.orden("empezar")
        with open(ruta, encoding="utf-8") as fichero:
            self.assertEqual(fichero.read(), "plan=planes/x/plan.md\nfase=false\nplan=\nfase=false\n")

    def test_salidas_sin_comentario(self):
        self.escribir("../fallar", "")
        self.orden("empezar")
        self.assertEqual(self.salidas(), {"id-comentario": ""})

    def test_salida_que_no_se_puede_escribir(self):
        self.orden("empezar")
        self.entorno["GITHUB_OUTPUT"] = self.raiz
        self.assertIn("acabar no ha podido", self.orden("acabar"))

    def test_estado_desde_otro_job_sin_perder_las_tareas(self):
        self.orden("empezar")
        self.plan("- [✅] a\n- [ ] **Estado:** b\n")
        self.orden("acabar")
        anterior = self.llamadas()[-1][2]
        self.assertIn("**Estado:** en marcha\n", anterior)
        for situacion in ["reparando los tests", "subiendo", "comprobando", "terminado", "cancelado"]:
            self.estado(situacion)
            metodo, ruta, cuerpo, _ = self.llamadas()[-1]
            self.assertEqual((metodo, ruta), ("PATCH", "repos/a/b/issues/comments/101"))
            self.assertEqual(cuerpo, anterior.replace("en marcha", situacion, 1))

    EJECUCION = "https://github.com/a/b/actions/runs/1"
    BIEN = {"RESULTADO_TRABAJAR": "success", "RESULTADO_SUBIR": "success", "SHA": "a" * 40, "SOLO_MD": "false",
            "RESULTADO_COMPROBAR": "success", "HAY_JUSTFILE": "true", "COMPILAR": "bien", "TESTS": "bien",
            "TESTS_LENTOS": "no implementada", "ARRANCAR": "bien", "RESPONDE": "bien", "E2E": "bien",
            "URL_E2E": EJECUCION + "/artifacts/5", "RESULTADO_PAGES": "success",
            "URL_PAGES": "https://a.github.io/b/", "RESULTADO_GUARDAR": "success"}

    def resultado(self, **variables):
        """Lo que deja «resultado» en el resumen de la ejecución."""
        resumen = os.path.join(self.raiz, "resumen")
        if os.path.exists(resumen):
            os.remove(resumen)
        entorno = self.entorno
        self.entorno = {**{k: v for k, v in entorno.items() if k != "RUNNER_TEMP"}, "ID_COMENTARIO": "",
                        "GITHUB_STEP_SUMMARY": resumen, **self.BIEN, **variables}
        try:
            self.orden("resultado")
        finally:
            self.entorno = entorno
        with open(resumen, encoding="utf-8") as fichero:
            return fichero.read()

    def test_resultado(self):
        self.sin_plan()
        self.orden("empezar")
        self.orden("acabar")
        anterior = self.llamadas()[-1][2]
        self.resultado(E2E="mal", RESULTADO_COMPROBAR="failure", ID_COMENTARIO="101")
        resumen = self.resultado(ID_COMENTARIO="101")  # Al relanzar un job, se cambia el que había.
        cuerpo = self.llamadas()[-1][2]
        texto = resumen.split("## Resultado\n\n")[1]
        self.assertEqual(cuerpo, anterior.replace("en marcha", "terminado") + "\n"
                         + progreso.MARCA_RESULTADO + "\n**Resultado**\n\n" + texto)
        self.assertNotIn("| mal |", texto)
        self.assertIn("| Tests lentos | no implementada |\n", texto)
        for enlace in ("Commit con el trabajo: [`aaaaaaa`](https://github.com/a/b/commit/" + "a" * 40 + ")",
                       "(" + self.EJECUCION + "/artifacts/5)", "(https://a.github.io/b/)",
                       "[Ejecución](" + self.EJECUCION + ")"):
            self.assertIn(enlace, texto)
        self.assertNotIn("guardar", texto)

    def test_resultado_sin_comprobar(self):
        nada = {"RESULTADO_COMPROBAR": "skipped", "HAY_JUSTFILE": "", "COMPILAR": "", "URL_E2E": "",
                "RESULTADO_PAGES": "skipped", "URL_PAGES": "", "RESULTADO_GUARDAR": "skipped"}
        texto = self.resultado(**nada, SOLO_MD="true")
        self.assertIn("No hace falta comprobar nada", texto)
        self.assertNotIn("Compilar", texto)
        self.assertNotIn("web", texto)
        self.assertNotIn("e2e", texto)
        self.assertIn("no tiene `justfile`", self.resultado(HAY_JUSTFILE="false"))
        # Ha fallado subir: no hay nada que comprobar.
        texto = self.resultado(**{**nada, "RESULTADO_SUBIR": "failure", "SHA": "", "SOLO_MD": ""})
        self.assertIn("| Subir los cambios | mal |", texto)
        self.assertIn("| Compilar | no ejecutado |", texto)
        self.assertNotIn("Commit", texto)

    def test_resultado_dice_que_no_se_ha_guardado_en_el_plan(self):
        texto = self.resultado(RESULTADO_GUARDAR="failure")
        self.assertIn("**No se han podido guardar el gasto y los tests", texto)
        self.assertIn("| Tests rápidos | bien |", texto)

    def test_resultado_no_enlaza_lo_que_no_es_suyo(self):
        texto = self.resultado(SHA="x](y)", URL_E2E="https://otro/artifacts/5", URL_PAGES="https://a/) @x")
        self.assertEqual(texto.count("]("), 1)  # El de la ejecución.

    def test_el_resultado_cabe_en_el_margen(self):
        largo = "x" * 140
        texto = progreso.texto_resultado({
            **self.BIEN, "RESULTADO_GUARDAR": "failure", "GITHUB_SERVER_URL": "https://github.com",
            "GITHUB_REPOSITORY": largo, "GITHUB_RUN_ID": "1" * 20, "URL_PAGES": "https://" + "a" * 300,
            "URL_E2E": "https://github.com/{}/actions/runs/{}/artifacts/{}".format(largo, "1" * 20, "1" * 20)})
        self.assertIn("/artifacts/", texto)
        self.assertLess(len(texto) + 400, progreso.MARGEN)

    def test_resultado_sin_comentario(self):
        self.assertIn("| Compilar | bien |", self.resultado())
        self.assertEqual(self.llamadas(), [])

    def test_estado_sin_id(self):
        for identificador in ["", "abc", "1/../2"]:
            self.estado("subiendo", identificador)
        self.assertEqual(self.llamadas(), [])

    def test_estado_de_un_comentario_sin_estado(self):
        self.escribir("../cuerpo", "otra cosa\n")
        self.assertIn("no se toca", self.estado("terminado"))
        self.assertEqual(self.metodos(), ["GET"])

    def test_estado_con_gh_que_falla(self):
        self.escribir("../fallar", "")
        self.assertIn("sin el cambio", self.estado("terminado"))
        self.assertEqual(self.metodos(), ["GET"] * progreso.INTENTOS)

    def test_estado_sin_repositorio(self):
        del self.entorno["GITHUB_REPOSITORY"]
        self.assertIn("estado no ha podido", self.estado("terminado"))

    def test_uso_mal_escrito(self):
        for argumentos in [("estado",), ("estado", "volando"), ("cortado",), ("cortado", "x"), ("otra",)]:
            with self.subTest(argumentos=argumentos):
                proceso = self.lanzar(*argumentos)
                proceso.communicate(timeout=20)
                self.assertEqual(proceso.returncode, 2)

    def test_recorrido_entero(self):
        self.orden("empezar")
        [(metodo, ruta, cuerpo, _)] = self.llamadas()
        self.assertEqual((metodo, ruta), ("POST", "repos/a/b/issues/7/comments"))
        self.assertIn("**Ahora:** a\n", cuerpo)
        self.assertIn("[Ver la ejecución](https://github.com/a/b/actions/runs/1)", cuerpo)

        self.assertIn("**Estado:** en marcha\n", cuerpo)
        vigilante = self.vigilante()
        self.esperar(lambda: len(self.llamadas()) == 2)
        self.unas_vueltas()
        self.assertEqual(self.metodos(), ["POST", "PATCH"])
        self.assertIn("**Estado:** trabajando\n", self.llamadas()[1][2])

        self.plan("- [✅] a\n- [ ] b\n")
        self.esperar(lambda: len(self.llamadas()) == 3)
        self.unas_vueltas()
        self.assertEqual(self.metodos(), ["POST", "PATCH", "PATCH"])
        self.assertEqual(self.llamadas()[2][1], "repos/a/b/issues/comments/101")
        self.assertIn("**Ahora:** b\n", self.llamadas()[2][2])

        self.orden("acabar")
        self.terminar(vigilante)
        self.assertEqual(self.metodos(), ["POST", "PATCH", "PATCH", "PATCH"])
        self.assertIn("**El agente ha terminado con tareas pendientes**", self.llamadas()[-1][2])

    def test_acabar_sin_cambios_no_edita(self):
        self.plan("- [✅] a\n")
        self.orden("empezar")
        self.orden("acabar")
        self.assertEqual(self.metodos(), ["POST"])

    def test_acabar_sin_vigilante(self):
        self.orden("empezar")
        self.plan("- [✅] a\n- [❌] b\n")
        self.orden("acabar")
        self.assertEqual(self.metodos(), ["POST", "PATCH"])
        self.assertIn("**Parado en:** b", self.llamadas()[-1][2])
        # Un vigilante que arranca tarde no hace nada.
        self.plan("- [ ] a\n")
        self.orden("vigilar")
        self.assertEqual(self.metodos(), ["POST", "PATCH"])

    def test_acabar_con_el_vigilante_muerto(self):
        self.orden("empezar")
        vigilante = self.vigilante()
        vigilante.kill()
        vigilante.wait()
        self.orden("acabar")
        self.assertIn("**El agente ha terminado", self.llamadas()[-1][2])

    def test_una_edicion_atrasada_no_pisa_la_ultima(self):
        self.orden("empezar")
        vigilante = self.vigilante()
        self.esperar(lambda: self.metodos() == ["POST", "PATCH"])
        self.escribir("../lento", "")
        self.plan("- [✅] a\n- [ ] b\n")
        self.esperar(lambda: os.path.exists(os.path.join(self.raiz, "editando")))
        self.orden("acabar")
        self.terminar(vigilante)
        self.assertEqual(self.metodos(), ["POST", "PATCH", "PATCH", "PATCH"])
        self.assertIn("**El agente ha terminado", self.llamadas()[-1][2])

    def test_gh_falla_siempre(self):
        self.escribir("../fallar", "")
        self.assertIn("HTTP 500", self.orden("empezar"))
        vigilante = self.vigilante()
        self.esperar(lambda: len(self.llamadas()) >= 3)
        self.assertIn("HTTP 500", self.orden("acabar"))
        self.assertIn("HTTP 500", self.terminar(vigilante))
        self.assertEqual(set(self.metodos()), {"POST"})

    def test_reintenta_crear_y_editar(self):
        fallar = self.escribir("../fallar", "")
        self.orden("empezar")
        vigilante = self.vigilante()
        os.remove(fallar)
        creados = lambda: [l for l in self.llamadas() if l[0] == "POST" and not l[3]]
        self.esperar(creados)
        self.escribir("../fallar", "")
        self.plan("- [✅] a\n- [ ] b\n")
        self.esperar(lambda: "PATCH" in self.metodos())
        os.remove(fallar)
        self.esperar(lambda: self.llamadas()[-1][0] == "PATCH" and not self.llamadas()[-1][3])
        self.orden("acabar")
        self.terminar(vigilante)
        self.assertEqual(len(creados()), 1)

    def test_plan_que_no_se_puede_leer(self):
        self.orden("empezar")
        vigilante = self.vigilante()
        self.esperar(lambda: self.metodos() == ["POST", "PATCH"])
        self.plan("")
        self.unas_vueltas()
        os.remove(self.ruta)
        self.unas_vueltas()
        self.assertEqual(self.metodos(), ["POST", "PATCH"])
        self.plan("- [✅] a\n- [ ] b\n")
        self.esperar(lambda: self.metodos() == ["POST", "PATCH", "PATCH"])
        self.orden("acabar")
        log = self.terminar(vigilante)
        self.assertIn("no se ven las tareas", log)
        self.assertIn("no se puede leer el plan (OSError)", log)

    def test_sin_progreso(self):
        for cambio in [{"NUMERO_ISSUE": ""}, {"GITHUB_REPOSITORY": ""},
                       {"FICHERO_PROMPT": os.path.join(self.raiz, "no-hay")}]:
            with self.subTest(cambio=cambio):
                anterior = dict(self.entorno)
                self.entorno.update(cambio)
                self.orden("empezar")
                self.orden("vigilar")
                self.assertIsNone(self.salidas())
                self.assertEqual(self.llamadas(), [])
                self.entorno = anterior

    def test_comentario_demasiado_largo(self):
        self.plan("".join("- [ ] {} {}\n".format(i, "x" * 1000) for i in range(100)))
        self.orden("empezar")
        cuerpo = self.llamadas()[0][2]
        self.assertLessEqual(len(cuerpo), progreso.MAXIMO_COMENTARIO)
        self.assertGreater(len(cuerpo), progreso.MAXIMO_COMENTARIO - progreso.MARGEN - 2000)
        self.assertIn("x\n\n_La lista no cabe entera", cuerpo)
        self.assertTrue(cuerpo.endswith("/actions/runs/1)\n"), cuerpo[-200:])


if __name__ == "__main__":
    unittest.main()
