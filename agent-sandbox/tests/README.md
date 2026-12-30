# Tests de agent-sandbox

`python3 -m unittest discover -s agent-sandbox/tests` (desde la raíz del kit). Solo `unittest`. Cada
test importa antes `_path` (pone `agent-sandbox/lib/` en `sys.path`). Van en la receta `just test-offline-slow`; los de
`it/`, con sbx y los agentes de verdad, en `just test-offline-long-running`, que gasta de la suscripción.

## El sbx falso

Los tests que tocan sbx no usan el de verdad: `tests/fakes/sbx` es un script (Python, sin
dependencias) que hace de `sbx`, y `tests/fakesbx.py` lo prepara.

```python
import fakesbx

class MiTest(unittest.TestCase):
    def setUp(self):
        self.sbx = fakesbx.FakeSbx(self)   # PATH con tests/fakes delante + AGENT_SANDBOX_FAKE_DIR; se limpia solo

    def test_algo(self):
        self.sbx.set_secrets(["anthropic", "github"])        # lo que responde `secret ls`
        self.sbx.add_sandbox("agent-sandbox-x-1a2b3c")       # siembra `ls`
        self.sbx.respond("rm", code=1, stderr="error: boom") # una orden que falla
        self.sbx.claude(steps=[{"say": "hola"}])             # `exec` con un claude falso (stream-json)
        self.sbx.opencode(steps=[{"say": "hola"}])           # `exec` de `opencode serve` y `curl` con un OpenCode falso
        self.sbx.exec_script(match="--version", stdout=["2.1.346 (Claude Code)"])   # `exec` normal
        self.sbx.projects_tar({"-p/s.jsonl": "{}"})          # lo que devuelve el `tar` de la recogida
        self.sbx.agent_call()                                # el `exec` que lanzó a claude (hay más `exec`)
        ...                                                  # el código que lanza `sbx`
        self.sbx.calls("policy allow")                       # lo que se llamó: argv, rest, stdin_lines...
```

- Guarda en `AGENT_SANDBOX_FAKE_DIR` (una carpeta temporal por test) `config.json` (lo que prepara
  el test), `state.json` (sandboxes, reglas de red y plantillas vivas: `create`, `rm`,
  `policy allow|deny`, `template load` lo cambian de verdad) y `calls.jsonl` (cada llamada con sus
  argumentos, su stdin y su código de salida).
- Exige que toda orden lleve `--no-input` y deja apuntado de qué es el stdin (`devnull` salvo en
  `exec -i`).
- Imita los fallos de sbx 0.55 que importan: sandbox que no existe (`rm` da código 1 y
  `error: sandbox '<n>' not found`), `rm` y `policy rm` sin `--force`, un `allow` contra un `deny`
  del mismo recurso, `create` de un nombre repetido.
- **OpenCode falso** (`tests/fakes/opencode_fake.py`, activado con `FakeSbx.opencode(steps=..., **opciones)`): hace de
  `opencode serve` (un `exec` que se queda en primer plano), del `curl` que le habla por `sbx exec` (interpreta método, ruta,
  `-u`, cuerpo por stdin y contesta con `-w "\n%{http_code}"`; con `-N` a `/api/event`, el flujo de eventos) y de `opencode
  --version`. No hay ningún proceso del servidor entre llamadas: el estado vive en `state.json` y lo que hace el agente es una
  línea de tiempo con horas, creada al recibir el prompt. Sus pasos y opciones (`start_delay`, `outcome`, `never_idle`,
  `reject`, `subagent`, `ask`...) están en su docstring; `FakeSbx.opencode_requests()` da las peticiones recibidas.
- Junto al sbx falso hay un **docker falso** (`tests/fakes/docker`), que usa la misma carpeta de
  estado y el mismo PATH: sabe `info`, `build`, `image save|inspect|rm` (lo que usa `template.py`).
  Sus accesos en `FakeSbx`: `docker_configure`, `docker_respond`, `docker_calls`, `docker_images`...
  Su detalle, en el docstring de `tests/fakes/docker`.
- `setup` (`test_setup.py`) usa los dos falsos y un `/dev/kvm` y una plataforma inyectados; lo que pregunta lo
  contesta un `ask` del test y la terminal se simula con `interactive=`. Para el login de Claude el sbx falso sabe
  `run` (config `"run": {"adds_secret": "anthropic", "code": 0, "leaves_sandbox": false}`: crea el sandbox,
  añade el secreto a `secret ls` y, con `--rm`, lo borra) y `secret set --help`.
- Todo lo que sabe hacer (config, guiones de `exec`, pasos del claude falso, formato del log) está
  en el docstring de `tests/fakes/sbx`; el API de `FakeSbx`, en el de `tests/fakesbx.py`.
- `FakeSbx.delay("rm", 30)` hace que una orden espere antes de actuar (con su llamada ya en el log):
  así se prueban las señales a mitad de una orden.
- `test_signals.py` lanza `python -m agent_sandbox run` en un subproceso con este sbx falso y le manda
  SIGINT, SIGTERM y SIGHUP de verdad (con el agente a medias, en la recogida, creando la VM y borrándola, y
  leyendo la rama del proyecto: para eso pone en el PATH un `git` que se duerme en una subórden). `VentanaCerradaTest`
  le da un pty como terminal de control y lo cierra, como quien cierra la ventana.
- `test_terminal_runner.py` prueba el vigilante de `run --terminal` (`terminal_runner.py`) con el sbx falso: la orden de `claude`
  sin `-p` que lanza (con y sin prompt y modelo), su `RunOutcome`, la parada (`terminate()` y `kill()`) y `Execution` de punta a
  punta (con la recogida). El guion es `FakeSbx.terminal_claude(writes=, code=, sleep=)` y
  la llamada, `FakeSbx.terminal_call()`; el falso no tiene tty, así que los guiones llevan `read_stdin=False`. Las señales de verdad
  a un `run --terminal` (en un pty, porque `--terminal` exige una terminal) están en `test_signals.py` (`TerminalTest`).
- `test_exec.py` prueba `exec` (`exec_cmd.py`) con el sbx falso: cada código de salida, los errores de uso, los
  montajes (sin nada de la persona, `--git rw`, `--mount`), y `status`, `list`, `stop`, SIGINT y la huérfana sobre
  una ejecución de `exec`.
- `test_then_prompt.py` prueba `run --then-prompt` con dos guiones del claude falso (`primero(...)` deja el del primer prompt con
  `times=1` y el del segundo se añade detrás): los dos bien, cuándo no se lanza el segundo, el que falla, la suma del gasto, una
  pregunta en cada uno, una parada entre los dos y, con señales de verdad, durante el segundo.
- `test_opencode_result.py` prueba lo que sale de una ejecución de OpenCode: los estados (`completed`, `quota_exhausted`, `failed`,
  `interrupted` sin pedirlo = `failed`, `timeout`, `stopped`, `infra_error`), la recogida del export y los mensajes por la API
  (`opencode_native.py`, con paginación, hijas y fallos), las métricas de
  `result.json`, y `Execution` de punta a punta con el OpenCode falso (que también sirve mensajes, export y sesiones con la forma real).
  `tests/data/opencode_herramientas` y `opencode_subagente_real` salen de ejecuciones reales con `opencode/big-pickle` (OpenCode 2.5.1),
  saneadas; los demás están montados a mano con esa misma forma.
- `test_opencode_asking.py` prueba las preguntas de OpenCode (forms) con el sbx y el OpenCode falsos: el `Asker` de la fase 3
  con `OpenCodeRunner`, la respuesta por tipo de campo (array en los multiselect), `wait_expired`, el 409, el sondeo de forms, los
  fallos al contestar y la API de forms que no existe (`questions_supported: false`).
- `test_artifacts.py` prueba los campos de git de `result.json` (`git_branch`, `git_commit` y, con `--git rw`,
  `git_commit_end` y `commits`) en cualquier estado, con el sbx falso (su claude falso escribe ficheros en el proyecto
  con `writes`) y el git real.
- `test_project_git.py` (`project_git.py`) no usa el sbx falso: usa el **git real del host** con repositorios de
  juguete en una carpeta temporal (con `HOME` propio) y se salta si no hay git.
- `test_claude_sessions.py` prueba qué conversaciones de Claude hay en lo recogido, cuál es la última y su respuesta final
  (`claude_sessions.py`), con líneas montadas a mano y con `tests/data`.
- `test_asking.py` prueba las preguntas del agente (`asking.py`, `human.py`): contesta el `--answerer` (con scripts de
  python como orden), una «terminal» falsa (`FalsaTerminal`, con `read_line(cancel)`) o un fichero escrito por el
  test; vence `--wait`; vence el límite del host o llega Ctrl+C esperando (también con señales reales a un subproceso);
  y `run` completo con su `result.json`. Las pruebas que construyen un `Runner` le pasan
  `terminal_input=None` (o una falsa) para no leer nunca del teclado de quien lanza los tests.
- `test_registry.py` prueba el registro de ejecuciones (`registry.py`) y `busy` (código 6): misma carpeta, padre e
  hija ocupadas, worktrees hermanos libres, huérfanas (pid muerto, pid reutilizado, zombi), el cerrojo soltado con
  una excepción o Ctrl+C, la entrada quitada en cualquier estado final, y procesos de verdad (`python -m
  agent_sandbox run` con un claude falso lento): de cuatro `run` a la vez en la misma carpeta solo gana uno, y
  un `run` con SIGKILL deja su entrada huérfana. `FakeSbx` pone también un `XDG_STATE_HOME` temporal, así que
  ningún test toca el registro del `~/.local/state` real.
- `test_reporting.py` prueba `status <dir>` (`reporting.py`): una ejecución en marcha, esperando (con la pregunta como
  la enseña `answer`) y acabada (con su código de salida), `<dir>` que no es una ejecución (2), la huérfana que se
  limpia antes de enseñarla (también si falla el borrado de su VM), `result.json` que falta o está roto, y
  `running` sin entrada en el registro. Todo en proceso, con entradas y `status.json` escritos por el test y el sbx falso.
- `test_stopping.py` prueba `stop <dir>` (`stopping.py`): `<dir>` que no es una ejecución (2), la que ya había acabado
  (sale con 0 sin tocar nada), la que no tiene vigilante al que señalar (huérfana, pid reutilizado, vigilante de otra
  máquina o sin confirmar: no se manda nada y se limpia con `stopped`), y el vigilante vivo: procesos de verdad (scripts
  de python que contestan al SIGTERM como se quiera: escriben `result.json`, mueren sin escribirlo o lo ignoran) para
  ver que el SIGTERM va solo a ese pid, que se espera a `result.json`, y que el que no responde recibe un segundo
  SIGTERM, no se mata y la ejecución se cierra con `stopped`. Al final lanza un `run` real con un claude falso lento
  y le hace `stop` (por la orden `python -m agent_sandbox stop`): el `run` sale con 4, `result.json` dice
  `Parado (SIGTERM).` y no queda VM ni entrada. Los tests ponen un manejador de SIGTERM en el propio proceso de tests
  por si un vigilante falso fuera este.
- `test_listing.py` prueba `list` (`listing.py`): sin ejecuciones, la tabla (columnas alineadas, orden de inicio, hora local
  con `TZ` fijo, `~`), el estado resaltado y la pregunta pendiente de las que esperan, un `status.json` ilegible
  (`desconocido`, sin romper la tabla), las huérfanas que se limpian (también si falla el borrado de su VM: se avisa
  de que se reintentará y su VM no sale como resto), los restos (solo `agent-sandbox-*`, nunca `claude-*` ni `sf-*`;
  una entrada con `sandbox: null`; un `run` que arranca o acaba mientras se lista no deja falsos restos) y `sbx ls`
  que falla o no está (aviso por stderr y sale con 0). Todo en proceso, con el sbx falso.
- Los tests de `sbx.py` (`test_sbx.py`) son también ejemplos de uso.

## Tests de integración (`tests/it/`)

Son 34 pruebas con sbx de verdad y Claude Haiku (cada prueba cuesta unos céntimos y 15-60 s; las del TUI de OpenCode usan un modelo
gratis `opencode/*`). Solo corren con
`AGENT_SANDBOX_IT=1`; sin ella se saltan:

```bash
AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it
```

`tests/it/` no es un paquete, así que `discover -s agent-sandbox/tests` no la recorre. `itsupport.py` trae
la base `ItCase` (carpeta temporal, `run_agent`, y un `tearDown` que exige que no quede ningún sandbox
del test ni reglas de red suyas; no mira los de otros, así que se pueden lanzar varias clases a la vez) y
`_itpath.py` pone `agent-sandbox/lib/` y `tests/` en `sys.path`. Cada prueba pide al agente un guion de bash
concreto que deja su resultado en `probe.txt` dentro del proyecto de juguete (carpeta temporal, nunca el kit) y lo
verifica desde el host.

## Datos de ejemplo (`tests/data/`)

`sbx/` tiene salidas de sbx grabadas de verdad (`secret ls -g --json` y el aviso de reinicio del daemon), para
`test_sbx.py`.

Conversaciones nativas de Claude (`claude-projects/<proyecto>/<session_id>.jsonl`, con `subagents/` y `.meta.json`)
sacadas de ejecuciones reales (Claude Code 2.1.346, Haiku), recortadas y saneadas, para
`test_claude_sessions.py` y `test_artifacts.py`: `claude_subagentes` y `claude_error`.
