---
description: Fase 2 - agent-sandbox.sh sin orden run ni carpeta de resultados abre Claude u OpenCode en la terminal, dentro de la VM.
---

# Fase 2 · agent-sandbox en la terminal

Al acabar, `agent-sandbox.sh ["mensaje"]` abre el TUI de Claude o de OpenCode en una VM nueva y la borra al salir. El código del modo antiguo puede seguir en el repositorio sin usarse: lo quita la fase 3.

- [ ] Medir el TUI de OpenCode en la VM
  Con una VM de sbx sobre una copia del proyecto en `mktemp -d` (sbx monta el proyecto en vivo), ver cómo se abre el TUI de OpenCode con `sbx exec -it`: si `--auto` y `OPENCODE_CONFIG_CONTENT` con los permisos en `allow` evitan que pida permiso, si el modelo se da con la clave `model` de esa configuración, cómo entra `--prompt`, si hace falta `--standalone`, cómo se sale y con qué código, y si deja bien la terminal. Usar un modelo gratis `opencode/*`. Ver también si un mensaje que empieza por `-` lo toma por opción `claude` u `opencode`. Borrar la VM y la copia. Anotar lo medido en `agents_wiki/agent-sandbox/comportamiento.md`: lo usan las tareas siguientes.
- [ ] Abrir también OpenCode en la terminal
  Generalizar `terminal_runner.py` (`build_argv`) para los dos agentes con lo medido en la tarea anterior, sin cambiar la gestión de señales, `termios` ni la parada, que valen para los dos. Con OpenCode, `--model` sigue siendo `proveedor/modelo`. Tests en `test_terminal_runner.py` con el sbx falso.
- [ ] Ejecutar sin carpeta de resultados
  Que `prepare.py`, `execution.py` y `registry.py` trabajen sin `--output`: no se escribe ningún fichero de resultados, no se hace la foto del proyecto ni se recoge la conversación. El registro de ejecuciones guarda lo necesario para `list`, `stop`, `busy` y las huérfanas (proyecto, agente, VM, vigilante y hora), sin referencia a una carpeta. Se mantienen: una ejecución por proyecto, el borrado de la VM pase lo que pase, la detección de huérfanas, las protecciones de `--git ro|rw`, la red y que no entre ningún token. Al acabar se enseña una línea con el motivo; el código de salida es 0 si el agente acaba con 0, 1 si acaba con otro, 2 si el uso es incorrecto, 4 si se para, 5 si falla la infraestructura y 6 si el proyecto está ocupado.
- [ ] Cambiar los argumentos de la orden
  En `cli.py`: `agent-sandbox.sh [--agent claude|opencode] [--model <m>] [--project <dir>] [--git ro|rw] ["<mensaje>"]`, y las órdenes `list`, `stop [<proyecto>]` (sin él, el proyecto actual) y `setup [--check]`. Desaparecen `run`, `exec`, `answer`, `status` y todas las demás opciones. Un único argumento que sea `list`, `stop` o `setup` es la orden, y `--` delante obliga a tomarlo como mensaje; se dice en la ayuda. Más de un argumento suelto es un error que recuerda poner el mensaje entre comillas. Con `run`, `exec`, `answer` o `status` como primer argumento, un error dice cómo se hace ahora. Sin terminal en la entrada o la salida, error de uso. Tests en `test_cli.py`, `test_listing.py` y `test_stopping.py`.
- [ ] Comprobar que todo funciona
  Pasar los tests de `agent-sandbox/tests`, adaptando o quitando los que prueben la forma antigua de la orden. Añadir pruebas de integración de los dos TUI con un pty (a partir de `tests/it/test_integration_terminal.py`) y pasarlas con `AGENT_SANDBOX_IT=1`. A mano, con un pty: abrir y cerrar cada agente, `list` y `stop` desde otra terminal, y `sbx ls` sin VM `agent-sandbox-*` al final.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`: lo de la fase 2 de la sección «Documentación» del plan, con ADR-25 reescrito.
