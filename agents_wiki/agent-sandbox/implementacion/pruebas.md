---
description: Cómo se prueba agent-sandbox - unitarios con unittest, el sbx y el docker falsos (con su claude falso y su guion para el claude sin -p de run --terminal), test_signals con señales de verdad (SIGINT, SIGTERM y SIGHUP, también cerrando la ventana en un pty), las pruebas de run --terminal (test_terminal_runner, TerminalTest de test_signals y los de prepare, result, artifacts, registry, vm y sbx), las pruebas de integración de --terminal con los TUI de Claude y de OpenCode en un pty (test_integration_terminal.py), test_exec, test_then_prompt (el segundo prompt de --then-prompt), las pruebas de las opciones de run (--git rw, --no-user-config, --skills, --mount, --no-ask y --json-schema), test_project_git con el git real del host, test_claude_sessions, test_artifacts, las pruebas de las preguntas (test_questions, test_asking y test_answering, con un claude falso que pregunta, scripts de python como answerer y una terminal falsa), las del registro y la gestión de ejecuciones (test_registry con procesos run de verdad, test_reporting, test_stopping con vigilantes falsos que contestan al SIGTERM como se quiera y test_listing, con un XDG_STATE_HOME temporal y fakesbx.descendants y kill_pids para limpiar lo que deja un SIGKILL), el run y el secret set --help del sbx falso para el login de setup, el OpenCode falso (tests/fakes/opencode_fake.py, con su servidor, su curl y sus eventos) y las pruebas de OpenCode (test_opencode, test_opencode_asking y test_opencode_result), las de setup (test_setup, con el login, los restos y la plantilla con y sin terminal, y setup --check) y las del instalador con agent-sandbox (AplicacionesTest y ConfigKitTest de bin/tests/test_agent_kit_install.py, con Base.en_maquina), lo que tarda cada suite, los datos de ejemplo de tests/data (dos conversaciones nativas de Claude y seis de OpenCode, saneadas o hechas a mano con su forma) y las pruebas de integración con sbx de verdad (AGENT_SANDBOX_IT=1), también las de las preguntas con opciones inventadas, las de list, status, stop, busy y la ejecución huérfana con un registro propio, las de OpenCode con un modelo gratis y las de exec y las opciones de run para quien lo lanza desde un programa (qué cubren y qué no).
---

# Cómo se prueba

Desde la raíz del kit:

```bash
python3 -m unittest discover -s agent-sandbox/tests
AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it
python3 -m unittest discover -s bin/tests
```

Los unitarios van en la receta `just test-offline-slow`, los de integración en `just test-offline-long-running` (que gasta de
la suscripción) y los del instalador en `just test-offline-fast`.

Los unitarios de `tests/` tardan unos 8 minutos (hay procesos y señales de verdad), las de integración unos 13 (sbx y los
agentes de verdad) y las del instalador, unos segundos.

## Unitarios

Solo `unittest`; cada test importa antes `_path`, que pone `agent-sandbox/lib/` en `sys.path`. Los que lanzan
`python -m agent_sandbox` en un subproceso le pasan esa misma carpeta en `PYTHONPATH` (`_path.LIB`). Los que tocan sbx
no usan el de verdad:

- `tests/fakes/sbx` es un script en Python que hace de `sbx` y se pone el primero en el PATH. Guarda en la
  carpeta `AGENT_SANDBOX_FAKE_DIR` (una por test) `config.json` (lo que prepara el test), `state.json` (sandboxes,
  reglas de red y plantillas vivas, que `create`, `rm`, `policy` y `template load` cambian de verdad) y
  `calls.jsonl` (cada llamada, con sus argumentos, su stdin y su código). Exige `--no-input` en toda orden e imita
  los fallos de sbx 0.55 que importan (un sandbox que no existe, `rm` sin `--force`, un `allow` contra un `deny`
  del mismo recurso). En `exec` puede hacer de «claude falso»: habla stream-json y ejecuta los pasos que le diga el
  test (decir algo, usar una herramienta, preguntar con `ask`, esperar stdin con `wait_stdin`, escribir ficheros en
  el proyecto con `writes`, no dar `result`...). Con `ask` emite el `control_request` de `AskUserQuestion` y su
  `tool_result` dice lo que se contestó (las `answers` aceptadas o el mensaje del `deny`).
- **OpenCode falso** (`tests/fakes/opencode_fake.py`, que se activa con `FakeSbx.opencode(steps=…, **opciones)`): dentro del sbx
  falso hace de `opencode serve` (un `exec` que se queda en primer plano), del `curl` que le habla por `sbx exec` (interpreta
  método, ruta, `-u`, cuerpo por stdin y contesta con `-w "\n%{http_code}"`; con `-N` a `/api/event`, el flujo de eventos) y de
  `opencode --version`. **No hay un proceso del servidor entre llamadas**: el estado vive en `state.json` y lo que hace el agente
  es una línea de tiempo de eventos con horas, creada al recibir el prompt a partir de los `steps` (decir algo, usar una
  herramienta con su `writes`, preguntar con un form, lanzar un subagente…). Sirve también mensajes, export y sesiones con la forma
  real de OpenCode 2.5.1. Sus opciones (`start_delay`, `outcome`, `never_idle`, `reject`, `forms_api`, `lose_form_events`,
  `reject_reply`, `page_size`, `no_export`…) están en su docstring, y `FakeSbx.opencode_requests()` da las peticiones recibidas.
- `tests/fakes/docker` es un docker falso con el mismo estado (`info`, `build`, `image save|inspect|rm`), para
  `template.py`.
- Para `setup`, el sbx falso sabe `run` (el login de Claude: crea el sandbox, y con `--rm` lo borra; es la única orden que no
  exige `--no-input`) y `secret set --help` (con la línea «Available services:» de sbx 0.55). El `run` se configura con
  `"run": {"adds_secret", "code", "leaves_sandbox", "stdout", "stderr"}`: `adds_secret` añade ese secreto a `secret ls` (como
  hace el login de verdad), `code` es el código de salida, `leaves_sandbox` deja el sandbox aunque lleve `--rm` (como si sbx se
  hubiera cortado) y `stdout` y `stderr` lo que escribe. Sin `"run"` en el config, sale con 0. `secret ls` incluye lo que
  añadió un `run`. Su detalle, en el docstring de `tests/fakes/sbx`.
- `tests/fakesbx.py` (`FakeSbx`) los prepara y lee las llamadas. `FakeSbx.delay("rm", 30)` hace que una orden
  espere, para probar señales a mitad de una orden. **`FakeSbx.start()` también pone un `XDG_STATE_HOME` temporal**
  (dentro de su carpeta de estado), así que el registro de ejecuciones ([registro](registro.md)) nunca
  toca el `~/.local/state` real de quien lanza los tests, y los procesos hijos lo heredan.
- `fakesbx.descendants(pid)` y `fakesbx.kill_pids(procesos)` son las ayudas para los tests que matan a un
  vigilante con SIGKILL. El `sbx exec` del agente falso va en su **propia sesión** (`start_new_session=True`, para que
  el Ctrl+C de la terminal no le llegue), así que ni `killpg` ni el final del vigilante lo alcanzan y quedaría vivo:
  `descendants` lista (por `ps`) los procesos que cuelgan de un pid, para esperar a que el `exec` exista antes de
  matar, y `kill_pids` los mata al acabar (`addCleanup`).
- `test_signals.py` lanza `python -m agent_sandbox run` en un subproceso con el sbx falso y le manda SIGINT, SIGTERM y
  SIGHUP de verdad: con el agente a medias, en la recogida, creando la VM y borrándola, y leyendo la rama del proyecto
  (para eso pone en el `PATH` un `git` que se duerme en una subórden). De SIGHUP comprueba además que uno repetido no
  corta ni la recogida ni el borrado y que con `nohup` no para nada. `VentanaCerradaTest` cierra la ventana de verdad: la
  ejecución tiene un pty como terminal de control y el test cierra el otro extremo, así que la señal la manda el sistema
  y escribir en la terminal ya da error (creando la VM, con el agente trabajando, con una pregunta en la terminal y con
  el TUI abierto, también si la ejecución la lanzó otro programa).
- `test_exec.py` prueba [`exec`](exec.md) con el sbx falso: cada código de salida (0, 1, 3 por el `timeout` de dentro
  y por el límite del host, un 124 sin `--timeout`, 5 y 6), los errores de uso, la orden tal cual aunque lleve más
  guiones, los montajes (sin nada de la persona, con `--mount` y `--git rw`) y, con un `exec` en un subproceso,
  `status`, `list`, `stop`, SIGINT y la ejecución huérfana.
- `test_then_prompt.py` prueba [`--then-prompt`](execution.md#con-dos-prompts) con dos guiones del claude falso: los dos bien
  (la misma VM, la misma orden, lo que queda de `--timeout`, las dos respuestas), el primero que falla o se queda sin cuota, el
  segundo que falla, que no da `result` o que pasa el límite, una pregunta en cada uno, una parada entre los dos, un segundo
  que no se puede lanzar y un primero que no acaba. `SumaTest` prueba la suma del gasto y `PararElSegundoTest` manda SIGINT,
  SIGHUP y `stop` de verdad durante el segundo. Las combinaciones rechazadas están en `test_prepare.py`.
- Las opciones de `run` se prueban en el test de lo que tocan: `test_prepare.py` (validación y `request.json`),
  `test_vm.py` (los montajes de `--git rw`, también con submódulos y worktrees, `--no-user-config`, `--skills`,
  `--mount` y la identidad de git, con `GIT_CONFIG_GLOBAL` propio para no leer la de quien lanza los tests),
  `test_runner.py` (el argv con `--json-schema`), `test_asking.py` y `test_opencode_asking.py` (`--no-ask`),
  `test_result.py` (`structured_output` y los campos del `result` de Claude) y `test_artifacts.py` (`git_commit_end`,
  `commits` y que las firmas configuradas en el repositorio no ejecuten nada).
- **`run --terminal`** ([terminal](terminal.md)) se prueba con el mismo sbx falso, que no imita el TUI. El guion del «claude falso»
  para `claude` sin `-p` (`"match": "claude --dangerously-skip-permissions"`, `read_stdin: false`: el `sbx exec -it` hereda la
  terminal, no hay stdin que leer) solo escribe `writes` en el proyecto, puede dormir con `sleep` y sale con un `code`; se
  prepara con `FakeSbx.terminal_claude(writes, code, **campos)` y se lee la llamada con `FakeSbx.terminal_call()` (la
  equivalente a `agent_call()` para esta orden; el falso registra además su `stdin_kind`, que no es `pipe` ni `devnull`). Los
  ficheros:
  - `test_terminal_runner.py`: `OrdenTest` (la orden con y sin prompt y con y sin `--model`, el prompt como un solo argumento,
    `sbx exec -it` en el proyecto, un prompt que empieza por `-` tras el `--`, sin `timeout` ni `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS`, ninguna otra llamada),
    `SalidaTest` (el `RunOutcome` con el código y nada del modo SDK, el 125 como `exit_code`, `status.json` y `progress.log` con
    el inicio y el fin, el aviso antes de abrir Claude, sin terminal, la `SbxError` al lanzar y que se restaure la terminal),
    `ParadaTest` (`request_stop` termina el `sbx exec` y `run()` da `stopped`, la primera petición es la que vale, una parada
    anterior a `run()` no abre Claude, `terminate()` que no basta y se pasa a `kill()`, y que nunca se mata al grupo) y
    `EjecucionTest` (con `Execution` entera: `_new_runner` elige el `TerminalRunner`, la recogida,
    un código de salida que llega a `result.json`, el 125 como `infra_error`, `_on_signal` en fase `RUN`, las métricas en
    `result.json` y el coste en el resumen, un fallo al leerlas que se anota sin cambiar el estado, y que antes de
    recoger se cierra el `claude` que siga vivo y se recoge igual si no se puede).
  - `test_terminal_runner.py`, con OpenCode (su falso hace también de TUI, según la opción `tui`): `OpenCodeOrdenTest` (la
    orden, con el prompt pegado a `--prompt=`), `OpenCodeTerminalTest` (servidor, sesión y TUI; la contraseña no queda en
    ningún fichero ni en la terminal; el `interrupt` al salir; `stop` con `pkill` y, si no basta, matar el `sbx exec` y
    arreglar la terminal; parar el servidor si algo falla), `OpenCodeEjecucionTest` (`Execution` entera) y
    `OpenCodeRecogidaTest` (una sesión, varias con una copia y una compactación, subagentes, sin mensajes, una sesión que
    no se trae, sin la lista y con la API caída).
  - `TerminalTest` de `test_signals.py`: `run --terminal` en un subproceso con un pty de verdad (`pty.openpty`, porque
    `--terminal` exige terminal) y señales de verdad: SIGTERM y SIGINT mandado a mano dan `stopped` y no esperan a lo que dura el `sbx exec`,
    `stop` desde otra terminal lo para, SIGHUP también, y sin prompt no hay `prompt.md` ni prompt en la orden.
  - `test_prepare.py` y `test_cli.py` (`TerminalTest`: el prompt opcional, cada opción incompatible nombrada en el error, sin
    tty, `request.json` con `terminal` y sin `prompt.md`), `test_result.py` (`classify_terminal`: 0, 1, 124 y 125; los campos a
    `null`; `terminal` en `result.json`; el resumen con `Coste: ?`; `MetricasTerminalTest`, con líneas sintéticas: la
    última `cost-state`, varias conversaciones, sin `cost-state` o con mensajes posteriores, y un fichero que no se lee),
    `test_claude_sessions.py` (abajo), `test_artifacts.py` (`TerminalTest`: `completed` con la respuesta final y las
    métricas sin `cost-state` a `null`, y `failed` con el código 1, que recoge igual), `test_registry.py` (la huérfana lleva `terminal`) y
    `test_sbx.py` (`ExecTerminalTest`: `sbx --no-input exec -it -w`, sin tuberías ni sesión nueva).
  - `test_vm.py` (`RemoveSbxHooksTest`): el paso que quita los hooks de sbx ([vm](vm.md#la-vm)) se lanza tras las reglas de
    red, con `python3 -c` y sin shell, antes de la identidad de git y del `CLAUDE.md`, también con `--no-user-config`, y su
    script quita solo `hooks` y `statusLine`.
- `test_project_git.py` (`project_git.py`, la rama y el commit) no usa el sbx falso: usa el **git real del host** con
  repositorios de juguete en una carpeta temporal, con un `HOME` propio, y se salta si no hay git. Cubre un worktree, un
  `HEAD` separado, un repositorio sin commits, una carpeta sin git, que no haya `git` en el `PATH` y que las variables
  `GIT_*` heredadas no cambien de repositorio.
- `test_claude_sessions.py` (`claude_sessions.py`) prueba qué conversaciones hay, cuál es la última (la de la respuesta más
  reciente, no la del `mtime`) y su respuesta final, con conversaciones montadas a mano y con los datos de ejemplo: los
  subagentes, un error de la API que no es una respuesta, líneas que no se entienden y un fichero que no se puede abrir.
- `test_registry.py` prueba `registry.py`: la entrada con el formato del contrato y su nombre (el sha1 de la ruta),
  `busy` con la misma carpeta, la carpeta padre y la hija, dos worktrees hermanos que se dejan, la comparación por
  componentes (`/a/foo` no contiene `/a/foobar`) y las rutas reales, el cerrojo (exclusivo, soltado tras `busy`, tras
  una excepción y tras un Ctrl+C, también cortado justo al escribir la entrada), `set_sandbox` (sin resucitar una
  entrada quitada), las entradas ilegibles que se quitan, las huérfanas (pid muerto, pid reutilizado con otro
  `pid_start`, zombi, sin `pid_start`), `cleanup_orphan` (la VM, el `result.json` y el `status.json`,
  `--output` inexistente, un `result.json` que no se pisa, el borrado
  fallido que deja la entrada para reintentar, un nombre ajeno que no se borra), `cmd_run` (la entrada se quita en
  cualquier estado, con las señales y con una excepción; los errores de uso van antes que `busy`) y **procesos de
  verdad**: cuatro `python -m agent_sandbox run` a la vez en la misma carpeta con un claude falso lento (solo uno
  gana, los demás dan 6 y no crean `--output`), dos worktrees que corren a la vez y un `run` con SIGKILL que deja su
  entrada huérfana.
- `test_reporting.py` prueba `status` en proceso, con entradas y `status.json` escritos por el test y el sbx falso:
  en marcha, esperando (con la pregunta como la enseña `answer`), acabada (con su código), `<dir>` que no es una
  ejecución (2), la huérfana que se limpia antes de enseñarla (también si falla el borrado de su VM), un `result.json`
  que falta o está roto, y `running` sin entrada en el registro.
- `test_stopping.py` prueba `stop`: `<dir>` que no es una ejecución, la que ya había acabado, la que no tiene
  vigilante al que señalar (huérfana, pid reutilizado, vigilante de otra máquina o sin confirmar: no se manda nada y
  se limpia con `stopped`) y el vigilante vivo, con **procesos de verdad** (scripts de python que contestan al
  SIGTERM como se quiera: escriben `result.json`, mueren sin escribirlo o lo ignoran): el SIGTERM va solo a ese pid, se
  espera a `result.json`, y el que no responde recibe un segundo SIGTERM, no se mata y se cierra con `stopped`. Al
  final lanza un `run` real con un claude falso lento y le hace `stop`: el `run` sale con 4, `result.json` dice
  `Parado (SIGTERM).` y no queda VM ni entrada. Los tiempos de `stop` son parámetros para no esperar minutos, y los
  tests ponen un manejador de SIGTERM en el propio proceso por si un vigilante falso fuera este.
- `test_listing.py` prueba `list`: sin ejecuciones, la tabla (columnas alineadas, orden de inicio, hora local con `TZ`
  fijo, `~`), el estado resaltado y la pregunta pendiente de las que esperan, un `status.json` ilegible, las huérfanas
  que se limpian (también si falla el borrado de su VM: se avisa de que se reintentará y su VM no sale como resto), los
  restos (solo `agent-sandbox-*`, nunca `claude-*` ni los de otras herramientas; una entrada con `sandbox: null`; un `run` que arranca o
  acaba mientras se lista no deja falsos restos) y `sbx ls` que falla o no está (aviso y código 0).
- `test_setup.py` prueba [`setup`](setup.md) con los dos falsos, sin terminal por defecto (`interactive=False`) y con un
  `ask` de los tests (`Preguntas`) que apunta lo que se pregunta y contesta lo preparado. Se inyectan el `/dev/kvm` y la
  plataforma. Cubre los requisitos uno a uno (y que se comprueban todos aunque falle uno y que no sigue), el daemon (el
  reinicio con las marcas por stderr o por stdout, y que no se lanza), el secreto `github` (que no se quita solo), el login
  de Claude (sin terminal, con terminal, la carpeta temporal vacía, el sandbox que se queda, `sbx run` que falla pero deja el
  secreto, que se restaure SIGINT, y el «hola»: contesta, lo rechaza, no se sabe, y su sandbox se borra), los proveedores de OpenCode (la lista de servicios de la ayuda y la de respaldo), los
  restos (con y sin terminal, el que deja de serlo tras la pregunta, el login en marcha de otro `setup`, huérfanas del
  registro), la plantilla (falta, ya está, con y sin terminal, fallos de docker y de sbx), el código de salida y las
  preguntas por terminal (`ask_yes_no`). `CheckTest` cubre [`setup --check`](setup.md#setup---check): cada cosa que
  falta da 1 y una sola línea en stderr que la nombra, restos, huérfanas y entradas ilegibles se quedan como estaban y
  nunca se llama a `sbx run`, `secret set`, `secret rm`, `rm`, `docker build` ni a nada que cambie la máquina (salvo el sandbox
  del «hola», que `llamadas()` aparta).
- `test_template.py` prueba `template.py` y el Dockerfile ([la plantilla](plantilla.md)): qué lleva cada herramienta, la caché del tar y la
  construcción entera (construir, guardar, cargar y los fallos de cada paso) con el docker falso. Lo de `setup` está en `test_setup.py`.
- `test_opencode.py` prueba lanzar OpenCode (`opencode.py` y `opencode_runner.py`) con el sbx y el OpenCode falsos: las funciones
  puras (partir `--model`, el cuerpo de la sesión, las órdenes del servidor y de `curl`, leer eventos, la contraseña que no sale
  en los errores), el progreso (las líneas como las de Claude y el origen de un subagente), `prepare` (el modelo tiene que ser
  `proveedor/modelo`), la VM (`sbx create … opencode` y el `CLAUDE.md` al `AGENTS.md`), el arranque (el servidor en primer plano
  con su orden, la sesión con modelo partido y permisos, esperar al servidor, la contraseña rechazada o que no responde, que la
  contraseña no se guarda en ningún fichero, `shutdown`), el fin (un error del modelo, no acabar con un subagente activo, esperar
  al título o rendirse a los `settle_s`, parar y el límite del host con `interrupt`, un servidor que muere o que acaba por su
  `timeout`) y `Execution` de punta a punta.
- `test_opencode_asking.py` prueba las preguntas de OpenCode: `parse_form` y la respuesta por tipo de campo (array en los
  multiselect), el `Asker` con `OpenCodeRunner` (el answerer, un fichero, la terminal, la etiqueta y el texto a la vez), la
  detección (el sondeo cuando se pierde el evento, sin duplicar), una pregunta de un subagente, `wait_expired` como texto libre
  sin cancelar, Ctrl+C y el límite del host esperando, el 409, los fallos al contestar (reintento, solo vale el «decide tú», el
  form cancelado como último recurso) y la API de forms que no existe (`questions_supported: false`).
- `test_opencode_result.py` prueba el estado y el resultado: la clasificación (`completed`, cada tipo de cuota, un 402, un 429
  según su texto, `failed`, `interrupted` sin pedirlo, `timeout`, `stopped`, `infra_error`), `load_conversation` (el export, los
  mensajes si falta, las hijas, ids raros, ficheros rotos), las métricas
  (la suma de la principal y las hijas, los mensajes sin números), la recogida por la API (paginación sin repetir, hijas,
  API que no responde, ids que no valen) y `Execution` entera con el OpenCode falso (los mismos ficheros y campos que con Claude,
  que la conversación no queda en la carpeta de resultados,
  subagentes, cuota, error solo en el `idle`, recogida que falla sin cambiar el estado, una señal que la corta).
- `test_artifacts.py` prueba los campos de git de `result.json` (`git_branch`, `git_commit` y, con `--git rw`,
  `git_commit_end` y `commits`) en una ejecución entera, con el sbx falso y el git real: en cada estado, sin git, con
  `HEAD` separado y que se leen antes de crear la VM; y que, si `result.json` no se puede escribir, `run` sale con 5 y
  borra la VM.
- `test_questions.py` prueba `questions.py` con ficheros de verdad en una carpeta temporal: la numeración (no cuentan
  temporales ni apartados), la validación (la respuesta válida, las que no valen una a una, un temporal a medias que no
  cuenta), publicar sin pisar (ocho hilos a la vez durante 15 rondas, uno solo gana y los demás se enteran de quién; un
  programa externo que publica con un temporal y `os.link`, lo que hace `mv -n`, y `publish_answer` se enteran entre sí), el fichero no válido que se aparta si es viejo y bloquea si es
  reciente, el fallback sin enlaces duros (un `os.link` que falla con `ENOTSUP`) y lo que recibe Claude.
- `test_asking.py` prueba `human.py` (los números, las comas, el texto libre, la etiqueta escrita, volver a preguntar,
  el lector con una tubería) y el `Asker` dentro de un `Runner` real con el claude falso: contesta el `--answerer`
  (scripts de python como orden, con su límite y su grupo de procesos entero muerto), contesta la persona con una
  `FalsaTerminal` (con `read_line(cancel)`), contesta un fichero mientras la «terminal» espera, vence `--wait`, vence el
  límite del host o llega Ctrl+C esperando, varias preguntas a la vez de subagentes, y `run` completo con su
  `result.json`. Hay señales reales (SIGINT y SIGTERM, un fichero que contesta) a un `run` en un
  subproceso. Los tests que construyen un `Runner` le pasan `terminal_input=None` (o una falsa) para no leer nunca
  del teclado de quien los lanza.
- `test_answering.py` prueba `answer`: un `<dir>` que no es una ejecución (código 2), sin pregunta pendiente o ya
  contestada (1), contestar con un número, con texto y con varias preguntas, repetir la respuesta no válida,
  `status.json` desfasado, las carreras (otra vía contesta mientras se escribe o justo antes de publicar, la ejecución
  acaba), Ctrl+C y entrada cerrada sin escribir, y una tubería de verdad como entrada.
- `test_asking.py` también prueba que `close()` espera al hilo de un answerer cuya pregunta ya se contestó (con `--wait`) y que
  tarda en morir (`test_wait_espera_al_hilo_del_answerer_que_tarda_en_morir`, con un answerer que ignora SIGTERM): sin esperar
  a todos los hilos, un `agent-sandbox-answerer-NNN` quedaba vivo y los tests que comprueban que no queda ninguno fallaban solo
  a veces ([quién contesta](contestar.md#parar-mientras-se-espera)).
- No hay prueba automática de la terminal de las preguntas con un pty: los tests usan una terminal falsa y el lector de una
  tubería. Con un pty real se comprobó a mano ([comportamiento](../comportamiento.md#la-terminal-real-un-pty)). El TUI de
  `--terminal` sí tiene prueba con pty, pero de integración (más abajo).
- Su detalle, en `/agent-sandbox/tests/README.md` y en el docstring de `tests/fakes/sbx`.

## El instalador

Los tests de lo que el instalador hace con agent-sandbox están en `/bin/tests/test_agent_kit_install.py`, con los demás del
instalador. No prueban agent-sandbox, solo que queda (o no) instalado, lo que se guarda en el config y cuándo se lanza su `setup`
(`OpcionesTest`). `AplicacionesTest` y `ConfigKitTest` van con el lanzador falso que deja `crear_kit()` y `Base.en_maquina(argv, sistema, maquina)`, que lanza `main()`
como si la máquina fuera otra (Windows, Linux aarch64, Darwin) y sin ningún programa en el PATH
([el instalador](instalador.md#cómo-se-prueba)).

## Datos de ejemplo

`/agent-sandbox/tests/data/` tiene dos conversaciones nativas de Claude (`claude_subagentes` y `claude_error`), con la
forma de lo que se trae de la VM con `--terminal` (`claude-projects/<proyecto>/<session_id>.jsonl` y, en la de
subagentes, `subagents/` con su `.meta.json`). Salen de ejecuciones reales (Claude Code 2.1.346, Haiku), recortadas y
saneadas: ruta `/work/proyecto` y los identificadores de la cuenta a ceros. `claude_subagentes` tiene un subagente
`Explore` en segundo plano; `claude_error`, un modelo que no existe (el mensaje sintético de la API). Los demás casos se
montan al vuelo con líneas sintéticas.

Las de OpenCode (`opencode_*`) tienen la forma de lo que deja `collect_native` en su carpeta temporal
(`opencode-export.json` y `opencode-messages.json`, y los de cada hija): `opencode_herramientas` y
`opencode_subagente_real` salen de ejecuciones reales con `opencode/big-pickle` (OpenCode 2.5.1), saneadas;
`opencode_subagentes`, `opencode_error`, `opencode_cuota` y `opencode_linea_rara` están montadas a mano con esa misma forma
(la cuota, porque no se pudo provocar una real).

`sbx/` tiene salidas de sbx grabadas de verdad, para `test_sbx.py`.

## Integración (`tests/it/`)

Son 34 pruebas con sbx de verdad y Claude Haiku (las de OpenCode, con un modelo gratis): cada prueba con Claude cuesta unos céntimos (las de preguntas, 18-25 s y unos 0,006 USD cada una). Solo corren con
`AGENT_SANDBOX_IT=1`; sin ella se saltan. `tests/it/` no es un paquete, así que el `discover` de `tests/` no la
recorre. `ItCase` (`itsupport.py`) da una carpeta temporal por prueba, `run_agent` (lanza `agent-sandbox.sh
run` de verdad) y un `tearDown` que exige que no quede ningún sandbox de la prueba (los que montan algo de su
carpeta temporal) ni reglas de red suyas. No mira ni borra los de otros, así que se pueden lanzar varias clases a la vez. Cada
prueba trabaja sobre un repositorio de juguete (nunca el kit) y lo comprueba desde el host; casi todas las de `run`
piden al agente un guion de bash que deja su resultado en `probe.txt` o en el repositorio.

- `test_integration.py`: un `run` que crea un fichero y acaba en `completed` con coste y tokens; el repositorio y un
  worktree intactos tras pedir `commit`, `branch`, `switch` y `stash`; que no se pueda escribir en `--output`
  dentro del proyecto; la red (`example.com` 200, `host.docker.internal` y la IP de la LAN no llegan, con un
  servidor HTTP efímero en el host); que no haya `GH_TOKEN`; que se vean los skills del proyecto (un enlace fuera
  de él) y los globales; y que `--timeout 20` con un prompt que duerme acabe en `timeout`.
- `test_integration_phase2.py`: un prompt que cambia un fichero, crea otro y borra un tercero en un repositorio con
  cambios sin commitear, y comprueba que los tres cambios se quedan en el proyecto, que lo que había sin commitear y el
  git siguen igual y que `git_branch` y `git_commit` son los del inicio; y un prompt que lanza un subagente, que se ve en
  `progress.log` con su nombre (`[Explore …]`) y cuyo resultado usa el agente.
- `test_integration_phase3.py`: las preguntas de un `run` real, con un prompt que obliga a usar `AskUserQuestion` con dos
  opciones de nombre inventado (`ZEBRA` y `QUOKKA`, para que el agente no pueda adivinar la elegida sin la
  respuesta). `run` va siempre sin terminal (stdin a `/dev/null`), así que contestan las otras vías. Cuatro casos:
  - **answerer**: un script de prueba que elige la segunda opción. El agente la usa (sale en `final_message`) y quedan
    `001.question.json`, `001.answer.json` con `answerer` y las líneas `? Pregunta 001` y `✓ Respuesta 001 (answerer)` en `progress.log`;
  - **`answer`**: sin answerer, el test espera a `001.question.json` y a `waiting_answer`, y contesta con
    `agent-sandbox.sh answer <dir>` desde otro proceso con la entrada preparada (`2`); después comprueba que `answer`
    sobre la ejecución ya acabada sale con 1 y no escribe nada;
  - **fichero a mano**: un temporal `.001.answer.json.tmp-…` sin `answered_by` y `mv -n` (cuenta como `file`);
  - **`wait_expired`**: con `--wait 5` y nadie que conteste, el agente decide por su cuenta y lo dice; `waiting_ms`
    entre 4000 y 60000.

  Todas comprueban `result.json` (`questions`, `questions_supported`, `waiting_ms` mayor que 0), `status.json` final
  con `pending_question` a `null` y que `questions/` solo tenga la pregunta y la respuesta (ningún temporal).
- `test_integration_phase4.py`: la gestión de ejecuciones con un `run` largo de verdad (un prompt que pide ejecutar
  `python3 -c 'import time; time.sleep(120)'`), lanzado en un proceso hijo, y `agent-sandbox.sh` para las demás
  órdenes. Con un `XDG_STATE_HOME` temporal propio de cada prueba, que **enlaza simbólicamente todo lo que haya en el
  estado real salvo `agent-sandbox`**: sbx guarda su estado (login, plantilla, sandboxes) en `$XDG_STATE_HOME/sandboxes`
  ([comportamiento](../comportamiento.md#el-estado-de-sbx)) y con uno vacío dejaría de ver todo, pero el registro
  tiene que ser nuevo. Dos casos:
  - **ejecución en marcha**: cuando está `running` con su VM y el agente ya lanzando el `sleep`, `list` la enseña,
    `status` da 0 y `running`, un segundo `run` en el mismo proyecto da 6 sin crear su `--output`, y `stop` la para
    (`stopped`, el hijo sale con 4, no queda sandbox ni entrada); después `list` no enseña nada, `status` da 4 y otro
    `stop` da 0;
  - **vigilante muerto**: SIGKILL solo al vigilante (su pid) y `list` detecta la huérfana, borra su sandbox, deja
    `infra_error` con el pid en `error` y quita la entrada; un `status` posterior da 5. El lanzador sale con 137.

  El `tearDown` exige que no quede ningún sandbox de la prueba, ninguna entrada en el registro ni
  procesos con la carpeta de la prueba (los mata si quedan). Las pruebas esperan a que el agente haya lanzado el
  `sleep` antes de parar: parar una VM que aún se está montando deja una regla de red fantasma
  ([comportamiento](../comportamiento.md#la-regla-fantasma-de-un-sandbox-borrado-al-arrancar)).
- `test_integration_phase5.py`: `run --agent opencode` con sbx de verdad y un modelo gratis (`opencode/big-pickle`, o el de
  `AGENT_SANDBOX_IT_OPENCODE_MODEL`, con la forma `proveedor/modelo`): no cuestan nada, pero cada prueba tarda 1-3 minutos. Con el
  login de sbx solo van los modelos gratis `opencode/*`, y si el modelo dice que no tiene cuota (`quota_exhausted`), la prueba se
  salta en vez de fallar. Los prompts piden usar las herramientas de OpenCode por su nombre (`write`, `shell`, `question`). Cinco
  casos:
  - un `run` que crea un fichero: `completed`, el fichero en el proyecto, `write` en `progress.log`, y `agent_version`, `session_id`,
    `tokens` y `models_used` rellenos;
  - un `run` que obliga a preguntar, contestado con un `--answerer` (las dos opciones inventadas de `test_integration_phase3.py`): el agente usa la
    respuesta y quedan los ficheros de `questions/` y las líneas de la pregunta y la respuesta en `progress.log`;
  - git de solo lectura y sin `GH_TOKEN` (como en `test_integration.py`);
  - la red de siempre (internet sí, el host y la LAN no);
  - `stop` sobre un `run` en marcha: `stopped`, sin sandbox ni entrada en el registro.

  **Sin cubrir en integración con OpenCode:** los subagentes, una cuota real, `questions_supported: false`, un worktree y `--wait`
  (los subagentes, la cuota, `questions_supported: false` y `--wait` están en los unitarios, con el OpenCode falso; el worktree,
  solo con Claude). Con un pty se comprobó a mano una pregunta contestada en la terminal.
- `test_integration_terminal.py`: [`run --terminal`](terminal.md) con los TUI de Claude (Haiku) y de OpenCode
  (`opencode/big-pickle`, gratis) de verdad y una VM de verdad (cada prueba, 1-3 minutos, y las de Claude unos céntimos; el
  TUI tarda unos 10 s en arrancar). `--terminal` exige una terminal, así que
  el `agent-sandbox.sh run` se lanza en un pty de Python (`TuiSession`: `pty.openpty`, `TIOCSCTTY` en el hijo,
  `TERM=xterm-256color`, `TIOCSWINSZ` para el tamaño y un redimensionado a mitad; teclear es escribir en el maestro). La
  salida del TUI se repinta, así que se busca en el buffer acumulado y sin secuencias de escape, y una respuesta se reconoce
  por su marca (`●`/`⏺`) más la palabra, para no confundirla con el eco. Dos casos con Claude:
  - con `--prompt "Responde solo: HOLA"`: espera `HOLA`, teclea `Ahora responde solo: ADIOS` y Intro, espera `ADIOS`, teclea
    `/exit` y Intro, y comprueba código 0, `result.json` con `completed` y `terminal: true`, las métricas
    (`session_id`, `final_message`, `turns`, tokens, `cost_usd` y el modelo), que no sale `hook failed` y que no queda la VM (el `tearDown` de `ItCase`);
  - sin `--prompt`: sale con doble Ctrl+C (`\x03` dos veces con 0,3 s entre ellas) y comprueba que no hay `prompt.md` y que el
    estado es `completed`, sin respuesta final ni gasto.

  Y dos con OpenCode (`OpenCodeTerminalTest`), que esperan al fichero que se le pide crear y a una palabra pedida en
  mayúsculas y escrita en minúsculas en el mensaje (así no la casa el eco):
  - con prompt, un segundo mensaje tecleado que cambia un fichero y `/exit`: `completed`, los dos cambios en el
    proyecto, la respuesta final del segundo mensaje, los tokens, coste 0 y el modelo pedido;
  - `agent-sandbox.sh stop` desde otro proceso: `stopped`, el lanzador sale con 4 y se recogen igual la
    respuesta final y los tokens.

  Varias conversaciones (`/clear`) no tienen prueba de integración: están en los unitarios.
- `test_integration_phase6.py`: [`exec`](exec.md) y las opciones de `run` para quien lo lanza desde un programa
  (unos 3 minutos). `exec` no usa Claude y no cuesta nada: una orden que acaba con 0, otra con 3 y otra que pasa
  `--timeout`, con su salida en `exec.log`. Con Haiku, `--git rw` sobre un worktree con la identidad de `GIT_AUTHOR_*`,
  `--no-user-config --skills`, `--mount` (se lee y no se escribe), `--no-ask` y `--json-schema`. `ThenPromptTest` lanza `--then-prompt`: el segundo lee lo
  que el primero dejó en `/tmp` de la VM, no conoce la palabra que se le dijo al primero, ve `AGENT_KIT_SITIO` y cada uno trae
  su gasto. Lo que dan está en
  [comportamiento](../comportamiento.md#las-opciones-para-quien-lo-lanza-desde-un-programa).
