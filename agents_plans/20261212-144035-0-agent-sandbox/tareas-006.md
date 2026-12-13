---
description: setup completo (requisitos, secreto github, login de Claude, proveedores de OpenCode, restos de sandboxes, plantilla), --con-agent-sandbox en el instalador (solo Linux x86_64, sin guardarlo en agents.config.json) y la documentación de uso.
---

# Fase 6 · setup, instalador y documentación

Al acabar, `agent-kit-install.sh --con-agent-sandbox` deja la orden
`agent-sandbox.sh` en `~/.local/bin`, y `agent-sandbox.sh setup` prepara la
máquina entera. Además, `AGENT-SANDBOX.md`, `AGENTS.md` e `INSTALACION.md`
explican cómo se usa.

Lee antes [tareas.md](tareas.md) (decisiones sobre `setup`, el instalador y
los códigos) y, del instalador, los puntos de «Lo que ya hay en el kit». Las
dudas menores se deciden sin parar y se anotan.

- [✅] **`setup` completo.** Sobre el de la fase 1, en este orden, cada paso
  con una línea ✓/✗ y lo que hay que hacer si falla:
  1. Requisitos: Linux x86_64, `/dev/kvm` con lectura y escritura, `docker`
     sin sudo, `sbx` (con su versión) y `git`.
  2. Daemon de sbx: si pide reinicio, lo dice y da la orden (`sbx daemon
     restart`), sin lanzarla.
  3. Secreto `github` en sbx: si está, avisa de que `run` no funcionará y
     cómo quitarlo.
  4. Login de Claude: si falta el secreto `anthropic` y hay terminal, explica
     y lanza `sbx run claude --name agent-sandbox-login --rm` sobre una
     carpeta temporal vacía (para hacer `/login` y salir). Después vuelve a
     comprobarlo.
  5. OpenCode: enseña qué secretos de proveedor tiene sbx, la orden `sbx
     secret set <proveedor>` para añadir uno (con la lista de servicios de
     sbx) y que los modelos `opencode/*` gratis no necesitan nada.
  6. Restos: sandboxes `agent-sandbox-*` que no están en el registro. Con
     terminal, pregunta y los borra; sin terminal, los lista.
  7. La plantilla: la construye si falta o, con terminal, pregunta si la
     reconstruye para tener las últimas versiones.

  Sale con 0 si al final todo está listo y con 1 si falta algo. Tests
  unitarios con sbx y docker falsos.

- [✅] **Instalador: `--con-agent-sandbox`** (`bin/agent-kit-install.py`).
  - `"agent-sandbox"` en `APLICACIONES`.
  - Una función `agent_sandbox_admitida()` (Linux x86_64 y no Windows), como
    `factory_admitida()`, con su aviso.
  - `instalar_agent_sandbox()`:
    - `info("agent-sandbox")`;
    - `enlazar_lanzador("agent-sandbox.sh", KIT/"agent-sandbox"/"bin"/"agent-sandbox.sh", "")`;
    - avisos de requisitos que falten (`/dev/kvm`, docker, sbx, python 3.10+)
      y de que hay que lanzar `agent-sandbox.sh setup`.
  - La opción `--con-agent-sandbox` en `crear_parser()`.
  - En `resolver_aplicaciones()`:
    - se instala si se pide con `--con-agent-sandbox`, si viene en el config
      o si ya está instalada (lanzador que apunta al kit, por eso se actualiza
      sola también con `--solo-global` y el hook `post-merge`);
    - **nunca se guarda en el config**: si venía en `aplicaciones`, se avisa
      de que es de la máquina y se quita;
    - en una máquina no admitida, se avisa y no se instala (y se quita del
      config si venía).
  - `instalar_aplicaciones()` la llama.
  - La cabecera del fichero y la ayuda de `--solo-global`, al día.
  - Tests en `bin/test_agent_kit_install.py`:
    - el lanzador falso en `crear_kit()`;
    - `--con-agent-sandbox` lo enlaza y no lo guarda en el config;
    - ya instalado, se actualiza sin `--con`;
    - en el config, se instala y se quita del config;
    - en una máquina no admitida (Windows, Linux aarch64, Darwin), no se
      instala;
    - en `test_sin_con_no_se_instalan_las_aplicaciones` no aparece;
    - `test_opcion_desconocida_da_error` con la ayuda nueva.

- [✅] **Documentación de uso.**
  - **Nuevo `AGENT-SANDBOX.md`** en la raíz, para quien usa el kit, con el
    estilo de `HUMAN-MARKDOWN.md` y `SOFTWARE-FACTORY.md`:
    - qué es;
    - requisitos, instalación y `setup`;
    - las órdenes con ejemplos;
    - la carpeta de resultados, enlazando a `agents_wiki/agent-sandbox/contrato.md`;
    - las preguntas;
    - qué protege la VM y qué no (revisar `changes.patch`);
    - credenciales.
  - **`AGENTS.md`**:
    - `agent-sandbox/` y `AGENT-SANDBOX.md` en «Estructura»;
    - un punto «agent-sandbox» en la lista, como los de human-markdown y la
      Software Factory: solo con `--con-agent-sandbox`, se actualiza solo, no
      va en el config;
    - `--con-agent-sandbox` en «Uso»;
    - que no funciona en Windows.
  - **`INSTALACION.md`**: lo mismo donde habla de las aplicaciones y las
    opciones `--con-*`.

- [✅] **Comprobar que todo funciona.**
  - `python3 -m unittest bin/test_agent_kit_install.py`,
    `python3 -m unittest discover -s agent-sandbox/tests` y
    `AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it`
    pasan.
  - A mano:
    - `agent-kit-install.sh --solo-global --con-agent-sandbox`;
    - `which agent-sandbox.sh` apunta al kit;
    - `agent-sandbox.sh setup` sale con 0;
    - desde otro proyecto, `agent-sandbox.sh run --output /tmp/as-final --prompt "…"`
      funciona;
    - `agent-kit-install.sh --solo-global` (sin `--con`) lo mantiene;
    - el `agents.config.json` del proyecto no tiene `agent-sandbox`.
