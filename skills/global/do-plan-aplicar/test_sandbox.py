"""Tests de sandbox.py con un agent-sandbox.sh falso, sin VM ni ventanas.

    python3 -m unittest discover -s skills/global/do-plan-aplicar

El falso hace de agente: ejecuta las órdenes de planes.py que diga el guion de cada test y deja su
result.json. El cierre de la ventana se prueba con un pty de verdad.
"""

import json
import os
import pty
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SANDBOX = AQUI / "sandbox.py"
PLANES = AQUI.parent / "do-plan" / "planes.py"
sys.path.insert(0, str(AQUI))

from sandbox import AVISO  # noqa: E402

FALSO = r'''#!@PYTHON@
import json, os, signal, subprocess, sys, time
args = sys.argv[1:]
aqui = os.path.dirname(os.path.abspath(__file__))
guion = json.load(open(os.path.join(aqui, "guion.json")))
if args == ["setup", "--check"]:
    print("1/7 Requisitos")
    print("\n".join(guion.get("falta", [])), file=sys.stderr)
    sys.exit(1 if guion.get("falta") else 0)
opciones = {}
i = 1
while i < len(args):
    nombre, igual, valor = args[i].partition("=")
    if not igual:
        i += 1
        valor = args[i]
    opciones[nombre] = valor
    i += 1
json.dump({"opciones": opciones, "cwd": os.getcwd(), "tty": sys.stdin.isatty()}, open(os.path.join(aqui, "llamada.json"), "w"))
senales = []
for s in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
    signal.signal(s, lambda n, m: senales.append(signal.Signals(n).name))
os.environ["AGENT_KIT_SITIO"] = "sandbox"
for orden in guion.get("agente", []):
    subprocess.run([sys.executable, "-B", "@PLANES@", *orden], check=True)
for fichero, texto in guion.get("escribe", {}).items():
    open(fichero, "w").write(texto)
for orden in guion.get("agente_despues", []):
    subprocess.run([sys.executable, "-B", "@PLANES@", *orden], check=True)
if guion.get("espera"):
    open(os.path.join(aqui, "listo"), "w").close()
    limite = time.time() + 20
    while not senales and time.time() < limite:
        time.sleep(0.02)
    time.sleep(0.3)  # lo que tarda en recoger el gasto y borrar la VM
    json.dump(senales, open(os.path.join(aqui, "senales.json"), "w"))
if guion.get("resultado"):
    json.dump(guion["resultado"], open(os.path.join(opciones["--output"], "result.json"), "w"))
sys.exit(guion.get("codigo", 0))
'''


def prompt(entrada, coste, modelo="claude-sonnet-5-6"):
    return {"status": "completed", "duration_ms": 1, "final_message": "ok", "tokens": None, "cost_usd": coste,
            "models": {modelo: {"tokens": {"input": entrada, "output": 20, "cache_read": 300, "cache_write": 4000,
                                           "reasoning": 5}, "cost_usd": coste}}}


def resultado(*prompts, status="completed", error=None):
    return {"status": status, "error": error, "prompts": list(prompts)}


class Base(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.dir = Path(temporal.name)
        self.bin = self.dir / "bin"
        self.tmp = self.dir / "tmp"
        self.proyecto = self.dir / "mi proyecto"  # con un espacio
        self.carpeta = self.proyecto / "agents_plans" / "20260101-000000-0-prueba"
        for d in (self.bin, self.tmp, self.proyecto / ".git", self.carpeta):
            d.mkdir(parents=True)
        self.plan = self.carpeta / "tareas.md"
        self.plan.write_text("# Plan\n\n- [ ] Una tarea\n", encoding="utf-8")
        falso = self.bin / "agent-sandbox.sh"
        falso.write_text(FALSO.replace("@PYTHON@", sys.executable).replace("@PLANES@", str(PLANES)), encoding="utf-8")
        falso.chmod(0o755)
        self.env = {k: v for k, v in os.environ.items()
                    if k not in ("AGENT_KIT_SITIO", "CLAUDE_CODE_SESSION_ID", "DISPLAY", "WAYLAND_DISPLAY")}
        self.env.update(PATH=f"{self.bin}:{os.environ['PATH']}", TMPDIR=str(self.tmp))

    def guion(self, **guion):
        (self.bin / "guion.json").write_text(json.dumps(guion), encoding="utf-8")

    def llamada(self):
        return json.loads((self.bin / "llamada.json").read_text())

    def sandbox(self, *args):
        # Desde otra carpeta: la del plan es la que cuenta
        return subprocess.run([sys.executable, "-B", str(SANDBOX), *args], cwd=self.dir, env=self.env,
                              stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", timeout=60)

    def planes(self, *args):
        subprocess.run([sys.executable, "-B", str(PLANES), *args], env=self.env, check=True, capture_output=True)

    def leer(self, nombre):
        return json.loads((self.carpeta / nombre).read_text(encoding="utf-8"))["sesiones"]

    def aplicado_bien(self):
        """Lo que hace el agente cuando todo va bien: aplicar, marcar el check y reparar."""
        plan = str(self.plan)
        return {"agente": [["sesion-inicio", plan]],
                "escribe": {plan: "# Plan\n\n- [✅] Una tarea\n"},
                "agente_despues": [["sesion-fin", plan, "--aplicado"], ["sesion-inicio", plan, "--tipo", "reparar"],
                                   ["sesion-fin", plan, "--aplicado", "--tests", "pasan"]]}


class ComprobarTest(Base):
    def test_se_puede_usar(self):
        self.guion()
        r = self.sandbox("comprobar")
        self.assertEqual((r.returncode, r.stdout), (0, "El sandbox se puede usar\n"))

    def test_dice_lo_que_falta(self):
        self.guion(falta=["✗ Falta el login de Claude."])
        r = self.sandbox("comprobar")
        self.assertEqual(r.returncode, 1)
        self.assertIn("✗ Falta el login de Claude.", r.stdout)
        self.assertNotIn("Requisitos", r.stdout)

    def test_no_instalado(self):
        self.env["PATH"] = str(self.dir)
        r = self.sandbox("comprobar")
        self.assertEqual(r.returncode, 1)
        self.assertIn("agent-kit-install.sh --agent-sandbox", r.stdout)


class LanzarTest(Base):
    def test_sin_entorno_grafico_escribe_la_orden(self):
        r = self.sandbox("lanzar", str(self.plan), "--nota", "una nota")
        self.assertEqual(r.returncode, 1)
        self.assertIn("ejecutar", r.stdout)
        self.assertIn(f"'{self.plan}'", r.stdout)
        self.assertIn("'--nota=una nota'", r.stdout)
        self.assertNotIn("--arranque", r.stdout)

    def test_abre_la_ventana_con_ejecutar_y_no_espera(self):
        (self.carpeta / "tareas-001.md").write_text("- [ ] Otra\n", encoding="utf-8")
        self.guion(espera=True, resultado=resultado())
        terminal = self.bin / "x-terminal-emulator"
        # Como la de verdad: ejecuta lo que va detrás de -e
        terminal.write_text(f'#!/bin/bash\necho $$ > "{self.dir}/pid"\necho "$2" > "{self.dir}/titulo"\nshift 3\nexec "$@"\n')
        terminal.chmod(0o755)
        self.env["DISPLAY"] = ":99"
        r = self.sandbox("lanzar", str(self.plan), "--fase", "tareas-001.md", "--modelo", "haiku",
                         "--nota", "-dudas: 'a'\n\"b\" $c")
        pid = int((self.dir / "pid").read_text())
        try:
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertFalse((self.bin / "senales.json").exists())
            self.assertIn("sandbox", (self.dir / "titulo").read_text())
            opciones = self.llamada()["opciones"]
            self.assertEqual(opciones["--model"], "haiku")
            self.assertEqual(opciones["--prompt"], "/do-plan-aplicar agents_plans/20260101-000000-0-prueba/tareas-001.md"
                             f"\n\n{AVISO}"
                                                   "\n\n-dudas: 'a'\n\"b\" $c")
            self.assertEqual(opciones["--then-prompt"],
                             "/do-test-reparar agents_plans/20260101-000000-0-prueba/tareas.md")
        finally:
            os.kill(pid, signal.SIGTERM)
            for _ in range(200):
                if not Path(f"/proc/{pid}").exists():
                    break
                time.sleep(0.05)
        self.assertEqual(json.loads((self.bin / "senales.json").read_text()), ["SIGTERM"])
        self.assertEqual(list(self.tmp.glob("*.arranque")), [])

    def test_plan_o_fase_que_no_valen(self):
        self.assertIn("No existe el plan", self.sandbox("lanzar", str(self.carpeta / "no.md")).stderr)
        self.assertIn("no es una fase", self.sandbox("lanzar", str(self.plan), "--fase", "tareas-009.md").stderr)


class EjecutarTest(Base):
    def test_todo_bien(self):
        self.guion(**self.aplicado_bien(), resultado=resultado(prompt(100, 2.5), prompt(7, 0.25)))
        r = self.sandbox("ejecutar", str(self.plan))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        aplicar, reparar = self.leer("tareas.aplicado.json")
        self.assertEqual((aplicar["tipo"], aplicar["sitio"]), ("aplicar", "sandbox"))
        self.assertEqual(aplicar["modelos"], {"claude-sonnet-5-6": {
            "entrada": 100, "salida": 20, "cache_leida": 300, "cache_escrita": 4000, "coste": 2.5}})
        self.assertEqual(aplicar["total"], {"tokens": 4420, "coste": 2.5})
        self.assertEqual((reparar["tipo"], reparar["tests"], reparar["total"]["coste"]), ("reparar", "pasan", 0.25))
        for texto in ("Plan: aplicado", "Tests: pasan", "Gasto de aplicar: 4.420 tokens, 2.5000 USD"):
            self.assertIn(texto, r.stdout)
        self.assertEqual(list(self.tmp.iterdir()), [])
        llamada = self.llamada()
        self.assertEqual(llamada["cwd"], str(self.proyecto))
        self.assertEqual(llamada["opciones"]["--project"], str(self.proyecto))
        self.assertEqual(llamada["opciones"]["--model"], "sonnet")
        self.assertEqual(llamada["opciones"]["--prompt"],
                         f"/do-plan-aplicar agents_plans/20260101-000000-0-prueba/tareas.md\n\n{AVISO}")

    def test_plan_sin_acabar_solo_pone_el_gasto_de_aplicar(self):
        plan = str(self.plan)
        self.guion(agente=[["sesion-inicio", plan], ["sesion-fin", plan]],
                   resultado=resultado(prompt(100, 2.5), prompt(7, 0.25)))
        r = self.sandbox("ejecutar", plan)
        sesion, = self.leer(".tareas.aplicado.json")
        self.assertEqual(sesion["total"]["coste"], 2.5)
        self.assertIn("- [ ] Una tarea (tareas.md)", r.stdout)
        self.assertEqual(list(self.tmp.iterdir()), [])

    def test_sin_sesion_nueva_no_toca_las_de_antes(self):
        plan = str(self.plan)
        self.planes("sesion-inicio", plan)
        self.planes("sesion-fin", plan)
        self.planes("sesion-inicio", plan)  # y otra que se cortó
        antes = self.leer(".tareas.aplicado.json")
        self.guion(resultado=resultado(prompt(100, 2.5), status="failed", error="OAuth token has expired"), codigo=1)
        r = self.sandbox("ejecutar", plan)
        self.assertEqual(r.returncode, 1)
        self.assertEqual(self.leer(".tareas.aplicado.json"), antes)
        self.assertIn("OAuth token has expired", r.stdout)
        self.assertIn("no abrió la sesión de aplicar", r.stdout)
        carpeta, = self.tmp.iterdir()
        self.assertIn(str(carpeta), r.stdout)

    def test_plan_reaplicado_pone_el_gasto_en_la_sesion_nueva(self):
        self.guion(**self.aplicado_bien(), resultado=resultado(prompt(1, 1), prompt(2, 2)))
        self.sandbox("ejecutar", str(self.plan))
        self.guion(**self.aplicado_bien(), resultado=resultado(prompt(3, 3), prompt(4, 4)))
        self.sandbox("ejecutar", str(self.plan))
        self.assertEqual([s["total"]["coste"] for s in self.leer("tareas.aplicado.json")], [1, 2, 3, 4])

    def test_reparacion_cortada_se_cierra_en_el_definitivo(self):
        guion = self.aplicado_bien()
        guion["agente_despues"].pop()
        self.guion(**guion, resultado=resultado(prompt(1, 1), prompt(2, 2), status="timeout"), codigo=3)
        self.sandbox("ejecutar", str(self.plan))
        reparar = self.leer("tareas.aplicado.json")[1]
        self.assertEqual((reparar["tests"], reparar["total"]["coste"]), ("sin comprobar", 2))
        self.assertIsNotNone(reparar["fin"])
        self.assertFalse((self.carpeta / ".tareas.aplicado.json").exists())

    def test_gasto_desconocido_queda_a_null_y_no_borra_los_resultados(self):
        plan = str(self.plan)
        self.guion(agente=[["sesion-inicio", plan]], codigo=4,
                   resultado=resultado(dict(prompt(1, 1), models=None, cost_usd=None), status="stopped"))
        r = self.sandbox("ejecutar", plan)
        sesion, = self.leer(".tareas.aplicado.json")
        self.assertIsNotNone(sesion["fin"])
        self.assertIsNone(sesion["total"])
        self.assertIn("No se sabe el gasto de aplicar", r.stdout)
        self.assertEqual(len(list(self.tmp.iterdir())), 1)

    def test_sin_resultado_no_toca_las_sesiones(self):
        # Proyecto ocupado: la sesión que aparece es de la otra ejecución
        plan = str(self.plan)
        self.guion(agente=[["sesion-inicio", plan]], codigo=6)
        r = self.sandbox("ejecutar", plan)
        self.assertEqual(r.returncode, 1)
        self.assertIsNone(self.leer(".tareas.aplicado.json")[0]["fin"])
        self.assertIn("código 6", r.stdout)
        self.assertEqual(list(self.tmp.iterdir()), [])


class TerminalTest(Base):
    """«ejecutar» como en la ventana: es el líder de la sesión de un pty."""

    def lanzar(self):
        plan = str(self.plan)
        self.guion(agente=[["sesion-inicio", plan]], espera=True, codigo=4,
                   resultado=resultado(prompt(100, 2.5), status="stopped", error="Parado."))
        pid, maestro = pty.fork()
        if pid == 0:
            signal.signal(signal.SIGHUP, signal.SIG_DFL)  # con nohup se heredaría ignorado
            try:
                os.chdir(self.dir)
                os.execve(sys.executable, [sys.executable, "-B", str(SANDBOX), "ejecutar", plan], self.env)
            finally:
                os._exit(127)
        self.addCleanup(self.matar, pid)
        self.esperar((self.bin / "listo").exists)
        self.assertTrue(self.llamada()["tty"])
        return pid, maestro

    def matar(self, pid):
        try:
            os.kill(pid, signal.SIGKILL)
            os.waitpid(pid, 0)
        except (ProcessLookupError, ChildProcessError):
            pass

    def esperar(self, condicion):
        limite = time.time() + 20
        while not condicion():
            self.assertLess(time.time(), limite, "no ha llegado a pasar")
            time.sleep(0.02)

    def comprobar_guardado(self, senal):
        self.assertEqual(json.loads((self.bin / "senales.json").read_text()), [senal])
        sesion, = self.leer(".tareas.aplicado.json")
        self.assertIsNotNone(sesion["fin"])
        self.assertEqual(sesion["total"]["coste"], 2.5)
        self.assertEqual(list(self.tmp.iterdir()), [])

    def test_cerrar_la_ventana_guarda_el_gasto(self):
        pid, maestro = self.lanzar()
        os.close(maestro)
        self.esperar(lambda: os.waitpid(pid, os.WNOHANG)[0] == pid)
        self.comprobar_guardado("SIGHUP")

    def test_ctrl_c_guarda_el_gasto_y_espera_a_un_intro(self):
        pid, maestro = self.lanzar()
        os.write(maestro, b"\x03")
        salida = b""
        while b"Pulsa Intro" not in salida:
            salida += os.read(maestro, 4096)
        self.assertIn("Agente: stopped", salida.decode())
        self.comprobar_guardado("SIGINT")
        self.assertEqual(os.waitpid(pid, os.WNOHANG)[0], 0)
        os.write(maestro, b"\n")
        self.esperar(lambda: os.waitpid(pid, os.WNOHANG)[0] == pid)
        os.close(maestro)


if __name__ == "__main__":
    unittest.main()
