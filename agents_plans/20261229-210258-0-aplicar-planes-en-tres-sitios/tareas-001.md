---
description: Fase 1 - el justfile de agent-kit, con build, los tests rápidos y los lentos, y las recetas de aplicación que acaban bien porque el kit no tiene ninguna.
---

# Fase 1 · El `justfile` de agent-kit

Al acabar, el kit se compila y se prueba con `just`, y los demás pasos de este plan
se comprueban con sus recetas.

- [✅] Crear el justfile del kit y sus recetas de aplicación
  Cargar el skill `k-just` y seguir su procedimiento para un proyecto sin
  `justfile`: copiar de `skills/global/k-just/plantilla/` a la raíz del kit el
  `justfile`, `justfile.extension` y `scripts/`, sin tocar la plantilla, y añadir
  `.run/` y `.env` al `.gitignore`. Quitar los servicios que no existen (back,
  front, base de datos).
  `start`, `stop` y las tres `test-online-*` escriben que el proyecto no tiene
  aplicación y salen con 0, sin exigir que esté arrancada. `info` da el JSON del
  contrato con la lista de servicios vacía.
  Comprobar que `agent-cloud/lib/comprobar-arranque.sh` da por bueno ese JSON; si
  no, arreglarlo y añadir el caso a `agent-cloud/tests/test_arranque_y_e2e.py`.
  Se sabe que está hecho cuando `just start`, `just info`, `just test-online-slow`
  y `just stop` salen con 0.
- [✅] Implementar build y las recetas de tests offline
  - `build`: instala las dependencias de `human-markdown/lib/back` y
    `human-markdown/lib/front` si faltan (`npm ci`) y los compila, siguiendo
    `human-markdown/README.md`, **sin tocar `human-markdown/lib/app`**, que solo la
    recompila el hook `pre-commit`.
  - `test-offline-fast`, desde la raíz:
    `python3 -B -m unittest discover -s <carpeta>` con `bin/tests`,
    `agent-progress/tests`, `agent-cloud/tests`, `github/tests` y
    `git-manager/tests`; lo mismo con `-s skills/global/do-plan -p 'test_*.py'`;
    `npm test` en `human-markdown/lib/back`; y `npx ng test --watch=false` en
    `human-markdown/lib/front`. Si `shellcheck` está instalado, también
    `shellcheck agent-cloud/agent-cloud.sh agent-cloud/lib/*.sh`; si no, avisa.
  - `test-offline-slow`: los de `agent-sandbox/tests` (unos 6 minutos) y, en
    `human-markdown/lib/back`, `npm run build && npm run test:e2e`.
  - `test-offline-long-running`: los reales de `agent-sandbox/tests/it`, con
    `AGENT_SANDBOX_IT=1`. Gastan de la suscripción y necesitan sbx: la receta lo
    dice antes de empezar.
  Medir cada bloque: si alguno de los rápidos pasa de un minuto, va a
  `test-offline-slow`. No meter `github/tests/e2e.sh` ni `git-manager/tests/e2e.sh`:
  necesitan GitHub y sin sus variables salen con 0, un falso verde.
  Cada receta lanza todos sus bloques aunque uno falle, dice cuáles han fallado y
  sale con error si falla alguno. No lanzar `test-offline-long-running` aquí.
  Se sabe que está hecho cuando `just build`, `just test-offline-fast` y
  `just test-offline-slow` acaban. Si un test ya fallaba antes de esta tarea, no se
  arregla: se cuenta.
- [✅] Comprobar que la fase funciona
  Lanzar `just build`, `just start`, `just info`, `just test-offline-fast`,
  `just test-offline-slow`, `just test-online-slow` y `just stop`: todas salen con 0.
  Romper a propósito un test de `bin/tests`, comprobar que `just test-offline-fast`
  falla y dice cuál, y dejarlo como estaba. Comprobar con `git status` que
  `human-markdown/lib/app` no ha cambiado.
- [✅] Actualizar la wiki con el justfile
  Con el skill `k-wiki`. En `agents_wiki/index.md`, cómo se compila y se prueba el
  kit: qué lleva cada receta, cuánto tarda y qué queda fuera (los `e2e.sh`). En las
  páginas de pruebas de `agent-cloud`, `agent-progress`, `agent-sandbox`, `github` y
  `git-manager`, decir en qué receta van sus tests, sin quitar la orden suelta.
  Fuera de la wiki, añadir `justfile` y `scripts/` a la estructura de `AGENTS.md` y,
  donde `human-markdown/README.md` y `agent-sandbox/tests/README.md` dicen cómo se
  prueban, nombrar la receta.
