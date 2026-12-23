---
description: Fase 7 - prueba-bucle-ralph pasa a usar agent-cloud desde agent-kit y se prueba de verdad en GitHub con los dos agentes.
---

# Fase 7 · prueba-bucle-ralph y la prueba real

Al acabar, `prueba-bucle-ralph` usa `agent-cloud` sin copias propias y está comprobado en GitHub. El usuario autorizó en el plan los push a `master` de los dos repositorios, los issues y la rama de prueba y el gasto. Nunca `--force`. `P` es `/home/logongas/Documentos/desarrollo/prueba-bucle-ralph`.

- [✅] Subir agent-kit
  Con el skill `do-git-commit`, commitear y subir a `master` lo hecho en las fases anteriores. Antes, comprobar que no hay cambios ajenos al plan; si los hay, la tarea acaba mal sin commitear nada. Comprobar que `gh api repos/logongas/agent-kit/contents/.github/workflows/agent-cloud.yml` responde.
- [✅] Pasar prueba-bucle-ralph a agent-cloud
  Comprobar que `P` está limpio y al día en `master` (si solo está `run-cloud.md` sin commitear, se sigue: se va a borrar y su contenido ya está en el kit). Lanzar allí `agent-kit-install.sh --con-agent-cloud`. Borrar `.github/claude/`, `.github/workflows/claude.yml`, `.github/workflows/claude-ejecutar.yml`, `.github/ISSUE_TEMPLATE/claude.yml`, `.github/actions/preparar-ubuntu/` y `run-cloud.md`. Actualizar su wiki según la fase 7 de la sección «Documentación» del plan. Commitear y subir con `do-git-commit`. La etiqueta `claude` se borra; el secreto ya está.
- [✅] Probar con Claude desde la terminal
  En `P`, crear y subir la rama desechable `prueba-agent-cloud`, y lanzar `agent-cloud.sh "<cambio pequeño y visible>"`. Comprobar: devuelve la URL del issue enseguida, el comentario pasa por sus estados, los commits llegan a la rama, todos los jobs acaban en verde, el comentario final lleva el gasto, la web se publica y el issue se cierra. Si algo falla por un error del kit, se arregla en `agent-kit` con su test, se sube y se repite, hasta 5 veces; si no, la tarea acaba mal con lo que se sepa.
- [✅] Probar con OpenCode y un plan
  Subir a la rama de prueba un plan pequeño de dos tareas y lanzar `agent-cloud.sh --agent opencode --model <uno gratis de «opencode models»> "/do-plan-aplicar <ruta>"`. Comprobar las tareas en el comentario, el modelo en el resultado y el cierre del issue si se completan todas. Mismo límite de arreglos.
- [✅] Probar los casos en que no se cierra o se rechaza
  Un issue con OpenCode y sin modelo: rechazo con su motivo y sin lanzar ningún agente. Un plan que no se puede completar (una tarea imposible a propósito): el issue queda abierto y el comentario dice por qué. Un encargo que rompa un test: ejecución en rojo, commits en la rama e issue abierto.
- [✅] Comprobar que todo funciona
  Pasar todos los tests del kit una última vez. Borrar la rama `prueba-agent-cloud` en local y en `origin`, cerrar los issues de prueba y volver a `master` en `P`. Comprobar que los dos repositorios están limpios y subidos, salvo lo que escriba `/do-plan-aplicar` en `agents_plans/`.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`, en `agent-kit`: lo aprendido en la prueba real en `agents_wiki/agent-cloud/`, y las dudas pendientes del plan que hayan quedado resueltas. Commitear y subir con `do-git-commit`.
