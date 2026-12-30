# agent-progress

Una aplicación para la terminal que sirve para seguir cómo va un agente de IA
mientras ejecuta un plan con fases y tareas.

Muestra una barra de progreso del plan completo y otra de cada fase, con las
tareas hechas, las fallidas y la que toca ahora. Se actualiza sola, así que se
puede dejar abierta mientras el agente trabaja.

## Cómo se usa

Con el comando `agent-progress.sh` (en PowerShell y cmd, `agent-progress.cmd`, que se lanza escribiendo
`agent-progress`), que deja `agent-kit-install.sh` (siempre, también con `--solo-global`).
Se le pasa el fichero principal de tareas del plan:

```bash
agent-progress.sh ruta/del/plan/tareas.md
```

Abre siempre una ventana de terminal nueva y vuelve en cuanto la app ha arrancado en ella.
Si las fases están en otros ficheros enlazados desde ese (`tareas-001.md`,
`tareas-002.md`...), cada una sale con su propia barra. Solo se siguen los enlaces a ficheros de su carpeta y
subcarpetas, y no los de su `sources` (el plan del que parte): una referencia a otro plan no suma sus tareas.

Abajo enseña la fecha y hora en que se lanzó (el inicio del plan), cuánto
lleva y, al terminar, la fecha y hora del fin y la duración total, para saber
de un vistazo cuándo acabó.

Opciones:

- `--refresco SEGUNDOS`: por defecto se actualiza cada 10 segundos.
- `--panel ID`: panel de herdr del agente (ver abajo).
- `--en-esta-terminal`: la ejecuta en la terminal actual en vez de abrir una ventana (es lo que ejecuta la
  ventana nueva, y lo que se hace solo sin entorno gráfico). Sin entorno gráfico ni terminal, da un error con
  la orden para lanzarlo a mano.

Se sale con `q`.

## Cómo está hecha

En la raíz de la carpeta solo están los comandos, `README.md`, `AGENTS.md`, `tests/` y `example/`; la
implementación va en `lib/`.

- `agent-progress.sh` (bash, Linux y Git Bash) y `agent-progress.cmd` (Windows): solo eligen python (el venv,
  o uno del sistema con Rich) y ejecutan `lib/progreso.py`; nunca instalan nada.
- `lib/progreso.py`: el punto de entrada. `lib/ventana.py` abre la ventana nueva (Linux: `x-terminal-emulator`;
  Windows: `wt.exe` o una consola nueva) y comprueba que la app arranca; su `abrir_orden` la usa también
  `skills/global/do-plan-aplicar/sandbox.py` para su ventana. `lib/extraer.py` lee los checks,
  `lib/pintar.py` los pinta con Rich y `lib/agente.py` pregunta a herdr. Rich está en `lib/requirements.txt`.
- El instalador deja el enlace `~/.local/bin/agent-progress.sh` (en Windows, además un `agent-progress.cmd`
  que llama al de esta carpeta) y crea el venv con Rich
  (`${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv`) solo si falta o está roto.
- Necesita Python 3.8 o posterior. Rich lo usan `progreso.py` y `pintar.py`;
  `ventana.py` y `extraer.py` solo usan la biblioteca estándar.
- Tests: `python3 -m unittest discover -s agent-progress/tests`. Plan de prueba en `example/`.

## Si el agente se está ejecutando en herdr

Dentro de herdr toma solo el panel de la variable `HERDR_PANE_ID`; también se le puede pasar a mano
con `--panel`:

```bash
agent-progress.sh --panel wZ:p1 ruta/del/plan/tareas.md
```

Así, junto al progreso, se avisa de cuándo hay que ir a mirar al agente:

- **En rojo**: el agente está bloqueado y necesita tu atención.
- **En amarillo**: el agente está parado y todavía quedan tareas.

El id se ve con `herdr agent list`, o en la variable `HERDR_PANE_ID` dentro del
propio panel.

Más detalles en [README.md](README.md).
