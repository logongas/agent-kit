---
description: Fase 3 - run --terminal también con OpenCode, dejando los mismos resultados que con Claude.
---

# Fase 3 · OpenCode en la terminal, con los mismos resultados

Al acabar, `agent-sandbox.sh run --output <dir> --terminal --agent opencode` abre el TUI de OpenCode en la VM y deja la misma carpeta de resultados que con Claude. Lo demás de `agent-sandbox` se comporta igual que antes.

- [✅] Medir el TUI de OpenCode en la VM
  Con una VM de sbx sobre una copia del proyecto en `mktemp -d` (sbx monta el proyecto en vivo) y un modelo gratis `opencode/*`. La vía que se prueba primero: el `opencode serve` que ya arranca `opencode_runner.py` en un `sbx exec` largo, y el TUI en otro `sbx exec -it`, conectado con `--server <url>` y `--session <id>` a una sesión creada por la API con su modelo. Ver: si se conecta con la contraseña del servidor; si respeta el modelo y los permisos en `allow` (y si hace falta `--auto`); cómo entra `--prompt`, también si empieza por `-`; cómo se sale y con qué código; si deja bien la terminal; si el servidor sigue vivo después para exportar; cómo salen en `GET /api/session` las sesiones que abre la persona dentro del TUI y cómo se distinguen de las de subagentes; y qué hacen las preguntas del agente (las tiene que contestar la persona en el TUI). Si esa vía no sirve, probar el TUI con `--standalone` y arrancar `opencode serve` al salir para exportar. Borrar la VM y la copia. Anotar lo medido y la vía elegida en `agents_wiki/agent-sandbox/comportamiento.md`: lo usan las tareas siguientes.
- [✅] Abrir OpenCode en la terminal
  Quitar en `prepare._check_terminal` el rechazo de OpenCode; las demás incompatibilidades de `--terminal` (`--answerer`, `--wait`, `--no-ask`, `--json-schema` y `--timeout`) valen para los dos agentes, y `--model` sigue siendo `proveedor/modelo`. Ampliar `terminal_runner.py` para los dos agentes con la vía medida, reutilizando `opencode.py` y sin cambiar para Claude las señales, `termios` ni la parada. El estado sale del código de salida, como con Claude. Los textos que ve la persona nombran a su agente y dicen cómo se sale de él. El servidor se para siempre al acabar, también con `stop` o si algo falla. Ninguna clave entra en la VM. Tests en `test_terminal_runner.py` y `test_prepare.py` con el sbx falso.
- [✅] Recoger la conversación y las métricas de OpenCode
  Antes de borrar la VM, `Execution._collect_opencode` trae a `native/` todas las sesiones principales de la ejecución y sus hijas, con `opencode_native.collect_native`, también tras un `stop`. `transcript.jsonl` las lleva todas en orden y `result.json` suma tokens, coste, modelos y turnos, con el mismo criterio que la fase 2: `session_id` y `final_message` son los de la última. Una sesión que no se pueda traer se anota en `error` y no cambia el estado. Sin `--terminal`, OpenCode deja exactamente lo mismo que antes. Tests con una sesión, con varias, con subagentes, sin ningún mensaje y con la API caída.
- [✅] Actualizar la documentación de uso
  `docs/AGENT-SANDBOX.md` (la tabla de opciones, la sección de `--terminal`, que ya no es solo de Claude, y la carpeta de resultados), la ayuda de `cli.py` y `agent-sandbox/README.md`. Mirar si lo que se dice de la orden en `README.md` y `AGENTS.md` del kit sigue siendo cierto.
- [✅] Comprobar que todo funciona
  Pasar `python3 -m unittest discover -s agent-sandbox/tests` y todos los de integración con `AGENT_SANDBOX_IT=1`, con uno nuevo del TUI de OpenCode con un pty. A mano, con un pty y cada agente: abrir, mandar un mensaje que cambie un fichero, salir y mirar `changes.patch`, `transcript.jsonl` y `result.json`; y repetirlo parando desde otra terminal con `stop`. Comprobar una vez `run --prompt` con cada agente y un `exec`. Al final, `sbx ls` sin VM `agent-sandbox-*`.
- [✅] Actualizar la wiki
  Con el skill `k-wiki`: lo de la fase 3 de la sección «Documentación» del plan.
