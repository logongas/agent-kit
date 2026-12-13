---
description: Fase 2 - agent-progress con agent-progress.sh y agent-progress.cmd en la raíz, tests/ y example/ al lado y la implementación en lib/; el instalador enlaza agent-progress.sh y quita el enlace antiguo, y los skills lanzan agent-progress.sh.
---

# Fase 2 · agent-progress

Deja `agent-progress/` con la estructura nueva:
- en la raíz, `agent-progress.sh`, `agent-progress.cmd`, `README.md`, `AGENTS.md`, `tests/` y
  `example/`;
- en `lib/`, `progreso.py`, `ventana.py`, `extraer.py`, `pintar.py`, `agente.py`,
  `requirements.txt` y `screenshot.png`.

El comando pasa a llamarse `agent-progress.sh` en Linux y Git Bash. En Windows sigue siendo
`agent-progress.cmd`. El instalador lo enlaza con el nombre nuevo, quita el enlace antiguo y
rehace el `.cmd` ya instalado. Los skills lanzan `agent-progress.sh`.

- [✅] Mover con `git mv`:
  - `agent-progress/bin/agent-progress` a `agent-progress/agent-progress.sh` (y quitar `bin/`).
  - Los cinco `.py`, `requirements.txt` y `screenshot.png` a `agent-progress/lib/`.

  `tests/` y `example/` se quedan donde están.
  - En el lanzador:
    - `APP` pasa a ser `$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib`;
    - el comentario de cabecera dice el nombre nuevo
      (`agent-progress.sh [--refresco SEGUNDOS] … <plan>/tareas.md`);
    - los mensajes que digan «lanza agent-kit-install.sh» se quedan.
  - En `lib/progreso.py`, revisar el texto de uso de `argparse` (`prog`): si nombra el comando,
    pasa a `agent-progress.sh`. Los prefijos de error `agent-progress:` y el título de la ventana
    (`ventana.py:21`) se quedan como están, porque nombran la app y no el comando.
  - En `tests/test_extraer.py` y `tests/test_ventana.py`: el `sys.path` apunta a
    `<agent-progress>/lib` y `EXAMPLE` sigue en `<agent-progress>/example/tareas.md`.
  - Hecho cuando `python3 -m unittest discover -s agent-progress/tests` pasa y
    `agent-progress/agent-progress.sh --help` funciona.
- [✅] Crear `agent-progress/agent-progress.cmd` (CRLF, por la regla de `.gitattributes` de la
  fase 1). Hace lo mismo que hoy `cmd_agent_progress()` del instalador:
  - El venv es `%XDG_DATA_HOME%\agent-progress\venv` si `XDG_DATA_HOME` está definida y, si no,
    `%USERPROFILE%\.local\share\agent-progress\venv`. Es la misma ruta que
    `ruta_venv_agent_progress()`.
  - Usa su `Scripts\python.exe` si existe. Si no, el primero de `python3`, `python` y `py` que
    importe `rich`. Si no hay ninguno, `agent-progress: falta Rich: lanza agent-kit-install` por
    stderr y sale con 1.
  - Lanza `-B "%~dp0lib\progreso.py" %*`.
  - Hecho cuando existe con CRLF y la sintaxis está revisada.
- [✅] Cambiar el instalador (`bin/lib/agent-kit-install.py`):
  - Una función nueva, `quitar_enlace_antiguo(nombre, nuevo)`: si `~/.local/bin/<nombre>` es un
    enlace que apunta al kit (con `en_kit`, que vale también para enlaces rotos), lo borra y dice
    `  - <nombre> (ahora <nuevo>)`. Si no es un enlace o apunta fuera del kit, no lo toca. La fase
    5 la usará también.
  - `instalar_agent_progress`:
    - el lanzador es `KIT/"agent-progress"/"agent-progress.sh"`;
    - lo enlaza como `agent-progress.sh`;
    - llama a `quitar_enlace_antiguo("agent-progress", "agent-progress.sh")`.
  - `preparar_venv_agent_progress`: `KIT/"agent-progress"/"lib"/"requirements.txt"`.
  - `cmd_agent_progress()` pasa a dar `["@echo off", '"%s" %%*' % ruta_cmd("agent-progress", "agent-progress.cmd")]`.
    `escribir_cmd` se llama con las marcas
    `["agent-progress\\progreso.py", "agent-progress\\agent-progress.cmd"]`, para rehacer el
    `.cmd` antiguo. En `~/.local/bin` sigue llamándose `agent-progress.cmd`.
  - Actualizar los docstrings.
  - En `bin/tests/test_agent_kit_install.py`:
    - el kit falso (l. 1302-1304 y siguientes) usa `agent-progress/agent-progress.sh` y
      `agent-progress/lib/requirements.txt`;
    - se actualizan los `assertEnlace` (ahora `~/.local/bin/agent-progress.sh`) y las pruebas
      del `.cmd` (l. 1355-1456 y 1683-1725).
  - Tests nuevos:
    - un enlace antiguo `~/.local/bin/agent-progress`, roto, a
      `kit/agent-progress/bin/agent-progress` se borra y queda `agent-progress.sh` hacia el nuevo;
    - un `~/.local/bin/agent-progress` que es un fichero real, o un enlace fuera del kit, se
      respeta.
  - Hecho cuando `python3 -m unittest discover -s bin/tests` pasa.
- [✅] Cambiar los skills que lanzan el comando:
  - `skills/global/do-agent-progress/SKILL.md` (l. 9 y 32, y cualquier otra orden): la orden es
    `agent-progress.sh <ruta/tareas.md>`. La `description` y el título siguen hablando de la app
    agent-progress.
  - `skills/global/do-plan-aplicar/SKILL.md` (l. 172-175): revisar si nombra el comando. Si es
    así, pasa a `agent-progress.sh`; el nombre de la app se queda.
  - Hecho cuando
    `grep -rnE "(^|[^-/.\w])agent-progress( |\`|$)" skills .claude` solo da menciones a la app o
    al skill, no a la orden.
- [✅] Actualizar la documentación de esta fase:
  - En `agent-progress/README.md` y `agent-progress/AGENTS.md`:
    - el comando `agent-progress.sh` en la raíz y el `.cmd` del repositorio;
    - las órdenes `python3 lib/progreso.py …`, `lib/extraer.py` y `lib/pintar.py`;
    - la imagen `lib/screenshot.png`;
    - la estructura de la carpeta.
  - `agents_wiki/agent-progress/{ADR,arquitectura,pruebas}.md`.
  - En `AGENTS.md` (viñeta de agent-progress y sección «Windows»: `agent-progress.cmd` y el
    enlace `agent-progress.sh` para Git Bash) e `INSTALACION.md`, lo mismo.
  - `README.md`, si nombra la orden.
  - Hecho cuando
    `grep -rn "agent-progress/bin\|agent-progress/requirements\|agent-progress/progreso\|agent-progress\\\\progreso" --exclude-dir=agents_plans --exclude-dir=node_modules .`
    no da nada que hable del código actual, y la orden aparece siempre como `agent-progress.sh`
    (o `agent-progress.cmd` en Windows).
- [✅] Comprobar que todo funciona:
  - Pasan `python3 -m unittest discover -s bin/tests` y
    `python3 -m unittest discover -s agent-progress/tests`.
  - `agent-progress/agent-progress.sh --en-esta-terminal agent-progress/example/tareas.md` pinta
    las barras (cortarlo con Ctrl+C).
  - En una copia temporal del kit, con `HOME` temporal y un enlace antiguo
    `~/.local/bin/agent-progress` a `<kit>/agent-progress/bin/agent-progress`,
    `bin/agent-kit-install.sh --solo-global` hace dos cosas:
    - deja `~/.local/bin/agent-progress.sh` apuntando a `<kit>/agent-progress/agent-progress.sh`;
    - quita el enlace antiguo.
