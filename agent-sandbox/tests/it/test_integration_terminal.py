"""Tests de integración de `run --terminal`: el TUI de Claude y el de OpenCode de verdad, en una VM de verdad, por un pty.

Solo con `AGENT_SANDBOX_IT=1` (cada prueba cuesta unos céntimos y 1-3 minutos; el TUI tarda unos 10 s en arrancar):

    AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it -p 'test_integration_terminal.py'

`--terminal` exige que stdin y stdout sean una terminal, así que el `run` se lanza en un pty de Python: el hijo lo tiene
como terminal de control (`TIOCSCTTY`), con `TERM=xterm-256color` y un tamaño (`TIOCSWINSZ`) que se cambia a mitad.
Lo que se «teclea» es escribir en el maestro del pty. La salida del TUI es de pantalla completa y se repinta, así que se
busca en el buffer acumulado, sin las secuencias de escape.

Cómo distinguir la respuesta del eco: Claude Code pinta cada mensaje de la persona con `>` (o `❯`) delante y cada respuesta
con `●` (o `⏺`) delante, así que se espera a ver `●`/`⏺` y la palabra, no solo la palabra (que ya está en el prompt y en el
eco de lo tecleado). La comprobación fuerte está después, en `transcript.jsonl`.

Con OpenCode (modelo gratis `OPENCODE_MODEL`, sin credenciales) se espera a que aparezca en el proyecto el fichero que se
le pide y a una palabra que se pide en mayúsculas y se escribe en el mensaje en minúsculas (así no la casa el eco).
"""

import fcntl
import glob
import json
import os
import re
import select
import signal
import struct
import subprocess
import termios
import time
import unittest

import itsupport as it

enabled = unittest.skipUnless(it.IT_ENABLED, it.SKIP_REASON)

START_TIMEOUT_S = 300    # crear la VM + arrancar el TUI (unos 10 s) + la primera respuesta
ANSWER_TIMEOUT_S = 180   # una respuesta de Haiku
EXIT_TIMEOUT_S = 240     # salir, recoger y borrar la VM
ROWS, COLS = 40, 120
ROWS2, COLS2 = 50, 140   # el redimensionado a mitad

# CSI (`ESC [ ... final`), OSC (`ESC ] ... BEL|ST`), y escapes de dos bytes (`ESC 7`, `ESC =`, `ESC ( B`...).
ESC_RE = re.compile(
    r"\x1b\[[0-?]*[ -/]*[@-~]"
    r"|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)"
    r"|\x1b[ -/]*[0-~]"
)
# Una respuesta de Claude en el TUI: su marca y la palabra (los espacios pueden llegar como cursor movido, ya quitado).
MARK = "[●⏺]"
OPENCODE_MODEL = "opencode/big-pickle"


def strip_escapes(texto):
    """El texto de la pantalla sin secuencias de escape ni retornos de carro."""
    return ESC_RE.sub("", texto).replace("\r", "")


class TuiSession:
    """Lanza una orden en un pty (como su terminal de control), acumula lo que escribe y permite teclear."""

    def __init__(self, orden, *, cwd, env):
        self.buffer = b""
        self.master, slave = os.openpty()
        self.set_size(ROWS, COLS)

        def hijo():
            # `start_new_session` ya hizo `setsid`: el pty pasa a ser la terminal de control (`TIOCSCTTY`).
            fcntl.ioctl(0, termios.TIOCSCTTY, 0)

        try:
            self.proc = subprocess.Popen(
                orden, cwd=cwd, env=env, stdin=slave, stdout=slave, stderr=slave,
                start_new_session=True, preexec_fn=hijo, close_fds=True,
            )
        finally:
            os.close(slave)

    def set_size(self, rows, cols):
        """Cambia el tamaño del pty; el núcleo manda SIGWINCH al grupo en primer plano."""
        fcntl.ioctl(self.master, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

    def type(self, texto):
        os.write(self.master, texto.encode("utf-8"))

    def pump(self, timeout=0.5):
        """Lee lo que haya (espera hasta `timeout` s). Devuelve False si el pty ya no da más (el hijo salió)."""
        listos, _, _ = select.select([self.master], [], [], timeout)
        if not listos:
            return True
        try:
            trozo = os.read(self.master, 65536)
        except OSError:  # EIO: se cerró el lado esclavo
            return False
        if not trozo:
            return False
        self.buffer += trozo
        return True

    def screen(self):
        return strip_escapes(self.buffer.decode("utf-8", "replace"))

    def wait_for(self, patron, timeout, *, since=0, what=None):
        """Espera a que `patron` (regex) case en la salida sin escapes, a partir de la posición `since`.

        Devuelve la posición (en la salida sin escapes) donde acaba la coincidencia. Falla con la pantalla si vence el
        tiempo o el proceso sale antes.
        """
        limite = time.monotonic() + timeout
        vivo = True
        while True:
            pantalla = self.screen()
            m = re.search(patron, pantalla[since:], re.S)
            if m:
                return since + m.end()
            if not vivo or self.proc.poll() is not None:
                # Un último vistazo por si lo último que escribió llegó con la salida.
                while self.pump(0.2):
                    pass
                m = re.search(patron, self.screen()[since:], re.S)
                if m:
                    return since + m.end()
                raise AssertionError("el proceso salió (%s) sin ver %s\n%s" % (
                    self.proc.poll(), what or patron, self.tail()))
            if time.monotonic() > limite:
                raise AssertionError("no se vio %s en %s s\n%s" % (what or patron, timeout, self.tail()))
            vivo = self.pump(0.5)

    def wait_file(self, ruta, timeout):
        """Espera a que exista `ruta` (lo que crea el agente), sin dejar de leer el pty."""
        limite = time.monotonic() + timeout
        while not os.path.exists(ruta):
            if self.proc.poll() is not None or time.monotonic() > limite:
                raise AssertionError("no apareció %s (proceso: %s)\n%s" % (ruta, self.proc.poll(), self.tail()))
            self.pump(0.5)

    def wait_exit(self, timeout):
        """Espera a que el proceso salga leyendo el pty (para que no se bloquee escribiendo). Devuelve el código."""
        limite = time.monotonic() + timeout
        while self.proc.poll() is None:
            if time.monotonic() > limite:
                raise AssertionError("el proceso no salió en %s s\n%s" % (timeout, self.tail()))
            self.pump(0.5)
        while self.pump(0.2):
            pass
        return self.proc.returncode

    def tail(self, n=3000):
        return "--- pantalla (últimos %d caracteres, sin escapes) ---\n%s" % (n, self.screen()[-n:])

    def close(self):
        """Mata lo que quede (el grupo entero) y cierra el pty. Vale si ya salió."""
        if self.proc.poll() is None:
            try:
                os.killpg(self.proc.pid, signal.SIGTERM)
            except OSError:
                pass
            try:
                self.proc.wait(timeout=60)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(self.proc.pid, signal.SIGKILL)
                except OSError:
                    pass
                self.proc.wait()
        try:
            os.close(self.master)
        except OSError:
            pass


def read_jsonl(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(linea) for linea in f if linea.strip()]


def last_cost_states(output):
    """La última línea `cost-state` de cada conversación principal recogida en `native/claude-projects/`."""
    ultimas = []
    for ruta in glob.glob(os.path.join(output, "native", "claude-projects", "*", "*.jsonl")):
        lineas = [linea for linea in read_jsonl(ruta) if linea.get("type") == "cost-state"]
        if lineas:
            ultimas.append(lineas[-1])
    return ultimas


class TerminalBase(it.ItCase):
    def launch(self, project, output, *args, agent="claude", model=it.MODEL):
        orden = [it.LAUNCHER, "run", "--terminal", "--agent", agent, "--model", model, "--output", output,
                 "--project", project,
                 *args]
        env = dict(os.environ, TERM="xterm-256color", COLORTERM="truecolor", LINES=str(ROWS), COLUMNS=str(COLS))
        tui = TuiSession(orden, cwd=self.tmp, env=env)
        self.addCleanup(tui.close)
        return tui

    def assert_no_hook_failures(self, tui):
        self.assertNotIn("hook failed", tui.screen().lower(), tui.tail())
        self.assertNotIn("sbx-claude-hook", tui.screen(), tui.tail())


@enabled
class TerminalTest(TerminalBase):
    def test_prompt_then_typed_message_then_exit(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        output = self.new_output()
        tui = self.launch(project, output, "--prompt", "Responde solo: HOLA")

        # La respuesta al prompt del argumento: la marca de Claude y la palabra (el eco del prompt lleva `>`).
        pos = tui.wait_for(MARK + r"\s*HOLA", START_TIMEOUT_S, what="la respuesta HOLA (con su marca)")

        # El redimensionado a mitad llega al TUI sin romperlo (SIGWINCH): el TUI sigue contestando después.
        tui.set_size(ROWS2, COLS2)
        time.sleep(1)

        tui.type("Ahora responde solo: ADIOS")
        time.sleep(0.5)
        tui.type("\r")
        pos = tui.wait_for(MARK + r"\s*ADIOS", ANSWER_TIMEOUT_S, since=pos, what="la respuesta ADIOS (con su marca)")
        time.sleep(1)

        tui.type("/exit")
        time.sleep(0.5)
        tui.type("\r")
        code = tui.wait_exit(EXIT_TIMEOUT_S)

        self.assertEqual(0, code, tui.tail())
        self.assert_no_hook_failures(tui)

        result = it.read_json(os.path.join(output, "result.json"))
        self.assertEqual("completed", result["status"], tui.tail())
        self.assertIs(True, result["terminal"])
        self.assertEqual(0, result["exit_code"])
        self.assertEqual("completed", it.read_json(os.path.join(output, "status.json"))["state"])
        self.assertEqual("Responde solo: HOLA", it.read_text(os.path.join(output, "prompt.md")).strip())

        eventos = read_jsonl(os.path.join(output, "transcript.jsonl"))
        personas = [e["content"]["text"] for e in eventos if e["type"] == "user_message"]
        respuestas = [e["content"]["text"] for e in eventos if e["type"] == "assistant_message"]
        self.assertEqual(2, len(personas), personas)
        self.assertIn("HOLA", personas[0])
        self.assertIn("ADIOS", personas[1])
        self.assertEqual(2, len(respuestas), respuestas)
        self.assertIn("HOLA", respuestas[0])
        self.assertIn("ADIOS", respuestas[1])
        # Ninguna de las dos es el /exit ni los avisos del TUI.
        self.assertFalse(any("/exit" in p for p in personas), personas)

        # Las métricas, que sin evento `result` salen de la conversación recogida.
        sesiones = {e["session_id"] for e in eventos}
        self.assertEqual({result["session_id"]}, sesiones)
        self.assertIsNone(result["error"])
        self.assertIn("ADIOS", result["final_message"])
        self.assertGreaterEqual(result["turns"], 2)
        self.assertGreater(result["duration_api_ms"], 0)
        self.assertGreater(result["cost_usd"], 0)
        self.assertGreater(result["tokens"]["output"], 0)
        self.assertEqual(result["models_used"], list(result["models"]))
        self.assertTrue(any("haiku" in m for m in result["models_used"]), result["models_used"])
        self.assertEqual({}, result["tool_calls"])
        self.assertEqual(0, result["subagents"])
        # El coste es el que Claude dejó escrito al cerrar cada conversación.
        estados = last_cost_states(output)
        self.assertEqual(1, len(estados))
        self.assertAlmostEqual(estados[0]["totalCostUSD"], result["cost_usd"])

        # `tearDown` comprueba además que no queda ningún `agent-sandbox-*` en `sbx ls`.
        self.assertEqual([], it.leftover_sandboxes())

    def test_without_prompt_double_ctrl_c_exits(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        output = self.new_output()
        tui = self.launch(project, output)

        # Sin prompt, el TUI arranca vacío: se espera a ver su caja de entrada (`>` / `❯`) y se deja que se asiente.
        pos = tui.wait_for(r"Claude Code", START_TIMEOUT_S, what="el TUI de Claude Code")
        tui.wait_for(r"[>❯]", START_TIMEOUT_S, since=pos, what="la caja de entrada")
        time.sleep(5)

        tui.type("\x03")
        time.sleep(0.3)
        tui.type("\x03")
        code = tui.wait_exit(EXIT_TIMEOUT_S)

        self.assertEqual(0, code, tui.tail())
        self.assert_no_hook_failures(tui)
        result = it.read_json(os.path.join(output, "result.json"))
        self.assertEqual("completed", result["status"], tui.tail())
        self.assertIs(True, result["terminal"])
        self.assertEqual("completed", it.read_json(os.path.join(output, "status.json"))["state"])
        self.assertFalse(os.path.exists(os.path.join(output, "prompt.md")))
        self.assertIsNone(it.read_json(os.path.join(output, "request.json"))["prompt_source"])
        # Sin ningún mensaje no hay respuesta ni gasto: a `null` o a cero, según lo que Claude deje escrito.
        self.assertIsNone(result["final_message"])
        self.assertIn(result["turns"], (None, 0))
        self.assertIn(result["cost_usd"], (None, 0))
        self.assertEqual([], it.leftover_sandboxes())


@enabled
class OpenCodeTerminalTest(TerminalBase):
    PROMPT = "Crea el fichero uno.txt con el texto 1. Después responde solo la palabra 'hecho' en mayúsculas."

    def open_with_prompt(self, project, output):
        tui = self.launch(project, output, "--prompt", self.PROMPT, agent="opencode", model=OPENCODE_MODEL)
        tui.wait_file(os.path.join(project, "uno.txt"), START_TIMEOUT_S)
        pos = tui.wait_for(r"HECHO", ANSWER_TIMEOUT_S, what="la respuesta HECHO")
        time.sleep(3)
        return tui, pos

    def test_prompt_then_typed_message_then_exit(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        output = self.new_output()
        tui, pos = self.open_with_prompt(project, output)

        tui.type("Cambia el contenido de a.txt a la palabra two y responde solo 'listo' en mayúsculas.")
        time.sleep(1)
        tui.type("\r")
        tui.wait_for(r"LISTO", ANSWER_TIMEOUT_S, since=pos, what="la respuesta LISTO")
        time.sleep(3)

        tui.type("/exit")
        time.sleep(1)
        tui.type("\r")
        code = tui.wait_exit(EXIT_TIMEOUT_S)

        self.assertEqual(0, code, tui.tail())
        result = it.read_json(os.path.join(output, "result.json"))
        self.assertEqual("completed", result["status"], tui.tail())
        self.assertIs(True, result["terminal"])
        self.assertEqual("opencode", result["agent"])
        self.assertIsNone(result["error"])
        patch = it.read_text(os.path.join(output, "changes.patch"))
        self.assertIn("+two", patch)
        self.assertIn("uno.txt", patch)

        eventos = read_jsonl(os.path.join(output, "transcript.jsonl"))
        personas = [e["content"]["text"] for e in eventos if e["type"] == "user_message"]
        self.assertEqual(2, len(personas), personas)
        self.assertIn("uno.txt", personas[0])
        self.assertIn("a.txt", personas[1])
        self.assertEqual({result["session_id"]}, {e["session_id"] for e in eventos})
        self.assertIn("LISTO", result["final_message"])
        self.assertGreaterEqual(result["turns"], 2)
        self.assertGreater(result["tokens"]["output"], 0)
        self.assertEqual(0, result["cost_usd"])
        self.assertEqual([OPENCODE_MODEL], result["models_used"])
        self.assertEqual([], it.leftover_sandboxes())

    def test_stop_from_another_process_collects_the_conversation(self):
        project = it.make_repo(os.path.join(self.tmp, "proj"))
        output = self.new_output()
        tui, _ = self.open_with_prompt(project, output)

        stop = subprocess.run([it.LAUNCHER, "stop", output], cwd=self.tmp, stdin=subprocess.DEVNULL,
                              capture_output=True, text=True, timeout=EXIT_TIMEOUT_S)
        code = tui.wait_exit(EXIT_TIMEOUT_S)

        self.assertEqual(0, stop.returncode, stop.stderr)
        self.assertEqual(4, code, tui.tail())
        result = it.read_json(os.path.join(output, "result.json"))
        self.assertEqual("stopped", result["status"], tui.tail())
        self.assertIn("uno.txt", it.read_text(os.path.join(output, "changes.patch")))
        eventos = read_jsonl(os.path.join(output, "transcript.jsonl"))
        self.assertEqual(1, len([e for e in eventos if e["type"] == "user_message"]))
        self.assertIn("HECHO", result["final_message"])
        self.assertGreater(result["tokens"]["output"], 0)
        self.assertEqual([], it.leftover_sandboxes())


if __name__ == "__main__":
    unittest.main()
