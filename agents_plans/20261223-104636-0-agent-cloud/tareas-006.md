---
description: Fase 6 - la orden agent-cloud.sh, su instalación con --con-agent-cloud y la documentación para quien usa el kit.
---

# Fase 6 · La orden, el instalador y la documentación

Al acabar, `agent-cloud` se instala en un proyecto y se lanza desde la terminal. El diseño está en [tareas/agent-cloud.md](tareas/agent-cloud.md).

- [✅] Programar agent-cloud.sh
  Según la sección «`agent-cloud.sh`» del diseño, con `--help` y códigos de salida distintos para uso incorrecto y para fallos. Está en la raíz de `agent-cloud/`; el código común, en `lib/`. Encuentra el kit aunque se lance por su enlace. Tests con un `gh` falso y repositorios de git temporales: el texto del issue lo entiende `leer-peticion.sh`, prompts con comillas, saltos de línea, `$()` y títulos `###`, rama sin subir, commits sin subir, cambios sin commitear, HEAD suelta, rama principal con y sin terminal, y OpenCode sin modelo.
- [✅] Añadir --con-agent-cloud al instalador
  En `lib/agent-kit-install.py`, según «`--con-agent-cloud`» del diseño. La copia necesita el proyecto, así que va en `instalar_proyecto` y no en `instalar_aplicaciones`. Se guarda en `aplicaciones`. Las copias no van al bloque de `.gitignore`, porque se commitean. Con `gh` ausente o sin sesión avisa y sigue. Tests en `bin/tests/test_agent_kit_install.py`, sin red: instala y no pisa, segunda vez, GitLab, solo global, `gh` que falla y Windows (solo el enlace para Git Bash).
- [✅] Escribir la documentación
  `docs/AGENT-CLOUD.md`, para quien lo usa, a partir de la parte 1 de `run-cloud.md` de `prueba-bucle-ralph`: qué es y en qué se diferencia de `agent-sandbox`, instalación paso a paso con los secretos y Pages, lanzarlo desde la terminal y desde un issue, elegir agente y modelo, aplicar un plan, qué se recibe, cuándo se cierra el issue, qué significa cada rojo y los límites. Avisar de que en un repositorio público se ven el prompt, los logs, los artefactos y la web. Decir que GitHub Pages en un repositorio privado depende del plan de GitHub. Actualizar `README.md`, `AGENTS.md` y `docs/INSTALACION.md`, también donde listan las aplicaciones, y completar `agent-cloud/README.md`.
- [✅] Comprobar que todo funciona
  Todos los tests de `agent-cloud/tests` y de `bin/tests`, y `shellcheck`. En un repositorio de git temporal con un `gh` falso delante en el `PATH`: instalar con `--con-agent-cloud`, mirar los tres ficheros y el config, y lanzar `agent-cloud.sh`. Nada de esto llega a GitHub.
- [✅] Actualizar la wiki
  Con el skill `k-wiki`: lo de la fase 6 de la sección «Documentación» del plan.
