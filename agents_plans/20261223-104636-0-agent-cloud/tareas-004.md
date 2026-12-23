---
description: Fase 4 - los workflows compartidos y los scripts de agent-cloud en agent-kit, con Claude, el progreso siempre visible y el cierre del issue.
---

# Fase 4 · agent-cloud en el kit, con Claude

Al acabar, `agent-kit` ofrece los workflows de `agent-cloud` y la plantilla para un proyecto, probados en local. El diseño está en [tareas/agent-cloud.md](tareas/agent-cloud.md); `P` es `/home/logongas/Documentos/desarrollo/prueba-bucle-ralph`, que en esta fase solo se lee.

- [✅] Traer los scripts y sus tests
  Copiar los de `P/.github/claude/` a `agent-cloud/lib/`, y `test_progreso.py` a `agent-cloud/tests/`. Renombrar los que hablan de Claude y valen para cualquier agente (`ejecutar-agente.sh`, `resultado-agente.sh`). En `instalar-skills.sh`, usar la copia de `agent-kit` ya bajada en `kit/` en vez de clonarla otra vez. Actualizar rutas y cabeceras. Está hecho cuando pasan los tests de `progreso.py` y `shellcheck`.
- [✅] Quitar lo fijo de un proyecto
  En `comprobar-arranque.sh`, `artefacto-e2e.sh` y `portada.sh`, según «Sin nada fijo de un proyecto» del diseño. Mantener la limpieza de enlaces simbólicos. Tests en `agent-cloud/tests/` con carpetas temporales y un `just` y un `curl` falsos: con front y back, solo back, un servicio parado, el informe en otra carpeta y sin informe.
- [✅] Enseñar siempre el progreso
  En `progreso.py`: crear el comentario también sin plan, y una orden nueva para cambiar el estado desde otros jobs a partir del id del comentario, sin perder las tareas del plan que ya enseñaba. `acabar` deja en `GITHUB_OUTPUT` el id y el estado del plan (`sin-plan`, `completo` o `incompleto`). Sigue sin hacer fallar nunca la ejecución. Con tests.
- [✅] Cerrar el issue si todo ha ido bien
  Un script que usa el job `resultado`: decide con los resultados de los jobs y el estado del plan, según «El issue» del diseño, y cierra con `gh issue close`. Si no se conoce el estado del plan, no cierra. `comentario-gasto.sh` dice si el issue se deja abierto por tareas sin hacer. Con tests de cada caso y un `gh` falso.
- [✅] Hacer los workflows compartidos
  `.github/workflows/agent-cloud.yml` y `agent-cloud-ejecutar.yml` a partir de los de `P`, con los jobs, permisos y carpetas del diseño, la entrada `ref-kit`, sin `workflow_dispatch`, y la cola por rama `agent-cloud-<rama>`. Artefactos con nombres `agent-cloud-*`, menos `e2e`. Actions fijadas por SHA. Cumplir todas las reglas del diseño. Está hecho cuando pasa `actionlint` (bajado a una carpeta temporal si no está; puede no conocer `queue`).
- [✅] Hacer la plantilla del proyecto
  En `agent-cloud/plantilla/.github/`: el workflow que llama al del kit, el formulario (de momento `Rama` y `Prompt`) y `agent-cloud-preparar`, que es `preparar-ubuntu` de `P` con comentarios en cada sitio que hay que adaptar (`cliente/`, `servidor/`, versiones de Java y Node). Escribir en `agent-cloud/README.md` cómo se desarrolla y se prueba.
- [✅] Comprobar que todo funciona
  Pasar `python3 -m unittest discover -s agent-cloud/tests`, `shellcheck` en todos los `.sh` y `actionlint` en los workflows del kit y el de la plantilla. Repasar uno a uno que se cumplen las reglas del diseño.
- [✅] Actualizar la wiki
  Con el skill `k-wiki`: lo de la fase 4 de la sección «Documentación» del plan.
