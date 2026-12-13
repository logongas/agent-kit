---
description: Fase 1 - el instalador del kit pasa a bin/lib/ y sus tests a bin/tests/, entra bin/agent-kit-install.cmd, se quita el .ps1 y escribir_cmd acepta varias marcas.
---

# Fase 1 · bin/ del kit

Deja `bin/` con la estructura nueva: en la raíz, `agent-kit-install.sh` y `agent-kit-install.cmd`;
en `lib/`, el instalador; en `tests/`, sus tests. El `.ps1` desaparece. Las instalaciones de
Windows que ya existen se arreglan solas al relanzar el instalador.

- [✅] Mover `bin/agent-kit-install.py` a `bin/lib/agent-kit-install.py` y
  `bin/test_agent_kit_install.py` a `bin/tests/test_agent_kit_install.py`, con `git mv`. En el
  instalador, `KIT` (l. 66, `Path(__file__).resolve().parent.parent`) pasa a subir un nivel más
  (`parents[2]`).
  - Cambiar `bin/agent-kit-install.sh` para que lance `<su carpeta real>/lib/agent-kit-install.py`.
    Sigue usando `readlink -f "${BASH_SOURCE[0]}"`.
  - En los tests:
    - `INSTALADOR` (l. 27) pasa a ser `parent.parent / "lib" / "agent-kit-install.py"`.
    - El kit falso copia el instalador a `kit/bin/lib/agent-kit-install.py` (l. 101) y lo lanza
      e importa desde ahí (l. 132 y 144).
    - Todo lo que en el kit falso dependa de esa ruta.
  - Hecho cuando `python3 -m unittest discover -s bin/tests` pasa y
    `bin/agent-kit-install.sh --help` funciona, también lanzado desde un enlace.
- [✅] Crear `bin/agent-kit-install.cmd`, con CRLF (añadir a `.gitattributes`
  `*.cmd text eol=crlf`, que va después de la regla general de LF).
  - Qué hace:
    - Busca el primero de `python3`, `python` y `py` que arranque y sea 3.8 o posterior:
      `%%P -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>&1`. Así se evita el
      falso `python3` de la Microsoft Store.
    - Lanza `"%~dp0lib\agent-kit-install.py" %*` con `setlocal`, y sale con su código.
    - Si no encuentra python, escribe por stderr
      `Falta python 3.8 o posterior (se ha probado python3, python y py)` y sale con 1.
  - Comprobar que `--grupos ""` llega a python como argumento vacío (con `%*` llega `""`, que
    python lee como cadena vacía).
  - Borrar `bin/agent-kit-install.ps1` con `git rm`.
  - Hecho cuando el `.cmd` existe con CRLF y ya no queda el `.ps1`. Si no hay Windows a mano,
    basta con revisar la sintaxis.
- [✅] Hacer que `escribir_cmd(dest, lineas, marca)` acepte una marca o una lista de marcas: rehace
  el `.cmd` si contiene cualquiera de ellas.
  - `cmd_instalador()` pasa a dar `["@echo off", '"%s" %%*' % ruta_cmd("bin", "agent-kit-install.cmd")]`.
  - `instalar_comando_propio_windows()` (l. 917-921) llama a `escribir_cmd` con las marcas
    `["agent-kit-install.ps1", "bin\\agent-kit-install.cmd"]`. Así el `.cmd` antiguo, que llama al
    `.ps1`, se reconoce y se rehace.
  - Quitar del instalador cualquier otra mención al `.ps1` (comentarios, mensajes y
    `comprobar_windows`, si lo nombra).
  - Ajustar y añadir los tests:
    - un `.cmd` antiguo con `agent-kit-install.ps1` se rehace con el contenido nuevo;
    - uno ajeno sin ninguna de las marcas se respeta y se avisa;
    - el contenido nuevo es el de arriba.
  - Hecho cuando esos tests pasan.
- [✅] Actualizar la documentación de esta fase:
  - En `AGENTS.md`:
    - El árbol de «Estructura» de `bin/`.
    - La sección «Windows», donde la instalación pasa a ser
      `<kit>\bin\agent-kit-install.cmd --solo-global`, y desaparecen el `.ps1` y la frase de que
      `agent-kit-install.ps1` busca python.
    - La sección «Uso».
    - En «Decisiones», reescribir «El instalador es Python» y añadir «En cada herramienta, la raíz
      solo dice qué se lanza: la implementación va en `lib/`», con los textos del apartado
      «Documentación» de `tareas.md`.
  - En `INSTALACION.md`: lo mismo de Windows y del `.ps1`, y las rutas de `bin/`.
  - La frase de `bin/` de `agents_wiki/index.md`.
  - En los tres, la orden de los tests del instalador (`python3 -m unittest discover -s bin/tests`).
  - Hecho cuando
    `grep -rn "agent-kit-install.ps1\|bin/agent-kit-install.py\|bin/test_agent_kit_install" --exclude-dir=agents_plans --exclude-dir=node_modules .`
    no da nada fuera de `.git`.
- [✅] Comprobar que todo funciona:
  - Pasan `python3 -m unittest discover -s bin/tests`,
    `python3 -m unittest discover -s agent-progress/tests`,
    `python3 -m unittest discover -s github/tests` y
    `python3 -m unittest discover -s agent-sandbox/tests`.
  - En una copia del kit hecha en una carpeta temporal, `bin/agent-kit-install.sh --solo-global`
    acaba bien con `HOME` apuntando a otra carpeta temporal, sin tocar el `HOME` real.
  - `git status` solo enseña los cambios de esta fase.
