---
description: Fase 5 - el skill do-test-e2e-crear (generador y verificador en subagentes, ver fallar el test y junto a los demás) y su prueba en prueba2 creando sus 5 .spec.ts, que pasan con just test-online-slow.
---

# Fase 5 · Crear

Deja en el kit el skill `do-test-e2e-crear` y en `prueba2` (`P/` =
`/home/logongas/Documentos/ensenyament/proyecto/prueba2`) los 5 `.spec.ts`,
verdes, junto a sus `.plan.md` en `P/front/e2e/comunidades-autonomas/`. Si el
skill o `k-test-e2e` no funcionan como está escrito, se corrigen en el kit en
el mismo check y se dice en el resultado.

- [✅] Crear `skills/global/do-test-e2e-crear/SKILL.md` en el kit, como dice `diseno.md` §8 («`do-test-e2e-crear`») y `references/skills.md` de `k-test-e2e`, en el estilo de `do-test-e2e-depurar` (argumento: la ruta del `.plan.md`). El skill es el orquestador: carga `k-test-e2e` y `k-just`, asegura la app, lanza el generador (subagente `general-purpose` con `reglas-generador.md`, `playwright-cli.md`, `ficheros.md` y `app.md`), ejecuta el test solo, comprueba que sabe fallar (copia, invierte la última aserción, espera rojo, restaura), lanza el verificador (otro subagente, con `reglas-verificador.md`, que solo dictamina), lo ejecuta junto a los de su carpeta, aplica «dos fallos seguidos», como máximo 3 intentos, nunca toca el código de la app, y si acaba mal borra el `.spec.ts`. Dice al final qué ha hecho (intentos y motivos). Después lanzar `./agent-kit-install.sh --solo-global`. Hecho cuando `~/.claude/skills/do-test-e2e-crear` apunta al kit.
- [✅] Crear `P/front/e2e/comunidades-autonomas/test-001-alta.spec.ts`, desde `P/`: lanza el skill `do-test-e2e-crear` con `P/front/e2e/comunidades-autonomas/test-001-alta.plan.md` (si no está en la lista de skills, lee y sigue `~/.claude/skills/do-test-e2e-crear/SKILL.md`). Hecho cuando el skill acaba bien y el `.spec.ts` existe.
- [✅] Crear `P/front/e2e/comunidades-autonomas/test-002-editar-nombre.spec.ts`, igual que el anterior, con su `.plan.md`.
- [✅] Crear `P/front/e2e/comunidades-autonomas/test-003-borrar.spec.ts`, igual que el anterior, con su `.plan.md`.
- [✅] Crear `P/front/e2e/comunidades-autonomas/test-004-codigo-mal-formado.spec.ts`, igual que el anterior, con su `.plan.md`.
- [✅] Crear `P/front/e2e/comunidades-autonomas/test-005-codigo-repetido.spec.ts`, igual que el anterior, con su `.plan.md`.
- [✅] Suite, desde `P/`: levantar la app si hace falta (`just info`; si no está todo `running`, `just start`) y `just test-online-slow`, que pasa con los 6 tests (seed y 5); otra vez `just test-online-slow`, que vuelve a pasar (los tests se pueden repetir); `just stop`, `just start` y `just test-online-slow` (pasan con la app recién arrancada). Revisar a mano los 5 `.spec.ts` contra las reglas de `reglas-generador.md` (importan de `../fixtures`, `test.step`, localizadores por rol, sin `waitForTimeout`, código libre del 20 al 99 y nombre con timestamp, limpieza en `afterEach`, `erroresEsperados` en el 004 y el 005) y corregir con el skill lo que no cumpla. No queda ningún proceso de Playwright vivo. Al acabar, `just stop`.
- [✅] Actualizar la wiki (ver `tareas.md`, «Documentación», punto 5): en el kit, lo aprendido al crear que sea una regla; en `P/`, cargando `k-wiki`, la página de e2e con los tests que hay.
