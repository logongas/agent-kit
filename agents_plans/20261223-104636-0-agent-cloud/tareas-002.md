---
description: Fase 2 - run --terminal con Claude deja en la carpeta de resultados todas las conversaciones, los tokens, el coste, los modelos, los turnos y la respuesta final.
---

# Fase 2 · Resultados completos de Claude en la terminal

Al acabar, `agent-sandbox.sh run --output <dir> --terminal` con Claude deja en `result.json` las métricas que hoy quedan a `null`, y en `transcript.jsonl`, todas las conversaciones de la ejecución. No se quita ninguna orden, opción, módulo ni campo, y `run` sin `--terminal` y `exec` se comportan igual que antes.

- [✅] Medir qué deja Claude al salir del TUI
  Con una VM de sbx sobre una copia del proyecto en `mktemp -d` (sbx monta el proyecto en vivo) y un modelo barato, mirar las líneas `cost-state` de la conversación nativa (`native/claude-projects/`): si están al salir con `/exit`, con doble Ctrl+C y con `agent-sandbox.sh stop`; si la última lleva el total o hay que sumar; si incluyen a los subagentes; y qué pasa con `/clear`: si abre otro fichero de sesión y si su `cost-state` empieza de cero o arrastra lo anterior, para no contar dos veces. Ver también qué hay si no existe `cost-state` (`message.usage` de los mensajes, repetido o no por `message.id`) y si un prompt que empieza por `-` lo toma `claude` por opción. Borrar la VM y la copia. Anotar lo medido en `agents_wiki/agent-sandbox/comportamiento.md`: lo usan las tareas siguientes.
- [✅] Llevar todas las conversaciones al transcript
  Hoy `transcript.find_session` coge solo el `.jsonl` más reciente cuando no se conoce la sesión, que es lo que pasa con `--terminal`. En ese modo, `transcript.jsonl` lleva todas las conversaciones de la ejecución en orden cronológico, con sus subagentes, y se puede saber a cuál pertenece cada evento (si el formato actual no lo permite, se añade un campo; no se cambia ninguno). El `session_id` de `result.json` es el de la última. `tool_calls` y `subagents` cuentan todas. Sin `--terminal` no cambia nada. Tests con conversaciones de una sesión, de varias y con una ilegible (se avisa y se sigue con las demás).
- [✅] Rellenar las métricas en result.json
  Con `--terminal` y Claude, sacar de lo recogido en `native/`, según lo medido: `tokens`, `cost_usd`, `models`, `models_used`, `turns` y `final_message`, con la suma de todas las conversaciones; la respuesta final es el último texto de la última. `duration_api_ms`, si también está. Coste y tokens salen de `cost-state`; sin él, los tokens se suman de los mensajes y el coste queda a `null`: no se calcula con precios. Lo que no se sepa queda a `null`, y un fallo al leerlo se anota en `error` sin cambiar el estado de la ejecución. `result.models_from_usage` ya entiende el `modelUsage` de Claude. `Execution.show_summary` enseña el coste en vez de `?` cuando se conoce. Tests en `test_result.py`, `test_transcript.py` y `test_terminal_runner.py` (o en los que correspondan), con datos reales recortados y sin texto de conversaciones privadas.
- [✅] Actualizar la documentación de uso
  En `docs/AGENT-SANDBOX.md`, la sección de `--terminal` y la carpeta de resultados: qué métricas hay ahora, cuáles pueden faltar y qué pasa con `/clear`. `agent-sandbox/README.md`, si le afecta.
- [✅] Comprobar que todo funciona
  Pasar `python3 -m unittest discover -s agent-sandbox/tests` y los de integración de la terminal (`tests/it/test_integration_terminal.py`) con `AGENT_SANDBOX_IT=1`, ampliados para mirar las métricas. A mano, con un pty: una ejecución con dos mensajes y un `/clear` en medio, y comprobar `result.json` y `transcript.jsonl`. Al final, `sbx ls` sin VM `agent-sandbox-*`.
- [✅] Actualizar la wiki
  Con el skill `k-wiki`: lo de la fase 2 de la sección «Documentación» del plan.
