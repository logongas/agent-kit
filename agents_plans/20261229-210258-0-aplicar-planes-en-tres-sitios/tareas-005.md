---
description: Fase 5 - /do-plan-aplicar pregunta el sitio y puede aplicar el plan en agent-sandbox, en una ventana nueva, con la reparación en la misma VM y el gasto en el .aplicado.json.
---

# Fase 5 · Aplicar en el sandbox

Al acabar, `/do-plan-aplicar` deja elegir entre local y sandbox. Cloud sale en la
pregunta, pero como no disponible hasta la fase 6.

- [✅] Añadir un segundo prompt a agent-sandbox run
  Opción `--then-prompt TEXTO` de `agent-sandbox.sh run`: cuando el primer prompt
  acaba con estado `completed`, se lanza otro `claude -p` **en la misma VM**, con el
  contexto limpio y el mismo modelo, y después se borra la VM. Si el primero no acaba
  bien, el segundo no se lanza.
  - Las preguntas, las señales, `stop` y `progress.log` funcionan igual en los dos.
    `--timeout` cuenta para el total.
  - `result.json` añade `prompts`, una lista con `status`, `duration_ms`,
    `final_message`, `models`, `tokens` y `cost_usd` de cada uno que se haya lanzado.
    Los campos de arriba dan el gasto sumado y el estado del último. Sin la opción,
    `prompts` lleva un solo elemento.
  - Con `--agent opencode`, `--terminal` o `--json-schema` es un error de uso
    (código 2).
  Tocar `cli.py`, `prepare.py`, `execution.py`, `runner.py` y `result.py`. Tests con
  el sbx falso: los dos bien, el primero falla, falla el segundo, se para durante el
  segundo, una pregunta en el segundo y las combinaciones rechazadas.
- [✅] Decir al agente que está en el sandbox
  agent-sandbox lanza el agente con `AGENT_KIT_SITIO=sandbox` en su entorno, con
  Claude y con OpenCode, con `--terminal` y sin él.
  En `skills/global/do-plan-aplicar/SKILL.md`, si `AGENT_KIT_SITIO` existe (`sandbox`
  o `cloud`), no se pregunta el sitio ni el modelo, no se ofrece agent-progress y no
  se lanza la reparación, que es otro prompt. En el sandbox, lo demás sí se puede
  preguntar: contesta la persona en la ventana.
  Comprobar que la hora que escribe `planes.py` dentro de la VM lleva su zona, para
  que las duraciones y las horas sean correctas.
- [✅] Abrir la ventana y guardar el gasto al acabar
  Crear `skills/global/do-plan-aplicar/sandbox.py`, que corre en la máquina real:
  - `sandbox.py comprobar`: lanza `agent-sandbox.sh setup --check` y dice si se puede
    usar o por qué no (no está instalado, no es Linux x86_64 o lo que falte).
  - `sandbox.py lanzar <plan> [--fase tareas-NNN.md] [--modelo M]`: abre una ventana
    nueva con la orden siguiente y termina sin esperarla. Sin entorno gráfico,
    escribe la orden para lanzarla a mano.
  - `sandbox.py ejecutar ...`, lo que corre en la ventana: `agent-sandbox.sh run` con
    `--model` (por defecto `sonnet`), el prompt `/do-plan-aplicar <plan o fase>`,
    `--then-prompt "/do-test-reparar <plan>"` y una carpeta de resultados temporal.
    Al acabar lee `prompts` de `result.json` y pone el gasto con
    `planes.py sesion-datos`, el primero en la sesión `aplicar` y el segundo en la
    `reparar`; enseña el estado, los tests y el gasto; y espera a Intro antes de
    cerrarse. Si no se lanza la reparación o el plan no estaba aplicado, solo pone el
    primero. La carpeta temporal se borra si el gasto se ha guardado; si no, dice
    dónde está.
    Si se cierra la ventana, el gasto que haya en `result.json` se guarda igual.
  Para la ventana, generalizar `agent-progress/lib/ventana.py`, que hoy solo abre
  agent-progress (título y orden fijos), sin cambiar lo que hace esa app, e
  importarlo desde la ruta real del kit (`realpath`): `sandbox.py` solo corre en la
  máquina real.
  Tests con un `agent-sandbox.sh` falso, en una carpeta de tests que lance
  `just test-offline-fast`; añadirla a la receta. Pasan también los de
  `agent-progress/tests`.
- [✅] Preguntar el sitio en do-plan-aplicar
  En `skills/global/do-plan-aplicar/SKILL.md`, el orden al lanzar pasa a ser: elegir
  el plan, el sitio, el modelo y agent-progress.
  - **Sitio**, con `AskUserQuestion`: local (recomendado), sandbox o cloud. El que no
    se pueda usar se nombra en la pregunta con su motivo, no como opción: el
    sandbox, por lo que diga `sandbox.py comprobar`; cloud, porque aún no se puede.
    Si solo se puede local, se dice y no se pregunta. No se pregunta si se ha dicho
    el sitio al lanzar («aplica el plan en el sandbox»), si lo lanza otro agente o si
    existe `AGENT_KIT_SITIO`.
  - **Modelo**: en local, la comprobación de Sonnet de ahora, que pasa a ir después
    del sitio. En los otros no se pregunta: es Sonnet, salvo que se haya dicho otro
    al lanzar.
  - **Los ❌ y el plan ya aplicado** se miran antes de lanzar, en la máquina real.
    También las dudas pendientes del plan: se resuelven antes y se añaden al prompt.
  - **Sandbox**: ofrecer agent-progress en la máquina real, lanzar
    `sandbox.py lanzar` y terminar, diciendo dónde mirar: la ventana, agent-progress
    y el `.aplicado.json`. No abre sesión con `planes.py`: lo hace el agente de
    dentro.
  Actualizar la `description` y el `argument-hint`.
- [✅] Comprobar que la fase funciona en una VM de verdad
  `just build`, `just test-offline-fast` y `just test-offline-slow` salen con 0.
  Añadir a `agent-sandbox/tests/it` un caso de `--then-prompt` con Haiku y lanzar
  `just test-offline-long-running` (gasta céntimos, autorizado por el usuario).
  Después, en un proyecto inventado en una carpeta temporal, con git, `justfile` y un
  plan de dos tareas pequeñas, lanzar `sandbox.py ejecutar` con Haiku, sin ventana.
  Comprobar los checks en ✅, los cambios en la carpeta sin commitear, el
  `.aplicado.json` con las sesiones `aplicar` y `reparar`, las dos con su coste y
  `"sitio": "sandbox"`, y que no queda ninguna VM (`agent-sandbox.sh list`). Repetir
  parándolo a medias con SIGHUP. Mirar, además, que agent-progress ve cambiar los
  checks mientras trabaja. Borrar la carpeta.
  Que la ventana se abra de verdad lo prueba la persona: decirlo en el resumen.
- [✅] Actualizar la wiki con el sandbox
  Con el skill `k-wiki`:
  - `agents_wiki/planes/TEMA.md`: elegir el sitio, la tabla de diferencias entre
    ellos, `AGENT_KIT_SITIO` y el camino del sandbox de principio a fin.
  - `agents_wiki/planes/ADR.md`: «El sitio se elige en `/do-plan-aplicar`» y «En el
    sandbox el agente trabaja solo» (descartado hacerlo con `--terminal`: habría que
    salir a mano para tener el gasto).
  - `agents_wiki/agent-sandbox/`: `--then-prompt` y `prompts` en `contrato.md`,
    `comportamiento.md` y las páginas de implementación que toque.
  - `agents_wiki/agent-progress/arquitectura.md`: la ventana ya no es solo suya.
  Actualizar `docs/AGENT-SANDBOX.md`, con aplicar un plan como primera forma de
  usarlo, `agent-sandbox/README.md` y la sección de planes de `README.md`.
