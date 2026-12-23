---
description: Fase 3 - quitar de agent-sandbox el código, los tests y la documentación del modo de resultados, que ya no se usa.
---

# Fase 3 · Quitar lo que sobra de agent-sandbox

Al acabar, `agent-sandbox` solo tiene lo que usa el modo terminal, y se comporta igual que al final de la fase 2.

- [ ] Quitar el código sin uso
  En `agent-sandbox/lib/agent_sandbox/`, borrar los módulos que ya no usa nadie. Se esperan `answering.py`, `asking.py`, `questions.py`, `human.py`, `exec_cmd.py`, `opencode.py`, `opencode_native.py`, `opencode_runner.py`, `collect.py`, `transcript.py`, `snapshot.py`, `result.py`, `reporting.py`, `output.py`, `status.py`, `runner.py` y `claude.py`, pero hay que comprobarlo con los `import`: lo que siga haciendo falta se lleva al módulo que lo usa. Quitar también, en los que se quedan, los parámetros, campos y ramas de las opciones borradas, incluidas `--mount`, `--no-user-config` y `--skills`. Se siguen montando los skills, los agentes y el `CLAUDE.md` de la persona.
- [ ] Quitar los tests y los datos sin uso
  Borrar los tests de los módulos quitados, los de `tests/it/` del modo antiguo, y lo que sobre en `tests/data/`, `tests/fakes/` y `fakesbx.py`. No se pierde ninguna prueba de lo que sigue: git de solo lectura, red, credenciales, borrado de la VM, señales, registro y `setup`.
- [ ] Reescribir la documentación de uso
  `docs/AGENT-SANDBOX.md` y `agent-sandbox/README.md` para la forma nueva: qué es, cómo se abre cada agente, cómo se sale, las opciones, `list`, `stop`, `setup`, los códigos de salida, `--git rw`, qué protege la VM y qué no, y las credenciales. Sin nada de resultados, preguntas, métricas ni `exec`. Actualizar lo que se diga de la orden en `README.md`, `AGENTS.md`, `docs/INSTALACION.md`, `skills/global/k-just/SKILL.md` y `git-manager/README.md`. `git-manager/tests/e2e.sh` usa `agent-sandbox.sh run`: hacer esa parte sin el modo antiguo o quitarla, sin tocar el código de `git-manager`.
- [ ] Comprobar que todo funciona
  Pasar los tests de `agent-sandbox/tests` y los del instalador, y los de integración con `AGENT_SANDBOX_IT=1`. `git grep -nE 'agent-sandbox.sh (run|exec|answer|status)|--no-ask|--json-schema|--answerer|changes\.patch'` no da nada fuera de `agents_plans/`, de la wiki y del aviso de las órdenes antiguas. Abrir y cerrar los dos agentes una vez más.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`: lo de la fase 3 de la sección «Documentación» del plan. Los ADR que se quedan no citan los borrados.
