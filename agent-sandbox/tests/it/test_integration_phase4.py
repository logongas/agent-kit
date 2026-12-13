"""Tests de integración de la fase 4: `list`, `status`, `stop`, `busy` y las ejecuciones huérfanas con un `run` real.

Solo con `AGENT_SANDBOX_IT=1` (cada prueba cuesta unos céntimos y 1-3 min):

    AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it

Igual que en las fases anteriores: repositorio de juguete en una carpeta temporal, Haiku y un prompt corto, que aquí
pide ejecutar `python3 -c 'import time; time.sleep(120)'` para que el `run` dure lo bastante. El `run` va en un
proceso hijo (sin terminal) y las demás órdenes se lanzan desde la prueba con `agent-sandbox.sh`.

**El registro es propio de cada prueba.** Los tests usan un `XDG_STATE_HOME` temporal (así no tocan el registro ni
las fotos de ejecuciones reales de la persona). Como sbx también guarda su estado (login, plantilla, sandboxes) en
`$XDG_STATE_HOME/sandboxes`, la carpeta temporal lleva enlaces simbólicos a todo lo que haya en el estado real
salvo `agent-sandbox`. Tras cada prueba (`ItCase.tearDown` y lo de `Phase4Case.tearDown`) no queda ningún sandbox
`agent-sandbox-*`, ni reglas de red, ni entradas en el registro, ni fotos, ni procesos con la carpeta de la prueba.
"""

import os
import signal
import subprocess
import unittest
import unittest.mock

import itsupport as it  # antes que `fakesbx`: pone agent-sandbox/tests/ en sys.path
import fakesbx  # solo las ayudas `descendants` y `kill_pids` (no se usa el sbx falso)
import test_integration_phase3 as phase3

enabled = unittest.skipUnless(it.IT_ENABLED, it.SKIP_REASON)

SLEEP_PROMPT = (
    "Run exactly this bash command with the Bash tool, in a single call, without changing it: "
    "python3 -c 'import time; time.sleep(120)'. Then reply with just the word 'done'."
)

STATE_LIMIT_S = 240  # lo que se espera a que arranque la VM y el agente


class Phase4Case(phase3.QuestionsCase):
    """Base: un registro (`XDG_STATE_HOME`) propio, `agent-sandbox.sh <orden>` y las comprobaciones de limpieza."""

    def setUp(self):
        super().setUp()
        real = os.environ.get("XDG_STATE_HOME") or os.path.join(os.path.expanduser("~"), ".local", "state")
        self.state = os.path.join(self.tmp, "state")
        os.makedirs(self.state)
        for nombre in os.listdir(real):
            if nombre != "agent-sandbox":
                os.symlink(os.path.join(real, nombre), os.path.join(self.state, nombre))
        patch = unittest.mock.patch.dict(os.environ, {"XDG_STATE_HOME": self.state})
        patch.start()
        self.addCleanup(patch.stop)
        self.runs_dir = os.path.join(self.state, "agent-sandbox", "runs")
        self.snapshots_dir = os.path.join(self.state, "agent-sandbox", "snapshots")
        self.to_kill = []  # los procesos que un test deja huérfanos a propósito (para matarlos al acabar)
        self.addCleanup(lambda: fakesbx.kill_pids(self.to_kill))

    def tearDown(self):
        problemas = []
        entradas = self.registry_entries()
        if entradas:
            problemas.append("quedan entradas en el registro: %s" % entradas)
        fotos = self.snapshots()
        if fotos:
            problemas.append("quedan fotos: %s" % fotos)
        colgados = self.stray_processes()
        if colgados:
            fakesbx.kill_pids(colgados)
            problemas.append("quedan procesos: %s" % [c for _, c in colgados])
        try:
            super().tearDown()  # sandboxes y reglas de red
        finally:
            self.assertEqual([], problemas)

    def registry_entries(self):
        try:
            return sorted(os.listdir(self.runs_dir))
        except OSError:
            return []

    def snapshots(self):
        try:
            return sorted(os.listdir(self.snapshots_dir))
        except OSError:
            return []

    def stray_processes(self):
        """`[(pid, órdenes)]` de los procesos con la carpeta de la prueba en su línea de órdenes."""
        tabla = subprocess.run(["ps", "-eo", "pid=,args="], capture_output=True, text=True).stdout
        yo = os.getpid()
        encontrados = []
        for linea in tabla.splitlines():
            pid, _, args = linea.strip().partition(" ")
            if pid.isdigit() and int(pid) != yo and self.tmp in args and "ps -eo" not in args:
                encontrados.append((int(pid), args))
        return encontrados

    def cmd(self, *args, timeout=240):
        """`agent-sandbox.sh <args>` desde la prueba (con el `XDG_STATE_HOME` propio). Devuelve el `CompletedProcess`."""
        return subprocess.run(
            [it.LAUNCHER, *args], cwd=self.tmp, stdin=subprocess.DEVNULL, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=timeout,
        )

    def describe(self, proc):
        return "código %s\n--- stdout ---\n%s\n--- stderr ---\n%s" % (proc.returncode, proc.stdout[-3000:], proc.stderr[-3000:])

    def sandboxes_now(self):
        """Los sandboxes `agent-sandbox-*` que hay ahora y no estaban antes de la prueba."""
        return [n for n in it.leftover_sandboxes() if n not in self.before_sandboxes]

    def start_long_run(self, project):
        """Lanza el `run` largo y espera a que esté `running`, con su VM creada y el agente ejecutando el `sleep`.
        Devuelve `(proc, output, status.json)`."""
        proc, output = self.start_run(SLEEP_PROMPT, project)

        def listo():
            st = self.read_status(output)
            return st if st.get("state") == "running" and st.get("sandbox") and self.sandboxes_now() else None

        st = self.wait_until(listo, "estar en running con su VM", proc, limit=STATE_LIMIT_S)

        def durmiendo():
            try:
                return "time.sleep(120)" in it.read_text(os.path.join(output, "progress.log"))
            except OSError:
                return False

        # Hasta que el agente lanza el `sleep`: parar una VM que todavía se está montando deja en sbx la regla de
        # red del kit del sandbox borrado (una regla fantasma que `policy rm` no puede quitar).
        self.wait_until(durmiendo, "lanzar el sleep el agente", proc, limit=STATE_LIMIT_S)
        self.assertEqual([st["sandbox"]], self.sandboxes_now())
        return proc, output, st

    def kill_watcher_only(self, st):
        """SIGKILL solo al vigilante (su pid, no su grupo); apunta sus hijos (el `sbx exec`, que va en su propia
        sesión) para matarlos al acabar si se quedan colgados."""
        pid = st["watcher"]["pid"]
        self.to_kill.extend(fakesbx.descendants(pid))
        os.kill(pid, signal.SIGKILL)
        return pid


@enabled
class RunningRunTest(Phase4Case):
    def test_list_status_busy_and_stop(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        proc, output, st = self.start_long_run(project)
        sandbox = st["sandbox"]
        self.assertEqual(os.path.realpath(project), os.path.realpath(st["project"]))
        self.assertEqual(1, len(self.registry_entries()))

        # `list` la enseña, con su carpeta de resultados y su proyecto.
        listado = self.cmd("list")
        self.assertEqual(0, listado.returncode, self.describe(listado))
        self.assertIn(output, listado.stdout)
        self.assertIn(os.path.realpath(project), listado.stdout)
        self.assertIn("claude", listado.stdout)
        self.assertIn("running", listado.stdout)
        self.assertNotIn("No hay ejecuciones en marcha", listado.stdout)
        self.assertNotIn("restos", listado.stderr)  # su sandbox está en el registro: no es un resto

        # `status` da 0 y `running`.
        estado = self.cmd("status", output)
        self.assertEqual(0, estado.returncode, self.describe(estado))
        self.assertIn("Estado: running", estado.stdout)
        self.assertIn(str(st["watcher"]["pid"]), estado.stdout)

        # Un segundo `run` en el mismo proyecto da `busy` (6), no crea su --output y no crea otro sandbox.
        segunda = self.new_output()
        otro = self.run_agent(SLEEP_PROMPT, project, output=segunda)
        self.assertEqual(6, otro.code, otro.describe())
        self.assertIn(output, otro.proc.stderr + otro.proc.stdout)  # dice qué ejecución lo ocupa
        self.assertFalse(os.path.exists(segunda), "un run busy no debe crear su --output")
        self.assertEqual([sandbox], self.sandboxes_now())
        self.assertIsNone(proc.poll(), "el primer run debe seguir vivo")

        # `stop` la para: stopped (4), el hijo sale con 4 y no queda sandbox.
        parada = self.cmd("stop", output, timeout=240)
        self.assertEqual(0, parada.returncode, self.describe(parada))
        self.assertIn("stopped", parada.stdout)
        run = self.finish_run(proc, output, timeout=120)
        self.assertEqual(4, run.code, run.describe())
        result = run.result
        self.assertEqual("stopped", result["status"], result)
        self.assertEqual(4, result["exit_code"], result)
        self.assertEqual("stopped", run.status["state"])
        self.assertEqual([], self.sandboxes_now())
        self.assertEqual([], self.registry_entries())

        # Con la ejecución parada: `list` no enseña nada, `status` da su código (4) y `stop` ya no tiene nada que hacer.
        vacio = self.cmd("list")
        self.assertEqual(0, vacio.returncode, self.describe(vacio))
        self.assertIn("No hay ejecuciones en marcha", vacio.stdout)
        despues = self.cmd("status", output)
        self.assertEqual(4, despues.returncode, self.describe(despues))
        otra_parada = self.cmd("stop", output)
        self.assertEqual(0, otra_parada.returncode, self.describe(otra_parada))


@enabled
class OrphanRunTest(Phase4Case):
    def test_watcher_killed_with_sigkill_is_cleaned_by_list(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        proc, output, st = self.start_long_run(project)
        sandbox = st["sandbox"]
        self.assertEqual(1, len(self.registry_entries()))

        # SIGKILL solo al vigilante: no hay Ctrl+C ni limpieza, y el sandbox real queda vivo.
        pid = self.kill_watcher_only(st)
        run = self.finish_run(proc, output, timeout=60)  # el lanzador sale con él (137 o el que sea)
        self.assertNotEqual(0, run.code, run.describe())
        self.assertFalse(os.path.exists(os.path.join(output, "result.json")), "el vigilante murió sin escribirlo")
        self.assertEqual("running", self.read_status(output).get("state"))
        self.assertIn(sandbox, it.leftover_sandboxes(), "el sandbox real debe seguir vivo tras el SIGKILL")
        self.assertEqual(1, len(self.registry_entries()))

        # `list` lo detecta como huérfano: borra su VM, deja `infra_error` y lo quita del registro.
        listado = self.cmd("list")
        self.assertEqual(0, listado.returncode, self.describe(listado))
        self.assertIn("No hay ejecuciones en marcha", listado.stdout)
        self.assertNotIn(sandbox, it.leftover_sandboxes())  # ya no está en `sbx ls`
        self.assertEqual([], self.sandboxes_now())
        result = it.read_json(os.path.join(output, "result.json"))
        self.assertEqual("infra_error", result["status"], result)
        self.assertEqual(5, result["exit_code"], result)
        self.assertIn(str(pid), result["error"])
        self.assertEqual("infra_error", it.read_json(os.path.join(output, "status.json"))["state"])
        self.assertEqual([], self.registry_entries())

        # Un `status` posterior da 5.
        despues = self.cmd("status", output)
        self.assertEqual(5, despues.returncode, self.describe(despues))
        self.assertIn("infra_error", despues.stdout)


if __name__ == "__main__":
    unittest.main()
