---
description: Fase 4 - agent-sandbox con agent-sandbox.sh en la raíz, tests/ al lado y agent_sandbox/ y template/ en lib/; el instalador apunta a la ruta nueva.
---

# Fase 4 · agent-sandbox

Deja `agent-sandbox/` con la estructura nueva:
- en la raíz, `agent-sandbox.sh`, `README.md` y `tests/`;
- en `lib/`, `agent_sandbox/` y `template/`.

- [✅] Mover con `git mv`:
  - `agent-sandbox/bin/agent-sandbox.sh` a `agent-sandbox/agent-sandbox.sh` (y quitar `bin/`).
  - `agent-sandbox/agent_sandbox/` y `agent-sandbox/template/` a `agent-sandbox/lib/`.
  - En el lanzador:
    - `raiz` pasa a ser `$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")`;
    - `PYTHONPATH` pasa a ser `$raiz/lib`.
  - `agent_sandbox/template.py:48-50` busca `template/` al lado del paquete: comprobar que da
    `lib/template`.
  - En los tests:
    - `tests/_path.py:10` mete `<agent-sandbox>/lib` en `sys.path`.
    - `tests/test_cli.py:12`: `LANZADOR` es `<agent-sandbox>/agent-sandbox.sh`.
    - `tests/it/_itpath.py`: revisar `RAIZ`, `KIT` y el `sys.path`.
    - Los tests que lanzan `python -m agent_sandbox` como subproceso pasan
      `PYTHONPATH=<agent-sandbox>/lib`.
  - Hecho cuando `python3 -m unittest discover -s agent-sandbox/tests` pasa y
    `agent-sandbox/agent-sandbox.sh --help` funciona, también desde un enlace.
- [✅] Cambiar el instalador (`bin/lib/agent-kit-install.py`): en `instalar_agent_sandbox`
  (l. 572), el lanzador es `KIT/"agent-sandbox"/LANZADOR_AGENT_SANDBOX`.
  - En `bin/tests/test_agent_kit_install.py`:
    - el kit falso (l. 108-111) usa `agent-sandbox/agent-sandbox.sh`;
    - se actualizan los `assertEnlace`.
  - Añadir un test: un enlace antiguo y roto a `kit/agent-sandbox/bin/agent-sandbox.sh` se
    reconoce como instalado y se rehace hacia el nuevo, sin `--con-agent-sandbox`.
  - Hecho cuando `python3 -m unittest discover -s bin/tests` pasa.
- [✅] Actualizar la documentación de esta fase:
  - `agent-sandbox/README.md` y `agent-sandbox/tests/README.md`, con las órdenes de tests
    unitarios y de `tests/it`.
  - `agents_wiki/agent-sandbox/**`: `agent-sandbox/agent_sandbox/…` pasa a
    `agent-sandbox/lib/agent_sandbox/…`, `template/` a `lib/template/` y `bin/agent-sandbox.sh` a
    `agent-sandbox.sh`, también en `implementacion/instalador.md`.
  - La viñeta de agent-sandbox en `AGENTS.md`, y `AGENT-SANDBOX.md`.
  - Hecho cuando
    `grep -rn "agent-sandbox/bin\|agent-sandbox/agent_sandbox\|agent-sandbox/template" --exclude-dir=agents_plans .`
    no da nada.
- [✅] Comprobar que todo funciona:
  - Pasan `python3 -m unittest discover -s bin/tests` y
    `python3 -m unittest discover -s agent-sandbox/tests`.
  - `agent-sandbox/agent-sandbox.sh --help` funciona.
  - En una copia temporal del kit, con `HOME` temporal y un enlace antiguo
    `~/.local/bin/agent-sandbox.sh` a `<kit>/agent-sandbox/bin/agent-sandbox.sh`,
    `bin/agent-kit-install.sh --solo-global` lo deja apuntando a
    `<kit>/agent-sandbox/agent-sandbox.sh`. Si la máquina no tiene sbx o KVM, basta con que avise.
