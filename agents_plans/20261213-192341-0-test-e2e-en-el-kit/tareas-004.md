---
description: Fase 4 - el skill do-test-e2e-depurar (observador y corrector en subagentes) y su prueba en prueba2 depurando sus 5 tests, que deja los 5 .plan.md en front/e2e/comunidades-autonomas/.
---

# Fase 4 · Depurar

Deja en el kit el skill `do-test-e2e-depurar` y en `prueba2` (`P/` =
`/home/logongas/Documentos/ensenyament/proyecto/prueba2`) los 5 `.plan.md`
de sus tests, con la app arreglada donde no hacía lo que piden. `<anexo>` es
`P/agents_plans/*-test-e2e-comunidades/spec/spec.test-e2e.md` (lo creó la
fase 3). Si el skill o `k-test-e2e` no funcionan como está escrito, se
corrigen en el kit en el mismo check y se dice en el resultado.

- [✅] Crear `skills/global/do-test-e2e-depurar/SKILL.md` en el kit, como dice `diseno.md` §8 («`do-test-e2e-depurar`») y `references/skills.md` de `k-test-e2e`, en el estilo de los demás `do-*` (cabecera `name` y `description` que dice cuándo usarlo y sus argumentos: el fichero de los tests, el `Test NNN` y la ruta del `.plan.md` de destino; la nota de que las órdenes son de bash). El skill es el orquestador: carga `k-test-e2e` y `k-just`, asegura la app (`references/app.md`), lanza el observador y el corrector como subagentes `general-purpose` con un prompt que les dice qué ficheros de `k-test-e2e` leer (sus reglas, `playwright-cli.md`, `ficheros.md`, `app.md`) y qué devolver, compara el `.plan.md` con el test, como máximo 5 vueltas, acaba mal sin gastar vueltas si el corrector dice que el test no se puede cumplir, y si acaba mal borra el `.plan.md`. Dice al final qué ha hecho (vueltas, qué cambió el corrector). Después lanzar `./agent-kit-install.sh --solo-global`. Hecho cuando `~/.claude/skills/do-test-e2e-depurar` apunta al kit.
- [✅] Depurar Test 001 de `<anexo>` → `P/front/e2e/comunidades-autonomas/test-001-alta.plan.md`, desde `P/`: lanza el skill `do-test-e2e-depurar` con esos argumentos (si no está en la lista de skills, lee y sigue `~/.claude/skills/do-test-e2e-depurar/SKILL.md`). Hecho cuando el skill acaba bien y existe el `.plan.md`.
- [✅] Depurar Test 002 de `<anexo>` → `P/front/e2e/comunidades-autonomas/test-002-editar-nombre.plan.md`, igual que el anterior.
- [✅] Depurar Test 003 de `<anexo>` → `P/front/e2e/comunidades-autonomas/test-003-borrar.plan.md`, igual que el anterior.
- [✅] Depurar Test 004 de `<anexo>` → `P/front/e2e/comunidades-autonomas/test-004-codigo-mal-formado.plan.md`, igual que el anterior.
- [✅] Depurar Test 005 de `<anexo>` → `P/front/e2e/comunidades-autonomas/test-005-codigo-repetido.plan.md`, igual que el anterior.
- [✅] Comprobar que todo funciona, desde `P/`: `just build`, `just test-offline-fast` y, levantando la app si hace falta (`just info`; si no está todo `running`, `just start`), `just test-online-slow`. Los 5 `.plan.md` existen, tienen el formato de `references/ficheros.md` (un grupo, un escenario, `**Seed:**`, `**File:**` y el origen) y apuntan los errores provocados (los 400 del 004 y el 005). No queda ningún proceso de `playwright test` ni de `playwright-cli` vivo (`ps aux | grep -i playwright`). Al acabar, `just stop`.
- [✅] Actualizar la wiki (ver `tareas.md`, «Documentación», punto 4): en el kit, lo aprendido al depurar que sea una regla (en `k-test-e2e` y, si es una decisión, en `agents_wiki/test-e2e/ADR.md`); en `P/`, cargando `k-wiki`, lo que haya cambiado el corrector que toque su wiki (por ejemplo, `aria-label` nuevos).
